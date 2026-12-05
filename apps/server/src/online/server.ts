import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { BlockList } from 'node:net';
import { commandSchemas } from '@impostor/shared';
import type { CommandName } from '@impostor/shared';
import { Server } from 'socket.io';
import { createApp } from '../app.ts';
import { CLEANUP_MS, failure, systemClock } from './model.ts';
import type { Clock, Command, Reply } from './model.ts';
import { rateLimitPeer } from './peer.ts';
import { RoomStore } from './room-store.ts';
import type { RulesOptions } from './room-store.ts';
import { WindowLimiter } from './security.ts';

const MAX_TRANSPORTS = 400;
const UNBOUND_TIMEOUT_MS = 15_000;

interface OnlineOptions extends RulesOptions {
  readonly allowedOrigins: ReadonlySet<string>;
  readonly clock?: Clock;
  readonly trustedProxies?: BlockList | undefined;
}

function isCommand(name: string): name is CommandName {
  return Object.hasOwn(commandSchemas, name);
}

export function createOnlineServer(options: OnlineOptions) {
  const clock = options.clock ?? systemClock;
  const { allowedOrigins } = options;
  const server = createServer(createApp(allowedOrigins));
  const io = new Server(server, {
    serveClient: false,
    connectTimeout: UNBOUND_TIMEOUT_MS,
    maxHttpBufferSize: 8 * 1024,
    cors: { origin: [...allowedOrigins], methods: ['GET', 'POST'] },
    allowRequest(request, callback) {
      const origin = request.headers.origin;
      callback(null, origin !== undefined && allowedOrigins.has(origin) && io.engine.clientsCount < MAX_TRANSPORTS);
    },
  });

  // Engine.IO's initial allowRequest hook does not cover all polling requests or upgrades.
  io.engine.use((request: IncomingMessage, _response: ServerResponse, next: (error?: Error) => void) => {
    const origin = request.headers.origin;
    next(origin !== undefined && allowedOrigins.has(origin) ? undefined : new Error('Origin not allowed'));
  });

  const commands = new WindowLimiter(60, MAX_TRANSPORTS);
  const entryAttempts = new WindowLimiter(10);
  const resumeAttempts = new WindowLimiter(10);
  const store = new RoomStore(clock, {
    snapshot(socketId, view) {
      io.sockets.sockets.get(socketId)?.emit('room:snapshot', view);
    },
    close(socketId, expired) {
      const socket = io.sockets.sockets.get(socketId);
      if (expired) socket?.emit('room:closed', { reason: 'ROOM_EXPIRED' });
      socket?.disconnect(true);
    },
  }, options);

  io.on('connection', (socket) => {
    const peer = rateLimitPeer(socket.conn.remoteAddress, socket.handshake.headers['x-forwarded-for'], options.trustedProxies);
    const cancelUnbound = clock.schedule(() => {
      if (!store.isBound(socket.id)) socket.disconnect(true);
    }, UNBOUND_TIMEOUT_MS);

    socket.onAny((event: string, ...args: unknown[]) => {
      const acknowledge = args.at(-1);
      const now = clock.now();
      const canSend = commands.take(socket.id, now);
      if (typeof acknowledge !== 'function') return;
      const reply = acknowledge as (result: Reply) => void;

      if (!canSend) {
        reply(failure('RATE_LIMITED'));
        return;
      }
      if (!isCommand(event)) {
        reply(failure('INVALID_INPUT'));
        return;
      }

      const limiter = event === 'room:resume' ? resumeAttempts
        : event === 'room:create' || event === 'room:join' ? entryAttempts : null;
      if (limiter && !limiter.take(peer, now)) {
        reply(failure('RATE_LIMITED'));
        return;
      }
      if (args.length !== 2) {
        reply(failure('INVALID_INPUT'));
        return;
      }

      const parsed = commandSchemas[event].safeParse(args[0]);
      if (!parsed.success) {
        reply(failure('INVALID_INPUT'));
        return;
      }

      const result = store.execute(socket.id, { event, payload: parsed.data } as Command);
      if (store.isBound(socket.id)) cancelUnbound();
      reply(result);
      if (result.ok && event === 'room:leave') socket.disconnect(true);
    });

    socket.on('disconnect', () => {
      commands.delete(socket.id);
      cancelUnbound();
      store.disconnected(socket.id);
    });
  });

  function sweep() {
    store.sweep();
    const now = clock.now();
    entryAttempts.prune(now);
    resumeAttempts.prune(now);
    cancelSweep = clock.schedule(sweep, CLEANUP_MS);
  }
  let cancelSweep = clock.schedule(sweep, CLEANUP_MS);
  let closing: Promise<void> | undefined;

  return {
    server,
    stats: () => ({
      ...store.stats(),
      transports: io.engine.clientsCount,
      entryPeers: entryAttempts.size,
      resumePeers: resumeAttempts.size,
    }),
    close() {
      if (closing) return closing;
      cancelSweep();
      store.close();
      commands.clear();
      entryAttempts.clear();
      resumeAttempts.clear();
      closing = io.close();
      return closing;
    },
  };
}
