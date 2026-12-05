import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  acknowledgementSchema, defaultSettings, privateSnapshotSchema, roomClosedSchema, roomCodeSchema,
} from '@impostor/shared';
import type { CommandName, PrivateSnapshot } from '@impostor/shared';
import { io as connectSocket } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseAllowedOrigins } from './config.ts';
import { GRACE_MS, IDLE_MS } from './model.ts';
import type { Clock } from './model.ts';
import { createOnlineServer } from './server.ts';

const FRONTEND_ORIGIN = 'https://impostor.example';
const ANSWER = 'Robert Lewandowski';

class ManualClock implements Clock {
  private time = 1_000;
  private serial = 0;
  private readonly pending = new Map<number, { at: number; run: () => void }>();

  now() { return this.time; }

  schedule(run: () => void, delay: number) {
    const id = ++this.serial;
    this.pending.set(id, { at: this.time + delay, run });
    return () => { this.pending.delete(id); };
  }

  advanceTo(at: number) {
    if (at < this.time) throw new Error('Cannot rewind the clock');
    for (;;) {
      const next = [...this.pending].sort(([, left], [, right]) => left.at - right.at)[0];
      if (!next || next[1].at > at) break;
      const [id, item] = next;
      this.pending.delete(id);
      this.time = item.at;
      item.run();
    }
    this.time = at;
  }
}

describe('online server', () => {
  let clock: ManualClock;
  let online: ReturnType<typeof createOnlineServer>;
  let url: string;
  const clients = new Set<Socket>();
  const snapshots = new Map<Socket, unknown>();

  beforeEach(async () => {
    clock = new ManualClock();
    online = createOnlineServer({ allowedOrigins: new Set([FRONTEND_ORIGIN]), clock, draw: () => 0 });
    online.server.listen(0, '127.0.0.1');
    await once(online.server, 'listening');
    const address = online.server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP listener');
    url = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    for (const client of clients) client.disconnect();
    clients.clear();
    snapshots.clear();
    await online.close();
  });

  function client(origin: string | null = FRONTEND_ORIGIN, transports = ['websocket'], forwarded?: string) {
    const socket = connectSocket(url, {
      autoConnect: false, forceNew: true, reconnection: false, timeout: 2_000, transports,
      extraHeaders: {
        ...(origin !== null ? { Origin: origin } : {}),
        ...(forwarded ? { 'X-Forwarded-For': forwarded } : {}),
      },
    });
    clients.add(socket);
    socket.on('room:snapshot', (data: unknown) => snapshots.set(socket, data));
    return socket;
  }

  async function connect(transports?: string[], forwarded?: string) {
    const socket = client(FRONTEND_ORIGIN, transports, forwarded);
    const ready = new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
    socket.connect();
    await ready;
    return socket;
  }

  async function request<Name extends CommandName>(socket: Socket, event: Name, payload: unknown) {
    const reply: unknown = await socket.timeout(2_000).emitWithAck(event, payload);
    return acknowledgementSchema(event).parse(reply);
  }

  function nextEvent(socket: Socket, event: string): Promise<unknown> {
    return new Promise((resolve) => { socket.once(event, resolve); });
  }

  function snapshot(socket: Socket): PrivateSnapshot {
    return privateSnapshotSchema.parse(snapshots.get(socket));
  }

  async function synced(socket: Socket) {
    const reply = await request(socket, 'room:sync', {});
    expect(reply.ok).toBe(true);
    return snapshot(socket);
  }

  async function create(socket: Socket, name = 'Alex') {
    const reply = await request(socket, 'room:create', { name, settings: defaultSettings });
    if (!reply.ok) throw new Error(reply.error.code);
    expect(privateSnapshotSchema.parse(reply.data.snapshot)).toEqual(snapshot(socket));
    return reply.data;
  }

  async function join(socket: Socket, code: string, name: string) {
    const reply = await request(socket, 'room:join', { code, name });
    if (!reply.ok) throw new Error(reply.error.code);
    return reply.data;
  }

  const mutation = (view: PrivateSnapshot) => ({ requestId: randomUUID(), expectedVersion: view.version });
  const roundMutation = (view: PrivateSnapshot) => ({ ...mutation(view), roundId: view.roundId });

  async function group(addWaitingPlayer = false) {
    const host = await connect();
    const hostSession = await create(host);
    const guest = await connect();
    const guestSession = await join(guest, hostSession.code, 'Bruno');
    const third = await connect();
    const thirdSession = await join(third, hostSession.code, 'Casey');
    if (!addWaitingPlayer) return { host, guest, third, hostSession, guestSession, thirdSession, waiting: null };
    const waiting = await connect();
    const waitingSession = await join(waiting, hostSession.code, 'Drew');
    return { host, guest, third, hostSession, guestSession, thirdSession, waiting: { socket: waiting, session: waitingSession } };
  }

  it('validates the exact Origin on polling and WebSocket handshakes and permits the configured origin', async () => {
    for (const transports of [['websocket'], ['polling']]) {
      for (const origin of [null, 'https://impostor.example:444', 'https://impostor.example.other']) {
        const socket = client(origin, transports);
        const rejected = nextEvent(socket, 'connect_error');
        socket.connect();
        await rejected;
        expect(socket.connected).toBe(false);
      }
    }

    const good = await connect(['polling', 'websocket']);
    const data = await create(good);
    expect(roomCodeSchema.safeParse(data.code).success).toBe(true);
    expect(Buffer.from(data.token, 'base64url')).toHaveLength(32);
    expect(await request(good, 'room:create', { name: 'Other', settings: defaultSettings })).toMatchObject({
      ok: false, error: { code: 'UNAUTHORIZED' },
    });
    await expect.poll(() => good.io.engine.transport.name).toBe('websocket');

    const health = await fetch(`${url}/healthz`, { headers: { Origin: FRONTEND_ORIGIN } });
    expect(health.headers.get('access-control-allow-origin')).toBe(FRONTEND_ORIGIN);
    const disallowed = await fetch(`${url}/healthz`, { headers: { Origin: 'https://other.example' } });
    expect(disallowed.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('checks names, enabled settings, roster bounds and membership before starting', async () => {
    const host = await connect();
    const { code } = await create(host);
    const guest = await connect();
    expect(await request(guest, 'room:sync', {})).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED' } });
    expect(await request(guest, 'room:join', { code, name: ' Álex ' })).toMatchObject({ ok: false, error: { code: 'NAME_TAKEN' } });
    await join(guest, code, 'Bruno');

    const view = await synced(host);
    expect(await request(host, 'game:start', mutation(view))).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(await request(guest, 'room:settings', { ...mutation(await synced(guest)), settings: defaultSettings }))
      .toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED' } });
    expect(await request(host, 'room:settings', { ...mutation(view), settings: { ...defaultSettings, category: 'world-cup' } }))
      .toMatchObject({ ok: true });

    for (let index = 3; index <= 12; index++) {
      if (index === 9) clock.advanceTo(clock.now() + 60_000);
      await join(await connect(), code, `Player ${index}`);
    }
    expect((await synced(host)).players).toHaveLength(12);
    expect(await request(await connect(), 'room:join', { code, name: 'Spare' }))
      .toMatchObject({ ok: false, error: { code: 'ROOM_FULL' } });
  });

  it('closes oversized transport messages without applying an application mutation', async () => {
    const socket = await connect();
    const disconnected = nextEvent(socket, 'disconnect');
    socket.emit('room:create', { name: 'x'.repeat(9000), settings: defaultSettings });
    await disconnected;
    expect(socket.connected).toBe(false);
    expect((await create(await connect())).snapshot.players).toHaveLength(1);
  });

  it('plays a round with private projections, exact replays, stale-version refresh, scoring and rematch', async () => {
    const { host, guest, third, hostSession, guestSession, thirdSession } = await group();
    async function verifyPrivacy(phase: PrivateSnapshot['phase']) {
      const views = await Promise.all([host, guest, third].map(synced));
      for (const view of views) {
        expect(view.phase).toBe(phase);
        const inRound = phase !== 'LOBBY';
        const impostor = view.selfId === hostSession.selfId;
        expect(view.role).toBe(inRound ? (impostor ? 'impostor' : 'innocent') : null);
        expect(view.footballer).toBe(inRound && !impostor && phase !== 'RESULTS' ? ANSWER : undefined);
        if (phase === 'RESULTS') expect(view.result).toMatchObject({ answer: ANSWER, impostorId: hostSession.selfId });
        else expect(view.result).toBeUndefined();
      }
    }

    await verifyPrivacy('LOBBY');
    const initial = await synced(host);
    expect(await request(host, 'game:start', mutation(initial))).toMatchObject({ ok: true });

    const reveal = await synced(host);
    const guestReveal = await synced(guest);
    expect(reveal).toMatchObject({ phase: 'REVEAL', role: 'impostor' });
    expect(JSON.stringify(reveal)).not.toContain(ANSWER);
    expect(reveal.result).toBeUndefined();
    expect(guestReveal).toMatchObject({ role: 'innocent', footballer: ANSWER });
    expect(guestReveal.result).toBeUndefined();
    await verifyPrivacy('REVEAL');
    expect(await request(await connect(), 'room:join', { code: hostSession.code, name: 'Waiting' }))
      .toMatchObject({ ok: false, error: { code: 'ROOM_ACTIVE' } });

    const ready = roundMutation(reveal);
    expect(await request(host, 'game:ready', { ...ready, playerId: guestSession.selfId }))
      .toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    const accepted = await request(host, 'game:ready', ready);
    expect(accepted).toEqual({ ok: true, data: { version: reveal.version + 1 } });

    const [one, two] = await Promise.all([
      request(guest, 'game:ready', { ...roundMutation(guestReveal), expectedVersion: reveal.version + 1 }),
      request(third, 'game:ready', { ...roundMutation(guestReveal), expectedVersion: reveal.version + 1 }),
    ]);
    expect([one.ok, two.ok].sort()).toEqual([false, true]);
    expect(one.ok ? two : one).toMatchObject({ ok: false, error: { code: 'STALE_STATE' } });
    expect(snapshot(one.ok ? third : guest).readyCount).toBe(2);
    expect(await request(host, 'game:ready', ready)).toEqual(accepted);
    expect(await request(host, 'game:ready', { ...ready, roundId: 'different' }))
      .toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    const remaining = one.ok ? third : guest;
    expect(await request(remaining, 'game:ready', roundMutation(await synced(remaining)))).toMatchObject({ ok: true });

    const byId = new Map([[hostSession.selfId, host], [guestSession.selfId, guest], [thirdSession.selfId, third]]);
    let clues = await synced(host);
    expect(clues.phase).toBe('CLUES');
    await verifyPrivacy('CLUES');
    const current = byId.get(clues.turnPlayerId!)!;
    expect(await request(host, 'game:clue', { ...roundMutation(clues), text: 'Sharpshooter' }))
      .toMatchObject({ ok: false, error: { code: 'NOT_YOUR_TURN' } });
    expect(await request(current, 'game:clue', { ...roundMutation(clues), text: 'Lewandowski' }))
      .toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(await request(current, 'game:clue', { ...roundMutation(clues), text: ' Sharpshooter ' }))
      .toMatchObject({ ok: true });
    for (let index = 0; index < 2; index++) {
      clues = await synced(host);
      clock.advanceTo(clues.deadlineAt!);
    }
    const discussion = await synced(host);
    expect(discussion).toMatchObject({ phase: 'DISCUSSION', clues: [{ text: 'Sharpshooter' }, { text: null }, { text: null }] });
    await verifyPrivacy('DISCUSSION');
    clock.advanceTo(discussion.deadlineAt!);

    let vote = await synced(host);
    expect(vote.phase).toBe('VOTING');
    await verifyPrivacy('VOTING');
    expect(await request(host, 'game:vote', { ...roundMutation(vote), targetId: hostSession.selfId }))
      .toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(await request(host, 'game:vote', { ...roundMutation(vote), targetId: null })).toMatchObject({ ok: true });
    const guestVote = await synced(guest);
    expect(guestVote.vote).toEqual({ submitted: false, targetId: null });
    expect(guestVote.voteCount).toBe(1);
    expect(guestVote.result).toBeUndefined();
    expect(await request(guest, 'game:vote', { ...roundMutation(guestVote), targetId: hostSession.selfId })).toMatchObject({ ok: true });
    vote = await synced(third);
    expect(await request(third, 'game:vote', { ...roundMutation(vote), targetId: hostSession.selfId })).toMatchObject({ ok: true });

    const guess = await synced(host);
    expect(guess).toMatchObject({ phase: 'FINAL_GUESS', role: 'impostor' });
    expect(guess.footballer).toBeUndefined();
    expect(guess.result).toBeUndefined();
    await verifyPrivacy('FINAL_GUESS');
    expect(await request(guest, 'game:guess', { ...roundMutation(guess), text: ANSWER }))
      .toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED' } });
    const guessCommand = { ...roundMutation(guess), text: 'LEWANDOWSKI' };
    const completed = await request(host, 'game:guess', guessCommand);
    expect(completed.ok).toBe(true);
    expect(await request(host, 'game:guess', guessCommand)).toEqual(completed);

    const results = await synced(host);
    expect(results).toMatchObject({
      phase: 'RESULTS', result: { answer: ANSWER, impostorId: hostSession.selfId, winner: 'impostor', reason: 'GUESS_CORRECT' },
    });
    expect(results.players.find(({ id }) => id === hostSession.selfId)?.score).toBe(2);
    expect(results.result?.votes).toContainEqual({ playerId: hostSession.selfId, submitted: true, targetId: null });
    await verifyPrivacy('RESULTS');
    const thirdView = await synced(third);
    expect(await request(third, 'room:leave', mutation(thirdView))).toMatchObject({ ok: true });

    const afterLeave = await synced(host);
    expect(afterLeave.players.map(({ name }) => name)).not.toContain('Casey');
    expect(afterLeave.result?.roster.map(({ name }) => name)).toContain('Casey');
    expect(await request(host, 'game:rematch', roundMutation(afterLeave))).toMatchObject({ ok: true });
    await join(await connect(), hostSession.code, 'Drew');
    expect(await request(host, 'game:start', mutation(await synced(host)))).toMatchObject({ ok: true });
    const second = await synced(guest);
    expect(second.phase).toBe('REVEAL');
    expect(second.footballer).not.toBe(ANSWER);
    expect(second.players.find(({ id }) => id === hostSession.selfId)?.score).toBe(2);
  });

  it('replaces an old socket securely, migrates host immediately, and expires disconnected participants at grace', async () => {
    const { host, guest, third, hostSession, guestSession, waiting } = await group(true);
    if (!waiting) throw new Error('Expected a waiting player');
    const { code } = hostSession;

    expect(await request(await connect(), 'room:resume', { code, token: 'incorrect' }))
      .toMatchObject({ ok: false, error: { code: 'SESSION_EXPIRED' } });
    waiting.socket.disconnect();
    await expect.poll(async () => (await synced(guest)).players.find(({ name }) => name === 'Drew')?.connected).toBe(false);

    host.disconnect();
    await expect.poll(async () => (await synced(guest)).hostId).toBe(guestSession.selfId);
    const resumedHost = await connect();
    const returned = await request(resumedHost, 'room:resume', { code, token: hostSession.token });
    expect(returned).toMatchObject({ ok: true, data: { selfId: hostSession.selfId, hostId: guestSession.selfId } });

    expect(await request(guest, 'game:start', mutation(await synced(guest)))).toMatchObject({ ok: true });
    const waitingAgain = await connect();
    expect(await request(waitingAgain, 'room:resume', { code, token: waiting.session.token })).toMatchObject({
      ok: true, data: { phase: 'REVEAL', role: null },
    });
    expect(await request(waitingAgain, 'game:ready', roundMutation(await synced(waitingAgain))))
      .toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED' } });

    const replacingGuest = await connect();
    const replaced = nextEvent(guest, 'disconnect');
    expect(await request(replacingGuest, 'room:resume', { code, token: guestSession.token }))
      .toMatchObject({ ok: true, data: { selfId: guestSession.selfId, hostId: guestSession.selfId, role: 'innocent' } });
    await replaced;
    expect(guest.connected).toBe(false);

    third.disconnect();
    await expect.poll(async () => (await synced(resumedHost)).players.find(({ name }) => name === 'Casey')?.connected).toBe(false);
    const graceEnd = clock.now() + GRACE_MS;
    clock.advanceTo(graceEnd - 1);
    expect((await synced(resumedHost)).phase).toBe('CLUES');
    clock.advanceTo(graceEnd);
    const aborted = await synced(resumedHost);
    expect(aborted).toMatchObject({ phase: 'LOBBY', roundId: null, abortReason: 'PLAYER_LEFT' });
    expect(aborted.players.map(({ name }) => name)).not.toContain('Casey');
    expect(aborted.players.every(({ score }) => score === 0)).toBe(true);
  });

  it('expires an idle room with a closure event and rejects its former credentials', async () => {
    const host = await connect();
    const { code, token } = await create(host);
    const closed = nextEvent(host, 'room:closed');
    const expiry = clock.now() + IDLE_MS;
    clock.advanceTo(expiry - 1);
    expect((await synced(host)).code).toBe(code);
    clock.advanceTo(expiry);
    expect(roomClosedSchema.parse(await closed)).toEqual({ reason: 'ROOM_EXPIRED' });
    const another = await connect();
    expect(await request(another, 'room:resume', { code, token })).toMatchObject({
      ok: false, error: { code: 'SESSION_EXPIRED' },
    });
    expect(await request(another, 'room:join', { code, name: 'Alex' })).toMatchObject({
      ok: false, error: { code: 'ROOM_NOT_FOUND' },
    });
  });

  it('makes the first valid returnee host when everyone disconnected', async () => {
    const { host, guest, third, hostSession, guestSession, thirdSession } = await group();
    for (const socket of [host, guest, third]) socket.disconnect();
    await expect.poll(() => online.stats().bindings).toBe(0);
    const graceEnd = clock.now() + GRACE_MS;
    clock.advanceTo(graceEnd - 1);
    const first = await connect();
    expect(await request(first, 'room:resume', { code: thirdSession.code, token: thirdSession.token }))
      .toMatchObject({ ok: true, data: { hostId: thirdSession.selfId } });
    const formerHost = await connect();
    expect(await request(formerHost, 'room:resume', { code: hostSession.code, token: hostSession.token }))
      .toMatchObject({ ok: true, data: { hostId: thirdSession.selfId, selfId: hostSession.selfId } });
    clock.advanceTo(graceEnd);
    const late = await connect();
    expect(await request(late, 'room:resume', { code: guestSession.code, token: guestSession.token }))
      .toMatchObject({ ok: false, error: { code: 'SESSION_EXPIRED' } });
    expect((await synced(first)).players.map(({ name }) => name)).toEqual(['Alex', 'Casey']);
  });

  it('limits repeated entry attempts and opens a new window at its deadline', async () => {
    const unbound = await connect();
    const payload = { code: 'ABC234', name: 'Alex' };
    for (let index = 0; index < 10; index++) {
      expect(await request(unbound, 'room:join', payload)).toMatchObject({
        ok: false, error: { code: 'ROOM_NOT_FOUND' },
      });
    }
    expect(await request(unbound, 'room:join', payload)).toMatchObject({
      ok: false, error: { code: 'RATE_LIMITED' },
    });
    const nextWindow = clock.now() + 60_000;
    clock.advanceTo(nextWindow);
    expect(await request(await connect(), 'room:join', payload)).toMatchObject({
      ok: false, error: { code: 'ROOM_NOT_FOUND' },
    });
  });

  it('keeps forwarded headers from resetting admission limits on a direct connection', async () => {
    const first = await connect(undefined, '192.0.2.50');
    for (let index = 0; index < 10; index++) {
      expect(await request(first, 'room:join', { code: 'ABC234', name: 'Alex' }))
        .toMatchObject({ error: { code: 'ROOM_NOT_FOUND' } });
    }
    expect(await request(await connect(undefined, '192.0.2.51'), 'room:join', { code: 'ABC234', name: 'Alex' }))
      .toMatchObject({ error: { code: 'RATE_LIMITED' } });
  });

  it('separates resume and join budgets and bounds commands on a socket', async () => {
    const socket = await connect();
    for (let index = 0; index < 10; index++) {
      expect(await request(socket, 'room:resume', { code: 'ABC234', token: 'expired' }))
        .toMatchObject({ error: { code: 'SESSION_EXPIRED' } });
    }
    expect(await request(socket, 'room:resume', { code: 'ABC234', token: 'expired' }))
      .toMatchObject({ error: { code: 'RATE_LIMITED' } });
    await create(socket);
    for (let index = 0; index < 48; index++) expect(await request(socket, 'room:sync', {})).toMatchObject({ ok: true });
    expect(await request(socket, 'room:sync', {})).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    clock.advanceTo(clock.now() + 60_000);
    expect(await request(socket, 'room:sync', {})).toMatchObject({ ok: true });
  });

  it('reclaims an unbound connection at its deadline', async () => {
    const socket = await connect();
    const closed = nextEvent(socket, 'disconnect');
    expect(online.stats().transports).toBe(1);
    clock.advanceTo(clock.now() + 15_000);
    await closed;
    await expect.poll(() => online.stats().transports).toBe(0);
  });

  it('expires old credentials after restarting the listener on the same port', async () => {
    const socket = await connect();
    const { code, token } = await create(socket);
    const port = Number(new URL(url).port);
    await online.close();
    online = createOnlineServer({ allowedOrigins: new Set([FRONTEND_ORIGIN]), clock });
    online.server.listen(port, '127.0.0.1');
    await once(online.server, 'listening');
    const freshClient = await connect();
    expect(await request(freshClient, 'room:resume', { code, token })).toMatchObject({
      ok: false, error: { code: 'SESSION_EXPIRED' },
    });
    expect(online.stats()).toMatchObject({ rooms: 0, members: 0, bindings: 0 });
  });

  it('caps replay entries and preserves the retained window across reconnection', async () => {
    const initial = await connect();
    const { code, token, snapshot: starting } = await create(initial);
    let version = starting.version;
    const retained: { requestId: string; expectedVersion: number; settings: typeof defaultSettings }[] = [];
    for (let index = 0; index < 65; index++) {
      if (index === 50) clock.advanceTo(clock.now() + 60_000);
      const payload = { requestId: randomUUID(), expectedVersion: version, settings: defaultSettings };
      const result = await request(initial, 'room:settings', payload);
      if (!result.ok) throw new Error(result.error.code);
      retained.push(payload);
      version = result.data.version;
    }
    const resumed = await connect();
    expect(await request(resumed, 'room:resume', { code, token })).toMatchObject({ ok: true });
    expect(await request(resumed, 'room:settings', retained[0])).toMatchObject({ error: { code: 'STALE_STATE' } });
    expect(await request(resumed, 'room:settings', retained[1])).toEqual({ ok: true, data: { version: starting.version + 2 } });
    expect((await synced(resumed)).version).toBe(version + 1);
  });
});

describe('origin configuration', () => {
  it('requires specific HTTPS production origins and permits local defaults only in development', () => {
    expect(parseAllowedOrigins(undefined, false)).toContain('http://127.0.0.1:5173');
    expect(parseAllowedOrigins(FRONTEND_ORIGIN, true)).toEqual(new Set([FRONTEND_ORIGIN]));
    for (const origin of [undefined, '*', 'http://localhost:5173', 'https://example.com/path', 'https://user@example.com']) {
      expect(() => parseAllowedOrigins(origin, true)).toThrow(/ALLOWED_ORIGINS/u);
    }
  });
});
