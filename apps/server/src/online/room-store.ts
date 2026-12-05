import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { eligibleFootballers, releaseDataset } from '@impostor/dataset';
import { createGame, MAX_PLAYERS, MIN_POOL_SIZE, nextDeadline, normalizeName, reduceGame } from '@impostor/shared';
import type { Deadline, FootballerAnswer, GameAction, PrivateSnapshot, RandomIndex, Settings } from '@impostor/shared';
import {
  failure, GRACE_MS, IDLE_MS, isActive, MAX_MEMBERS, MAX_REPLAY, MAX_ROOMS, success,
} from './model.ts';
import type { Clock, Command, Member, Reply, Room } from './model.ts';
import { privateSnapshot, publicSnapshot } from './projection.ts';
import { digest, roomCode, token } from './security.ts';

interface Notifier {
  snapshot(socketId: string, view: PrivateSnapshot): void;
  close(socketId: string, expired: boolean): void;
}

type Unbound = Extract<Command, { event: 'room:create' | 'room:join' | 'room:resume' }>;
type Bound = Exclude<Command, Unbound>;
type Mutation = Exclude<Bound, { event: 'room:sync' }>;
type GameMutation = Exclude<Mutation, { event: 'room:leave' }>;
type Due = { kind: 'game'; at: number; deadline: Deadline }
  | { kind: 'grace'; at: number; member: Member }
  | { kind: 'idle'; at: number };

export interface RulesOptions {
  readonly pool?: (settings: Settings) => readonly FootballerAnswer[];
  readonly draw?: RandomIndex;
}

export class RoomStore {
  private readonly rooms = new Map<string, Room>();
  private readonly bindings = new Map<string, { room: Room; member: Member }>();
  private readonly clock: Clock;
  private readonly notify: Notifier;
  private readonly pool: NonNullable<RulesOptions['pool']>;
  private readonly draw: RandomIndex;
  private memberCount = 0;

  constructor(clock: Clock, notify: Notifier, rules: RulesOptions) {
    this.clock = clock;
    this.notify = notify;
    this.pool = rules.pool ?? ((settings) => eligibleFootballers(releaseDataset, settings));
    this.draw = rules.draw ?? randomInt;
  }

  isBound(socketId: string) {
    return this.bindings.has(socketId);
  }

  stats() {
    return { rooms: this.rooms.size, members: this.memberCount, bindings: this.bindings.size };
  }

  execute(socketId: string, command: Command): Reply {
    const now = this.clock.now();
    switch (command.event) {
      case 'room:create':
      case 'room:join':
      case 'room:resume':
        if (this.isBound(socketId)) return failure('UNAUTHORIZED');
        return this.enter(socketId, command, now);
      default:
        return this.bound(socketId, command, now);
    }
  }

  disconnected(socketId: string) {
    const binding = this.bindings.get(socketId);
    if (!binding) return;
    const { room, member } = binding;
    const now = this.clock.now();
    if (!this.advance(room, now) || member.socketId !== socketId) return;

    this.bindings.delete(socketId);
    member.socketId = null;
    member.disconnectedAt = now;
    if (room.hostId === member.id) room.hostId = this.firstConnected(room);
    this.commit(room, now);
  }

  sweep() {
    const now = this.clock.now();
    for (const room of this.rooms.values()) this.advance(room, now);
  }

  close() {
    for (const room of this.rooms.values()) room.cancelTimer?.();
    this.rooms.clear();
    this.bindings.clear();
    this.memberCount = 0;
  }

  private enter(socketId: string, command: Unbound, now: number): Reply {
    if (command.event === 'room:create') {
      if (this.rooms.size >= MAX_ROOMS || this.memberCount >= MAX_MEMBERS) return failure('CAPACITY');
      const { name, settings } = command.payload;
      if (this.pool(settings).length < MIN_POOL_SIZE) return failure('POOL_EMPTY');

      let code: string;
      do { code = roomCode(); } while (this.rooms.has(code));

      const room: Room = {
        code, members: new Map(), hostId: null, version: 0, lastActivityAt: now,
        game: createGame('online', settings), roster: new Map(), cancelTimer: null,
      };
      this.rooms.set(code, room);
      return this.addMember(room, socketId, name, now);
    }

    const room = this.rooms.get(command.payload.code);
    if (!room || !this.advance(room, now)) {
      return failure(command.event === 'room:resume' ? 'SESSION_EXPIRED' : 'ROOM_NOT_FOUND');
    }

    if (command.event === 'room:resume') {
      const provided = digest(command.payload.token);
      const member = Array.from(room.members.values()).find((entry) => timingSafeEqual(entry.tokenHash, provided));
      if (!member) return failure('SESSION_EXPIRED');

      const replaced = member.socketId;
      if (replaced !== null) this.bindings.delete(replaced);
      this.bind(room, member, socketId);
      if (room.hostId === null) room.hostId = member.id;
      if (replaced !== null) this.notify.close(replaced, false);
      this.commit(room, now);
      return success(this.view(room, member, now));
    }

    if (isActive(room)) return failure('ROOM_ACTIVE');
    if (room.members.size >= MAX_PLAYERS) return failure('ROOM_FULL');
    if (this.memberCount >= MAX_MEMBERS) return failure('CAPACITY');
    const nameKey = normalizeName(command.payload.name);
    if (Array.from(room.members.values()).some((entry) => entry.nameKey === nameKey)) return failure('NAME_TAKEN');
    return this.addMember(room, socketId, command.payload.name, now);
  }

  private addMember(room: Room, socketId: string, name: string, now: number): Reply {
    const secret = token();
    const member: Member = {
      id: randomUUID(), name, nameKey: normalizeName(name), tokenHash: digest(secret),
      socketId: null, disconnectedAt: null, replay: new Map(),
    };
    room.members.set(member.id, member);
    this.memberCount++;
    this.bind(room, member, socketId);
    if (room.hostId === null) room.hostId = member.id;
    this.commit(room, now);
    return success({ code: room.code, selfId: member.id, token: secret, snapshot: this.view(room, member, now) });
  }

  private bind(room: Room, member: Member, socketId: string) {
    member.socketId = socketId;
    member.disconnectedAt = null;
    this.bindings.set(socketId, { room, member });
  }

  private bound(socketId: string, command: Bound, now: number): Reply {
    const binding = this.bindings.get(socketId);
    if (!binding) return failure('UNAUTHORIZED');
    const { room, member } = binding;
    if (!this.advance(room, now) || member.socketId !== socketId) return failure('SESSION_EXPIRED');

    if (command.event === 'room:sync') {
      this.notify.snapshot(socketId, this.view(room, member, now));
      return success({ version: room.version });
    }
    return this.mutate(room, member, socketId, command, now);
  }

  private mutate(room: Room, member: Member, socketId: string, command: Mutation, now: number): Reply {
    const { requestId, expectedVersion } = command.payload;
    const signature = digest(JSON.stringify(command)).toString('hex');
    const cached = member.replay.get(requestId);
    if (cached) return signature === cached.digest ? success(cached.data) : failure('INVALID_INPUT');
    if (expectedVersion !== room.version) {
      this.notify.snapshot(socketId, this.view(room, member, now));
      return failure('STALE_STATE');
    }

    switch (command.event) {
      case 'room:settings':
      case 'game:start':
      case 'game:rematch':
        if (room.hostId !== member.id) return failure('UNAUTHORIZED');
        break;
    }

    if (command.event === 'room:leave') {
      this.remove(room, member, now);
      if (room.members.size === 0) room.version++;
      else this.commit(room, now);
      return success({ version: room.version });
    }

    const action = this.gameAction(room, member.id, command);
    if (!action) return failure('POOL_EMPTY');
    const update = reduceGame(room.game, action, now);
    if (!update.ok) return failure(update.error);
    room.game = update.state;

    if (command.event === 'game:start') {
      room.roster = new Map(room.game.round!.orderedPlayerIds.map((id) => [id, room.members.get(id)!.name]));
    } else if (room.game.phase === 'LOBBY') {
      room.roster = new Map();
    }

    this.commit(room, now);
    const data = { version: room.version };
    member.replay.set(requestId, { digest: signature, data });
    if (member.replay.size > MAX_REPLAY) member.replay.delete(member.replay.keys().next().value!);
    return success(data);
  }

  private gameAction(room: Room, playerId: string, command: GameMutation): GameAction | null {
    const { event, payload } = command;
    switch (event) {
      case 'room:settings':
        if (room.game.phase === 'LOBBY' && this.pool(payload.settings).length < MIN_POOL_SIZE) return null;
        return { type: 'settings', settings: payload.settings };
      case 'game:start':
        return { type: 'start', roundId: randomUUID(), draw: this.draw, pool: this.pool(room.game.settings),
          participantIds: Array.from(room.members.values()).filter((member) => member.socketId !== null).map(({ id }) => id) };
      case 'game:rematch': return { type: 'rematch', roundId: payload.roundId };
      case 'game:ready': return { type: 'ready', roundId: payload.roundId, playerId };
      case 'game:clue': return { type: 'clue', roundId: payload.roundId, playerId, text: payload.text };
      case 'game:vote': return { type: 'vote', roundId: payload.roundId, playerId, targetId: payload.targetId };
      case 'game:guess': return { type: 'guess', roundId: payload.roundId, playerId, text: payload.text };
    }
  }

  private firstConnected(room: Room) {
    return Array.from(room.members.values()).find((candidate) => candidate.socketId !== null)?.id ?? null;
  }

  private remove(room: Room, member: Member, at: number) {
    if (member.socketId !== null) this.bindings.delete(member.socketId);
    room.members.delete(member.id);
    this.memberCount--;
    if (room.hostId === member.id) room.hostId = this.firstConnected(room);
    room.game = reduceGame(room.game, { type: 'participant-removed', playerId: member.id }, at).state;
    if (room.game.phase === 'LOBBY') room.roster = new Map();
    if (room.members.size === 0) this.deleteRoom(room, false);
  }

  private deleteRoom(room: Room, expired: boolean) {
    this.rooms.delete(room.code);
    room.cancelTimer?.();
    room.cancelTimer = null;
    this.memberCount -= room.members.size;
    for (const { socketId } of room.members.values()) {
      if (socketId === null) continue;
      this.bindings.delete(socketId);
      this.notify.close(socketId, expired);
    }
    room.members.clear();
  }

  private view(room: Room, member: Member, now: number) {
    return privateSnapshot(room, member, publicSnapshot(room, now));
  }

  private publish(room: Room, now: number) {
    const shared = publicSnapshot(room, now);
    for (const member of room.members.values()) {
      if (member.socketId !== null) this.notify.snapshot(member.socketId, privateSnapshot(room, member, shared));
    }
  }

  private commit(room: Room, at: number) {
    room.lastActivityAt = at;
    room.version++;
    this.publish(room, at);
    this.arm(room);
  }

  private nextDue(room: Room): Due | null {
    const deadline = nextDeadline(room.game);
    let next: Due | null = deadline ? { kind: 'game', at: deadline.at, deadline } : null;
    if (!isActive(room)) next = { kind: 'idle', at: room.lastActivityAt + IDLE_MS };
    for (const member of room.members.values()) {
      if (member.disconnectedAt === null) continue;
      const at = member.disconnectedAt + GRACE_MS;
      if (!next || at < next.at) next = { kind: 'grace', at, member };
    }
    return next;
  }

  private advance(room: Room, now: number): boolean {
    let changed = false;
    for (let next = this.nextDue(room); next && next.at <= now; next = this.nextDue(room)) {
      if (next.kind === 'idle') {
        this.deleteRoom(room, true);
        return false;
      }
      if (next.kind === 'grace') {
        this.remove(room, next.member, next.at);
        if (room.members.size === 0) return false;
      } else {
        room.game = reduceGame(room.game, { type: 'timer', deadline: next.deadline }, next.at).state;
        if (room.game.phase === 'LOBBY') room.roster = new Map();
      }
      room.lastActivityAt = next.at;
      room.version++;
      changed = true;
    }
    if (changed) {
      this.publish(room, now);
      this.arm(room);
    }
    return true;
  }

  private arm(room: Room) {
    room.cancelTimer?.();
    const next = this.nextDue(room);
    room.cancelTimer = null;
    if (!next) return;

    const cancel = this.clock.schedule(() => {
      if (room.cancelTimer !== cancel || this.rooms.get(room.code) !== room) return;
      room.cancelTimer = null;
      if (this.advance(room, this.clock.now()) && room.cancelTimer === null) this.arm(room);
    }, Math.max(0, next.at - this.clock.now()));
    room.cancelTimer = cancel;
  }
}
