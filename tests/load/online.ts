import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { acknowledgementSchema, defaultSettings, MAX_PLAYERS, MIN_PLAYERS, privateSnapshotSchema } from '@impostor/shared';
import type { CommandName, PrivateSnapshot } from '@impostor/shared';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { MAX_MEMBERS, MAX_ROOMS } from '../../apps/server/src/online/model.ts';
import { parseTrustedProxies } from '../../apps/server/src/online/peer.ts';
import { createOnlineServer } from '../../apps/server/src/online/server.ts';

const HOST = '127.0.0.1';
const ORIGIN = 'http://127.0.0.1:5173';
const SETTINGS = { ...defaultSettings, discussionSeconds: 30, clueSeconds: 30 } as const;
const WAVES = 3;
const PEER_NETWORKS = ['192.0.2', '198.51.100', '203.0.113'];

interface Sample {
  occupancy: ReturnType<ReturnType<typeof createOnlineServer>['stats']>;
  rssMiB: number;
  heapMiB: number;
  peakRssMiB: number;
  eventLoopP95Ms: number;
  cpuMs: number;
}

async function serveBenchmark() {
  const online = createOnlineServer({
    allowedOrigins: new Set([ORIGIN]),
    // The benchmark process is loopback-only. Simulate distinct callers behind that ingress.
    trustedProxies: parseTrustedProxies(HOST),
  });

  online.server.listen(0, HOST);
  await once(online.server, 'listening');
  const address = online.server.address();
  assert(address && typeof address !== 'string');

  const histogram = monitorEventLoopDelay({ resolution: 10 });
  histogram.enable();
  let peakRss = process.memoryUsage().rss;
  const sampler = setInterval(() => {
    peakRss = Math.max(peakRss, process.memoryUsage().rss);
  }, 25);

  async function close() {
    clearInterval(sampler);
    histogram.disable();
    await online.close();
    if (process.connected) process.disconnect();
  }

  process.on('message', (command: unknown) => {
    if (command === 'stop') {
      void close();
      return;
    }
    if (command !== 'sample' && command !== 'collect') return;
    if (command === 'collect') globalThis.gc?.();
    const { rss, heapUsed } = process.memoryUsage();
    const cpu = process.cpuUsage();
    peakRss = Math.max(peakRss, rss);
    const sample: Sample = {
      occupancy: online.stats(),
      rssMiB: rss / 1024 ** 2,
      heapMiB: heapUsed / 1024 ** 2,
      peakRssMiB: peakRss / 1024 ** 2,
      eventLoopP95Ms: histogram.percentile(95) / 1e6,
      cpuMs: (cpu.user + cpu.system) / 1000,
    };
    process.send?.(sample);
  });
  process.once('disconnect', () => {
    clearInterval(sampler);
    histogram.disable();
    void online.close();
  });
  process.send?.(address.port);
}

interface Client {
  socket: Socket;
  view: PrivateSnapshot | null;
}

interface Group {
  code: string;
  version: number;
  players: Client[];
}

function roomLayout() {
  assert(MAX_MEMBERS >= MAX_ROOMS * MIN_PLAYERS && MAX_MEMBERS <= MAX_ROOMS * MAX_PLAYERS);
  assert(MAX_MEMBERS < 250, 'The benchmark reserves distinct test addresses for every player and the probe');
  let extra = MAX_MEMBERS - MAX_ROOMS * MIN_PLAYERS;
  let firstAddress = 1;
  return Array.from({ length: MAX_ROOMS }, () => {
    const added = Math.min(extra, MAX_PLAYERS - MIN_PLAYERS);
    const size = MIN_PLAYERS + added;
    const room = { size, firstAddress };
    extra -= added;
    firstAddress += size;
    return room;
  });
}

function percentile(samples: number[], rank: number) {
  assert(samples.length > 0);
  const ordered = [...samples].sort((left, right) => left - right);
  return ordered[Math.ceil(ordered.length * rank) - 1]!;
}

async function receive<T>(process: ChildProcess): Promise<T> {
  const [message] = await once(process, 'message', { signal: AbortSignal.timeout(10_000) });
  return message as T;
}

async function connect(url: string, peer: string, sockets: Set<Socket>, bytes: number[]) {
  const socket = io(url, {
    autoConnect: false, forceNew: true, reconnection: false, timeout: 5000, transports: ['websocket'],
    extraHeaders: { Origin: ORIGIN, 'X-Forwarded-For': peer },
  });
  sockets.add(socket);
  const client: Client = { socket, view: null };
  socket.on('room:snapshot', (snapshot: unknown) => {
    bytes.push(Buffer.byteLength(JSON.stringify(snapshot)));
    client.view = privateSnapshotSchema.parse(snapshot);
  });
  const connected = new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  socket.connect();
  await connected;
  return client;
}

async function viewAt(client: Client, test: (view: PrivateSnapshot) => boolean, timeout = 4000) {
  if (client.view && test(client.view)) return client.view;
  return new Promise<PrivateSnapshot>((resolve, reject) => {
    function cleanup() {
      clearTimeout(timer);
      client.socket.off('room:snapshot', check);
    }
    function check() {
      if (!client.view || !test(client.view)) return;
      cleanup();
      resolve(client.view);
    }
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Expected a room snapshot before the deadline'));
    }, timeout);
    client.socket.on('room:snapshot', check);
  });
}

async function request<Name extends CommandName>(client: Client, event: Name, payload: unknown, samples: number[]) {
  const started = performance.now();
  const data: unknown = await client.socket.timeout(4000).emitWithAck(event, payload);
  samples.push(performance.now() - started);
  return acknowledgementSchema(event).parse(data);
}

async function populate(
  url: string,
  room: ReturnType<typeof roomLayout>[number],
  wave: number,
  sockets: Set<Socket>,
  ingress: number[],
  bytes: number[],
): Promise<Group> {
  const peer = (index: number) => `${PEER_NETWORKS[wave]}.${room.firstAddress + index}`;
  const host = await connect(url, peer(0), sockets, bytes);
  const created = await request(host, 'room:create', { name: 'Player 1', settings: SETTINGS }, ingress);
  assert(created.ok, created.ok ? undefined : created.error.code);
  const group = { code: created.data.code, version: created.data.snapshot.version, players: [host] };
  for (let index = 1; index < room.size; index++) {
    const player = await connect(url, peer(index), sockets, bytes);
    const joined = await request(player, 'room:join', { code: group.code, name: `Player ${index + 1}` }, ingress);
    assert(joined.ok, joined.ok ? undefined : joined.error.code);
    group.version = joined.data.snapshot.version;
    group.players.push(player);
  }
  return group;
}

type PlayCommand = 'game:start' | 'game:ready' | 'game:clue' | 'game:vote' | 'game:rematch' | 'room:leave';

async function act(group: Group, client: Client, event: PlayCommand, samples: number[], fields: Record<string, unknown> = {}) {
  const view = await viewAt(client, (snapshot) => snapshot.version >= group.version);
  const common = { requestId: randomUUID(), expectedVersion: view.version };
  const round = event === 'game:start' || event === 'room:leave' ? {} : { roundId: view.roundId };
  const response = await request(client, event, { ...fields, ...round, ...common }, samples);
  assert(response.ok, response.ok ? undefined : `${event}: ${response.error.code}`);
  group.version = response.data.version;
}

async function play(group: Group, samples: number[], churn: number[], sockets: Set<Socket>) {
  const host = group.players[0]!;
  await act(group, host, 'game:start', samples);
  for (const client of group.players) await act(group, client, 'game:ready', samples);

  for (let index = 0; index < group.players.length; index++) {
    const current = await viewAt(host, (view) => view.version >= group.version && view.phase === 'CLUES');
    const player = group.players.find((client) => client.view?.selfId === current.turnPlayerId);
    assert(player);
    await act(group, player, 'game:clue', samples, { text: 'Known for big moments' });
  }

  // All rooms run their real discussion scheduler concurrently.
  await viewAt(host, (view) => view.phase === 'VOTING', 35_000);
  for (const client of group.players) await act(group, client, 'game:vote', samples, { targetId: null });
  const end = await viewAt(host, (view) => view.version >= group.version && view.phase === 'RESULTS');
  assert.equal(end.result?.reason, 'NO_VOTES');
  await act(group, host, 'game:rematch', samples);

  // Leave in join order to exercise host migration as each room is emptied.
  for (const client of group.players) {
    await act(group, client, 'room:leave', churn);
    client.socket.disconnect();
    sockets.delete(client.socket);
  }
}

async function benchmark() {
  const layout = roomLayout();
  const worker = fork(import.meta.filename, [], { execArgv: ['--expose-gc'], stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const sockets = new Set<Socket>();
  const hostSamples: number[] = [];
  const ingress: number[] = [];
  const churn: number[] = [];
  const bytes: number[] = [];

  async function sample(collect = false) {
    const response = receive<Sample>(worker);
    worker.send(collect ? 'collect' : 'sample');
    return response;
  }

  try {
    const port = await receive<number>(worker);
    const url = `http://${HOST}:${port}`;
    const baseline = await sample(true);
    const waves = [];
    for (let wave = 0; wave < WAVES; wave++) {
      const groups = await Promise.all(layout.map((room) => populate(url, room, wave, sockets, ingress, bytes)));
      const occupied = await sample();
      assert.equal(occupied.occupancy.rooms, MAX_ROOMS);
      assert.equal(occupied.occupancy.members, MAX_MEMBERS);
      assert.equal(occupied.occupancy.bindings, MAX_MEMBERS);

      const probe = await connect(url, `${PEER_NETWORKS[wave]}.250`, sockets, bytes);
      const extraRoom = await request(probe, 'room:create', { name: 'Overflow', settings: SETTINGS }, ingress);
      assert(!extraRoom.ok && extraRoom.error.code === 'CAPACITY');
      const full = groups.find((room) => room.players.length === MAX_PLAYERS);
      if (full) {
        const extra = await request(probe, 'room:join', { code: full.code, name: 'Overflow' }, ingress);
        assert(!extra.ok && extra.error.code === 'ROOM_FULL');
      }
      const available = groups.find((room) => room.players.length < MAX_PLAYERS);
      if (available) {
        const extra = await request(probe, 'room:join', { code: available.code, name: 'Overflow' }, ingress);
        assert(!extra.ok && extra.error.code === 'CAPACITY');
      }
      probe.socket.disconnect();
      sockets.delete(probe.socket);

      const start = hostSamples.length;
      const [running] = await Promise.all([
        viewAt(groups[0]!.players[0]!, (snapshot) => snapshot.phase === 'DISCUSSION').then(() => sample()),
        Promise.all(groups.map((group) => play(group, hostSamples, churn, sockets))),
      ]);
      let after = await sample(true);
      for (let attempt = 0; after.occupancy.transports > 0 && attempt < 20; attempt++) {
        await delay(25);
        after = await sample(true);
      }
      assert.equal(after.occupancy.rooms, 0);
      assert.equal(after.occupancy.members, 0);
      assert.equal(after.occupancy.bindings, 0);
      assert.equal(after.occupancy.transports, 0);
      const measurements = hostSamples.slice(start);
      const waveSummary = {
        commands: measurements.length, acknowledgementP95Ms: percentile(measurements, .95), occupied, running, after,
      };
      waves.push(waveSummary);
      console.log(`Wave ${wave + 1}: ${measurements.length} gameplay acknowledgements, p95 ${waveSummary.acknowledgementP95Ms.toFixed(2)} ms`);
    }

    const summary = {
      roomsPerWave: MAX_ROOMS, playersPerWave: MAX_MEMBERS, largestRoom: Math.max(...layout.map(({ size }) => size)), baseline, waves,
      warmAcknowledgement: { count: hostSamples.length, p50Ms: percentile(hostSamples, .5), p95Ms: percentile(hostSamples, .95) },
      entryP95Ms: percentile(ingress, .95), leaveP95Ms: percentile(churn, .95),
      snapshotJson: { count: bytes.length, p95Bytes: percentile(bytes, .95), maxBytes: Math.max(...bytes) },
    };
    console.log(JSON.stringify(summary, null, 2));
    assert(summary.warmAcknowledgement.p95Ms < 250, 'Warm acknowledgement p95 exceeded 250 ms');
  } finally {
    for (const socket of sockets) socket.disconnect();
    if (worker.connected) {
      const exited = once(worker, 'exit', { signal: AbortSignal.timeout(10_000) });
      worker.send('stop');
      try {
        const [code] = await exited;
        assert.equal(code, 0);
      }
      catch (error) {
        worker.kill();
        console.error('Benchmark server did not stop cleanly', error);
        process.exitCode = 1;
      }
    }
  }
}

await (process.send ? serveBenchmark() : benchmark());
