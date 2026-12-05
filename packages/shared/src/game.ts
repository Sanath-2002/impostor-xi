import { nameMatches } from './normalize.js';
import { clueTextSchema, guessTextSchema } from './protocol.js';
import type { AbortReason, ErrorCode, OutcomeReason, Phase } from './protocol.js';
import { drawFootballer, randomItem, shuffle } from './selection.js';
import type { FootballerAnswer, RandomIndex } from './selection.js';
import {
  defaultSettings, MAX_PLAYERS, MIN_PLAYERS, MIN_POOL_SIZE, REVEAL_SECONDS, ROUND_LIMIT_MS, settingsSchema,
} from './settings.js';
import type { Settings } from './settings.js';

interface GameBase {
  readonly mode: 'online' | 'local';
  readonly timedVerbal: boolean;
  readonly settings: Settings;
  readonly version: number;
  readonly scores: ReadonlyMap<string, number>;
  readonly usedFootballerIds: ReadonlySet<string>;
  readonly previousFootballerId: string | null;
}

type ActivePhase = Exclude<Phase, 'LOBBY' | 'RESULTS'>;
export type Winner = 'impostor' | 'innocents';

interface Outcome {
  readonly winner: Winner;
  readonly reason: OutcomeReason;
  readonly points: ReadonlyMap<string, number>;
}

interface Round {
  readonly id: string;
  readonly footballer: FootballerAnswer;
  readonly impostorId: string;
  readonly orderedPlayerIds: readonly string[];
  readonly readyIds: ReadonlySet<string>;
  readonly turnIndex: number;
  readonly clues: readonly { readonly playerId: string; readonly text: string | null }[];
  readonly votes: ReadonlyMap<string, string | null>;
  readonly deadlineAt: number | null;
  readonly hardDeadlineAt: number | null;
}

type Lobby = GameBase & { readonly phase: 'LOBBY'; readonly round: null; readonly abortReason: AbortReason | null };
type Active = GameBase & { readonly phase: ActivePhase; readonly round: Round; readonly abortReason: null };
type Results = GameBase & {
  readonly phase: 'RESULTS';
  readonly round: Round & { readonly outcome: Outcome };
  readonly abortReason: null;
};
export type GameState = Lobby | Active | Results;

export interface Deadline {
  readonly kind: 'phase' | 'hard';
  readonly roundId: string;
  readonly phase: ActivePhase;
  readonly turnIndex: number;
  readonly at: number;
}

type RoundAction = { roundId: string; playerId: string } & (
  | { type: 'ready' }
  | { type: 'clue'; text: string | null }
  | { type: 'vote'; targetId: string | null }
  | { type: 'guess'; text: string }
);

export type GameAction =
  | RoundAction
  | { type: 'settings'; settings: Settings }
  | { type: 'start'; roundId: string; participantIds: readonly string[]; pool: readonly FootballerAnswer[]; draw: RandomIndex }
  | { type: 'timer'; deadline: Deadline }
  | { type: 'finish-discussion'; roundId: string }
  | { type: 'rematch'; roundId: string }
  | { type: 'participant-removed'; playerId: string };

export type GameUpdate =
  | { state: GameState; ok: true }
  | { state: GameState; ok: false; error: ErrorCode };

export function createGame(mode: 'online' | 'local', settings: Settings = defaultSettings, timedVerbal = false): GameState {
  return {
    mode, timedVerbal, settings: settingsSchema.parse(settings), version: 0, phase: 'LOBBY', round: null,
    abortReason: null, scores: new Map(), usedFootballerIds: new Set(), previousFootballerId: null,
  };
}

function changed<T extends GameState>(state: T): T {
  return { ...state, version: state.version + 1 };
}

function toLobby(state: Active | Results, abortReason: AbortReason | null): Lobby {
  return changed({ ...state, phase: 'LOBBY', round: null, abortReason });
}

function toPhase(state: Active, phase: ActivePhase, at: number, seconds: number): Active {
  const verbal = phase === 'CLUES' || phase === 'DISCUSSION';
  const timed = state.mode === 'online' || (verbal && state.timedVerbal);
  return changed({
    ...state, phase, round: { ...state.round, deadlineAt: timed ? at + seconds * 1000 : null },
  });
}

function finish(state: Active, winner: Winner, reason: OutcomeReason): Results {
  const scores = new Map(state.scores);
  const points = new Map<string, number>();
  for (const id of state.round.orderedPlayerIds) {
    const earned = id === state.round.impostorId
      ? (winner === 'impostor' ? 2 : 0)
      : (winner === 'innocents' ? 1 : 0);
    points.set(id, earned);
    scores.set(id, (scores.get(id) ?? 0) + earned);
  }
  return changed({
    ...state, phase: 'RESULTS', scores,
    round: { ...state.round, deadlineAt: null, hardDeadlineAt: null, outcome: { winner, reason, points } },
  });
}

function recordClue(state: Active, text: string | null, at: number): Active {
  const { round } = state;
  const playerId = round.orderedPlayerIds[round.turnIndex]!;
  const turnIndex = round.turnIndex + 1;
  const updated = { ...state, round: { ...round, turnIndex, clues: [...round.clues, { playerId, text }] } };
  return turnIndex === round.orderedPlayerIds.length
    ? toPhase(updated, 'DISCUSSION', at, state.settings.discussionSeconds)
    : toPhase(updated, 'CLUES', at, state.settings.clueSeconds);
}

function tally(state: Active, at: number): GameState {
  const counts = new Map<string, number>();
  for (const target of state.round.votes.values()) {
    if (target !== null) counts.set(target, (counts.get(target) ?? 0) + 1);
  }
  if (counts.size === 0) return finish(state, 'impostor', 'NO_VOTES');

  const highest = Math.max(...counts.values());
  const leaders = [...counts].filter(([, count]) => count === highest);
  if (leaders.length > 1) return finish(state, 'impostor', 'TIE');
  if (leaders[0]![0] !== state.round.impostorId) return finish(state, 'impostor', 'INNOCENT_ACCUSED');
  return toPhase(state, 'FINAL_GUESS', at, state.settings.guessSeconds);
}

export function nextDeadline(state: GameState): Deadline | null {
  if (state.phase === 'LOBBY' || state.phase === 'RESULTS') return null;
  const { id, deadlineAt, hardDeadlineAt, turnIndex } = state.round;
  const ticket = { roundId: id, phase: state.phase, turnIndex };
  if (hardDeadlineAt !== null && (deadlineAt === null || hardDeadlineAt <= deadlineAt)) {
    return { ...ticket, kind: 'hard', at: hardDeadlineAt };
  }
  return deadlineAt === null ? null : { ...ticket, kind: 'phase', at: deadlineAt };
}

function expire(state: Active, deadline: Deadline): GameState {
  if (deadline.kind === 'hard') return toLobby(state, 'ROUND_TIME_LIMIT');
  switch (state.phase) {
    case 'REVEAL': return toPhase(state, 'CLUES', deadline.at, state.settings.clueSeconds);
    case 'CLUES': return recordClue(state, null, deadline.at);
    case 'DISCUSSION': return toPhase(state, 'VOTING', deadline.at, state.settings.voteSeconds);
    case 'VOTING': return tally(state, deadline.at);
    case 'FINAL_GUESS': return finish(state, 'innocents', 'GUESS_TIMEOUT');
  }
}

function advanceDue(state: GameState, now: number): GameState {
  while (state.phase !== 'LOBBY' && state.phase !== 'RESULTS') {
    const deadline = nextDeadline(state);
    if (!deadline || now < deadline.at) break;
    state = expire(state, deadline);
  }
  return state;
}

const accepted = (state: GameState): GameUpdate => ({ state, ok: true });
const rejected = (state: GameState, error: ErrorCode): GameUpdate => ({ state, ok: false, error });

function start(state: GameState, action: Extract<GameAction, { type: 'start' }>, now: number): GameUpdate {
  if (state.phase !== 'LOBBY') return rejected(state, 'WRONG_PHASE');
  const { participantIds, pool, draw, roundId } = action;
  if (participantIds.length < MIN_PLAYERS || participantIds.length > MAX_PLAYERS
    || new Set(participantIds).size !== participantIds.length) {
    return rejected(state, 'INVALID_INPUT');
  }
  if (pool.length < MIN_POOL_SIZE) return rejected(state, 'POOL_EMPTY');
  const pick = drawFootballer(pool, state.usedFootballerIds, state.previousFootballerId, draw)!;
  const round: Round = {
    id: roundId, footballer: pick.footballer, impostorId: randomItem(participantIds, draw),
    orderedPlayerIds: shuffle(participantIds, draw), readyIds: new Set(), turnIndex: 0, clues: [], votes: new Map(),
    deadlineAt: state.mode === 'online' ? now + REVEAL_SECONDS * 1000 : null,
    hardDeadlineAt: state.mode === 'online' ? now + ROUND_LIMIT_MS : null,
  };
  return accepted(changed({
    ...state, phase: 'REVEAL', round, abortReason: null,
    usedFootballerIds: pick.used, previousFootballerId: pick.footballer.id,
  }));
}

function play(state: GameState, action: RoundAction, now: number): GameUpdate {
  if (state.phase === 'LOBBY' || state.phase === 'RESULTS') return rejected(state, 'WRONG_PHASE');
  const { round } = state;
  const { playerId } = action;
  if (action.roundId !== round.id) return rejected(state, 'STALE_STATE');
  if (!round.orderedPlayerIds.includes(playerId)) return rejected(state, 'UNAUTHORIZED');

  switch (action.type) {
    case 'ready': {
      if (state.phase !== 'REVEAL') return rejected(state, 'WRONG_PHASE');
      if (round.readyIds.has(playerId)) return rejected(state, 'ALREADY_SUBMITTED');
      const readyIds = new Set(round.readyIds).add(playerId);
      const next = { ...state, round: { ...round, readyIds } };
      return accepted(readyIds.size === round.orderedPlayerIds.length
        ? toPhase(next, 'CLUES', now, state.settings.clueSeconds)
        : changed(next));
    }
    case 'clue': {
      if (state.phase !== 'CLUES') return rejected(state, 'WRONG_PHASE');
      if (round.orderedPlayerIds[round.turnIndex] !== playerId) return rejected(state, 'NOT_YOUR_TURN');
      const parsed = clueTextSchema.nullable().safeParse(action.text);
      if (!parsed.success) return rejected(state, 'INVALID_INPUT');
      const text = parsed.data;
      if (text !== null && nameMatches(text, round.footballer.name, round.footballer.aliases)) {
        return rejected(state, 'INVALID_INPUT');
      }
      return accepted(recordClue(state, text, now));
    }
    case 'vote': {
      if (state.phase !== 'VOTING') return rejected(state, 'WRONG_PHASE');
      if (round.votes.has(playerId)) return rejected(state, 'ALREADY_SUBMITTED');
      const { targetId } = action;
      if (targetId !== null && (targetId === playerId || !round.orderedPlayerIds.includes(targetId))) {
        return rejected(state, 'INVALID_INPUT');
      }
      const votes = new Map(round.votes).set(playerId, targetId);
      const next = { ...state, round: { ...round, votes } };
      return accepted(votes.size === round.orderedPlayerIds.length ? tally(next, now) : changed(next));
    }
    case 'guess': {
      if (state.phase !== 'FINAL_GUESS') return rejected(state, 'WRONG_PHASE');
      if (playerId !== round.impostorId) return rejected(state, 'UNAUTHORIZED');
      const guess = guessTextSchema.safeParse(action.text);
      if (!guess.success) return rejected(state, 'INVALID_INPUT');
      const correct = nameMatches(guess.data, round.footballer.name, round.footballer.aliases);
      return accepted(correct
        ? finish(state, 'impostor', 'GUESS_CORRECT')
        : finish(state, 'innocents', 'GUESS_WRONG'));
    }
  }
}

export function reduceGame(state: GameState, action: GameAction, now: number): GameUpdate {
  if (action.type === 'timer') {
    const current = nextDeadline(state);
    const scheduled = action.deadline;
    if (!current || current.roundId !== scheduled.roundId || current.at !== scheduled.at
      || current.kind !== scheduled.kind || current.phase !== scheduled.phase
      || current.turnIndex !== scheduled.turnIndex) return accepted(state);
    return accepted(advanceDue(state, now));
  }

  state = advanceDue(state, now);

  switch (action.type) {
    case 'start': return start(state, action, now);
    case 'settings': {
      if (state.phase !== 'LOBBY') return rejected(state, 'WRONG_PHASE');
      const settings = settingsSchema.safeParse(action.settings);
      return settings.success ? accepted(changed({ ...state, settings: settings.data })) : rejected(state, 'INVALID_INPUT');
    }
    case 'rematch': {
      if (state.phase !== 'RESULTS') return rejected(state, 'WRONG_PHASE');
      if (action.roundId !== state.round.id) return rejected(state, 'STALE_STATE');
      return accepted(toLobby(state, null));
    }
    case 'finish-discussion': {
      if (state.mode !== 'local' || state.phase !== 'DISCUSSION') return rejected(state, 'WRONG_PHASE');
      if (action.roundId !== state.round.id) return rejected(state, 'STALE_STATE');
      return accepted(toPhase(state, 'VOTING', now, state.settings.voteSeconds));
    }
    case 'participant-removed': {
      const scores = new Map(state.scores);
      const removedScore = scores.delete(action.playerId);
      if (state.phase !== 'LOBBY' && state.phase !== 'RESULTS' && state.round.orderedPlayerIds.includes(action.playerId)) {
        return accepted(toLobby({ ...state, scores }, 'PLAYER_LEFT'));
      }
      return accepted(removedScore ? changed({ ...state, scores }) : state);
    }
    default: return play(state, action, now);
  }
}
