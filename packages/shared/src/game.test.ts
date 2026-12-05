import { describe, expect, it } from 'vitest';
import { createGame, nextDeadline, reduceGame } from './game.js';
import type { GameAction, GameState } from './game.js';
import { defaultSettings, ROUND_LIMIT_MS } from './settings.js';

const ids = ['a', 'b', 'c'];
const pool = [
  { id: 'eto-o', name: "Samuel Eto'o", aliases: ["Eto'o"] },
  ...Array.from({ length: 9 }, (_, index) => ({ id: `fixture-${index}`, name: `Fixture ${index}`, aliases: [] })),
];
const start = {
  type: 'start', roundId: 'round-1', participantIds: ids, pool, draw: () => 0,
} satisfies GameAction;

function apply(state: GameState, action: GameAction, now: number): GameState {
  const update = reduceGame(state, action, now);
  if (!update.ok) throw new Error(`Unexpected ${update.error} from ${action.type}`);
  return update.state;
}

function timer(state: GameState, now?: number): GameState {
  const deadline = nextDeadline(state);
  if (!deadline) throw new Error('Expected a deadline');
  return apply(state, { type: 'timer', deadline }, now ?? deadline.at);
}

function atVote(): GameState {
  let state = apply(createGame('online'), start, 0);
  while (state.phase !== 'VOTING') state = timer(state);
  return state;
}

function vote(state: GameState, playerId: string, targetId: string | null, now = 151_000) {
  return apply(state, { type: 'vote', roundId: start.roundId, playerId, targetId }, now);
}

function atGuess() {
  return vote(vote(vote(atVote(), 'a', 'b'), 'b', 'a'), 'c', 'a');
}

function result(state: GameState, reason: string, winner: string) {
  expect(state.phase).toBe('RESULTS');
  if (state.phase !== 'RESULTS') throw new Error('Expected results');
  expect(state.round.outcome).toMatchObject({ reason, winner });
  return state;
}

describe('game reducer', () => {
  it('requires a unique roster of 3–12 players and an eligible pool', () => {
    const state = createGame('online');
    for (const participantIds of [ids.slice(0, 2), ['a', 'a', 'b'], Array.from({ length: 13 }, (_, i) => String(i))]) {
      expect(reduceGame(state, { ...start, participantIds }, 0)).toEqual({ state, ok: false, error: 'INVALID_INPUT' });
    }
    expect(reduceGame(state, { ...start, pool: pool.slice(0, 9) }, 0)).toEqual({ state, ok: false, error: 'POOL_EMPTY' });
    expect(apply(state, { ...start, participantIds: Array.from({ length: 12 }, (_, i) => String(i)) }, 0).round?.orderedPlayerIds).toHaveLength(12);
  });

  it('draws an impostor and a footballer independently, then shuffles a copied roster', () => {
    const calls: number[] = [];
    const lobby = createGame('online');
    const state = apply(lobby, { ...start, draw: (size) => { calls.push(size); return size - 1; } }, 100);
    expect(calls).toEqual([10, 3, 3, 2]);
    expect(state.round).toMatchObject({ impostorId: 'c', footballer: pool[9], orderedPlayerIds: ids });
    expect(lobby.usedFootballerIds.size).toBe(0);
    expect(state.usedFootballerIds).toEqual(new Set(['fixture-8']));
    expect(nextDeadline(state)?.at).toBe(30_100);
  });

  it('validates readiness, clue ownership, aliases, explicit passes, and the ordered turn timer', () => {
    let state = apply(createGame('online'), start, 0);
    const ready = { type: 'ready', roundId: start.roundId, playerId: 'a' } satisfies GameAction;
    state = apply(state, ready, 100);
    expect(reduceGame(state, ready, 100)).toEqual({ state, ok: false, error: 'ALREADY_SUBMITTED' });
    expect(reduceGame(state, { ...ready, playerId: 'waiting' }, 100).ok).toBe(false);
    state = apply(apply(state, { ...ready, playerId: 'b' }, 200), { ...ready, playerId: 'c' }, 300);
    const clue = { type: 'clue', roundId: start.roundId, playerId: 'b', text: 'Eto’o!' } satisfies GameAction;
    expect(nextDeadline(state)?.at).toBe(20_300);
    expect(reduceGame(state, { ...clue, playerId: 'a' }, 400)).toEqual({ state, ok: false, error: 'NOT_YOUR_TURN' });
    expect(reduceGame(state, clue, 400)).toEqual({ state, ok: false, error: 'INVALID_INPUT' });
    state = apply(state, { ...clue, text: '  Fast striker  ' }, 400);
    state = apply(state, { ...clue, playerId: 'c', text: null }, 500);
    state = timer(state);
    expect(state.round?.clues).toEqual([
      { playerId: 'b', text: 'Fast striker' }, { playerId: 'c', text: null }, { playerId: 'a', text: null },
    ]);
    expect(state.phase).toBe('DISCUSSION');
  });

  it('rejects invalid and duplicate votes while preserving an explicit abstention', () => {
    const state = atVote();
    const action = { type: 'vote', roundId: start.roundId, playerId: 'a', targetId: 'a' } satisfies GameAction;
    expect(reduceGame(state, action, 151_000)).toMatchObject({ ok: false, error: 'INVALID_INPUT' });
    expect(reduceGame(state, { ...action, targetId: 'waiting' }, 151_000)).toMatchObject({ ok: false, error: 'INVALID_INPUT' });
    const next = vote(state, 'a', null);
    expect(next.round?.votes.get('a')).toBeNull();
    expect(state.round?.votes.has('a')).toBe(false);
    expect(reduceGame(next, { ...action, targetId: 'b' }, 151_000)).toMatchObject({ ok: false, error: 'ALREADY_SUBMITTED' });
  });

  it('gives the impostor the win with all explicit abstentions or when nobody votes', () => {
    const state = atVote();
    result(vote(vote(vote(state, 'a', null), 'b', null), 'c', null), 'NO_VOTES', 'impostor');
    const expired = result(timer(state), 'NO_VOTES', 'impostor');
    expect(expired.round.votes.size).toBe(0);
    expect(expired.scores.get('a')).toBe(2);
  });

  it('treats a two-way highest tie and a unique highest innocent as impostor wins', () => {
    const state = atVote();
    result(vote(vote(vote(state, 'a', 'b'), 'b', 'a'), 'c', null), 'TIE', 'impostor');
    result(vote(vote(vote(state, 'a', 'b'), 'b', null), 'c', 'b'), 'INNOCENT_ACCUSED', 'impostor');
  });

  it('accepts a normalized exact alias in the final guess and scores only once', () => {
    const state = atGuess();
    const guess = { type: 'guess', roundId: start.roundId, playerId: 'a', text: '  Éto’o! ' } satisfies GameAction;
    expect(reduceGame(state, { ...guess, playerId: 'b' }, 152_000)).toMatchObject({ ok: false, error: 'UNAUTHORIZED' });
    const completed = result(apply(state, guess, 152_000), 'GUESS_CORRECT', 'impostor');
    expect([...completed.scores]).toEqual([['b', 0], ['c', 0], ['a', 2]]);
    expect(reduceGame(completed, guess, 153_000).state).toBe(completed);
    const lobby = apply(completed, { type: 'rematch', roundId: start.roundId }, 154_000);
    expect(lobby.scores).toEqual(completed.scores);
    const second = apply(lobby, { ...start, roundId: 'second-round' }, 155_000);
    expect(second.round?.footballer.id).not.toBe(pool[0]?.id);
    expect(second.scores.get('a')).toBe(2);
  });

  it.each([false, true])('gives the others the win on a wrong guess or timeout, timeout=%s', (timeout) => {
    const state = atGuess();
    const completed = timeout ? timer(state) : apply(state, {
      type: 'guess', roundId: start.roundId, playerId: 'a', text: "This is Samuel Eto'o",
    }, 152_000);
    const end = result(completed, timeout ? 'GUESS_TIMEOUT' : 'GUESS_WRONG', 'innocents');
    expect(Object.fromEntries(end.scores)).toEqual({ a: 0, b: 1, c: 1 });
  });

  it('processes exact deadline boundaries first and ignores stale callbacks', () => {
    const reveal = apply(createGame('online'), start, 0);
    const deadline = nextDeadline(reveal)!;
    expect(apply(reveal, { type: 'timer', deadline }, 29_999)).toBe(reveal);
    const ready = { type: 'ready', roundId: start.roundId, playerId: 'a' } satisfies GameAction;
    const late = reduceGame(reveal, ready, 30_000);
    expect(late).toMatchObject({ ok: false, error: 'WRONG_PHASE', state: { phase: 'CLUES' } });
    expect(apply(late.state, { type: 'timer', deadline }, 50_000)).toBe(late.state);
    const current = timer(late.state, 70_000);
    expect(current.round?.clues).toHaveLength(2);
    expect(nextDeadline(current)?.at).toBe(90_000);
  });

  it('ignores a previous clue timer even when its absolute deadline matches the current turn', () => {
    const first = timer(apply(createGame('online'), start, 0));
    const oldTimer = nextDeadline(first)!;
    const second = apply(first, { type: 'clue', roundId: start.roundId, playerId: 'b', text: null }, 30_000);
    expect(nextDeadline(second)?.at).toBe(oldTimer.at);
    expect(apply(second, { type: 'timer', deadline: oldTimer }, oldTimer.at)).toBe(second);
    expect(timer(second).round?.clues).toHaveLength(2);
  });

  it('processes a partial vote at deadline before a late guess can change the outcome', () => {
    const state = vote(atVote(), 'b', 'a');
    const guess = { type: 'guess', roundId: start.roundId, playerId: 'a', text: "Samuel Eto'o" } satisfies GameAction;
    const guessState = timer(state);
    const deadline = nextDeadline(guessState)!;
    expect(result(reduceGame(guessState, guess, deadline.at).state, 'GUESS_TIMEOUT', 'innocents').phase).toBe('RESULTS');
    expect(reduceGame(guessState, guess, deadline.at)).toMatchObject({ ok: false, error: 'WRONG_PHASE' });
  });

  it('aborts only for a departing roster member and retains the answer history', () => {
    const state = apply(createGame('online'), start, 0);
    expect(apply(state, { type: 'participant-removed', playerId: 'waiting' }, 10)).toBe(state);
    const aborted = apply(state, { type: 'participant-removed', playerId: 'b' }, 10);
    expect(aborted).toMatchObject({ phase: 'LOBBY', round: null, abortReason: 'PLAYER_LEFT' });
    expect(aborted.scores.size).toBe(0);
    expect(aborted.usedFootballerIds).toEqual(state.usedFootballerIds);
  });

  it('prioritizes the hard cap on simultaneous due work and awards no points', () => {
    const state = apply(createGame('online'), start, 0);
    if (state.phase !== 'REVEAL') throw new Error('Expected reveal');
    const longRound = { ...state, round: { ...state.round, deadlineAt: ROUND_LIMIT_MS } };
    expect(nextDeadline(longRound)).toMatchObject({ kind: 'hard', at: ROUND_LIMIT_MS });
    const expired = timer(longRound);
    expect(expired).toMatchObject({ phase: 'LOBBY', round: null, abortReason: 'ROUND_TIME_LIMIT' });
    expect(expired.scores.size).toBe(0);
    expect(expired.usedFootballerIds).toEqual(state.usedFootballerIds);
  });

  it('locks settings in active rounds and treats a mismatched round as stale', () => {
    const state = apply(createGame('online'), start, 0);
    expect(reduceGame(state, { type: 'settings', settings: defaultSettings }, 1)).toMatchObject({ ok: false, error: 'WRONG_PHASE' });
    expect(reduceGame(state, { type: 'ready', roundId: 'old', playerId: 'a' }, 1)).toMatchObject({ ok: false, error: 'STALE_STATE' });
  });

  it('keeps private local handoffs untimed, with optional verbal phase timers', () => {
    let state = apply(createGame('local', defaultSettings, true), start, 0);
    expect(nextDeadline(state)).toBeNull();
    for (const playerId of ids) state = apply(state, { type: 'ready', roundId: start.roundId, playerId }, 901_000);
    expect(nextDeadline(state)).toMatchObject({ phase: 'CLUES', at: 921_000 });
    for (const playerId of state.round!.orderedPlayerIds) {
      state = apply(state, { type: 'clue', roundId: start.roundId, playerId, text: null }, 902_000);
    }
    expect(nextDeadline(state)).toMatchObject({ phase: 'DISCUSSION', at: 962_000 });
    state = apply(state, { type: 'finish-discussion', roundId: start.roundId }, 903_000);
    expect(nextDeadline(state)).toBeNull();
    state = vote(vote(vote(state, 'a', null, 950_000), 'b', 'a', 960_000), 'c', 'a', 970_000);
    expect(state.phase).toBe('FINAL_GUESS');
    expect(nextDeadline(state)).toBeNull();
    result(apply(state, { type: 'guess', roundId: start.roundId, playerId: 'a', text: "Eto'o" }, 1_999_999), 'GUESS_CORRECT', 'impostor');
  });
});
