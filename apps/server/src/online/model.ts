import type { CommandName, CommandPayload, ErrorCode, GameState, PrivateSnapshot } from '@impostor/shared';

export type Command = {
  [Name in CommandName]: { event: Name; payload: CommandPayload<Name> };
}[CommandName];

export interface VersionData { version: number }

export type Reply =
  | { ok: true; data: VersionData | PrivateSnapshot | { code: string; selfId: string; token: string; snapshot: PrivateSnapshot } }
  | { ok: false; error: { code: ErrorCode; message: string } };

export function success(data: Extract<Reply, { ok: true }>['data']): Reply {
  return { ok: true, data };
}

const messages: Record<ErrorCode, string> = {
  INVALID_INPUT: 'Check the information and try again.',
  ROOM_NOT_FOUND: 'This room is unavailable. Check the code or ask for a new invite.',
  ROOM_FULL: 'This room already has 12 players.',
  ROOM_ACTIVE: 'A round is in progress. Try again after it ends.',
  NAME_TAKEN: 'Choose a name that no one else in this room is using.',
  UNAUTHORIZED: 'You do not have permission to do that.',
  WRONG_PHASE: 'This action is unavailable at this stage of the round.',
  NOT_YOUR_TURN: 'Wait for your turn.',
  ALREADY_SUBMITTED: 'You already submitted an action for this stage.',
  STALE_STATE: 'The room has changed. Review the current state and try again.',
  RATE_LIMITED: 'Too many requests. Wait a moment and try again.',
  CAPACITY: 'The server is at capacity. Try again later.',
  SESSION_EXPIRED: 'This session has expired. Join or create a new room.',
  POOL_EMPTY: 'Choose a category and difficulty with at least ten footballers.',
};

export function failure(code: ErrorCode): Reply {
  return { ok: false, error: { code, message: messages[code] } };
}

export interface Clock {
  now(): number;
  schedule(callback: () => void, delay: number): () => void;
}

export const systemClock: Clock = {
  now: Date.now,
  schedule(callback, delay) {
    const timeout = setTimeout(callback, delay);
    timeout.unref();
    return () => clearTimeout(timeout);
  },
};

export interface Member {
  readonly id: string;
  readonly name: string;
  readonly nameKey: string;
  readonly tokenHash: Buffer;
  readonly replay: Map<string, { digest: string; data: VersionData }>;
  socketId: string | null;
  disconnectedAt: number | null;
}

export interface Room {
  readonly code: string;
  readonly members: Map<string, Member>;
  hostId: string | null;
  version: number;
  lastActivityAt: number;
  game: GameState;
  roster: ReadonlyMap<string, string>;
  cancelTimer: (() => void) | null;
}

export function isActive(room: Room): boolean {
  return room.game.phase !== 'LOBBY' && room.game.phase !== 'RESULTS';
}

export const GRACE_MS = 60_000;
export const IDLE_MS = 15 * 60_000;
export const CLEANUP_MS = 30_000;
export const MAX_ROOMS = 50;
export const MAX_MEMBERS = 200;
export const MAX_REPLAY = 64;
