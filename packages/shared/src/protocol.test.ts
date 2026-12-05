import { describe, expect, it } from 'vitest';
import { nameMatches, normalizeName } from './normalize.js';
import {
  acknowledgementSchema, commandSchemas, playerNameSchema, privateSnapshotSchema, publicSnapshotSchema,
  roomClosedSchema, ROOM_CODE_ALPHABET,
} from './protocol.js';
import { defaultSettings, settingsSchema } from './settings.js';

const requestId = '9fdc892e-964e-4af4-bf5f-d94268accc37';
const lobby = {
  code: 'ABC234', hostId: 'a', phase: 'LOBBY', version: 0, settings: defaultSettings,
  players: [{ id: 'a', name: 'Ana', connected: true, score: 0 }], roundId: null, roundPlayerIds: [], deadlineAt: null,
  serverNow: 0, turnPlayerId: null, clues: [], readyCount: 0, voteCount: 0, abortReason: null,
};
const hidden = { selfId: 'a', role: null, ready: false, vote: { submitted: false, targetId: null } };

describe('shared protocol', () => {
  it('accepts documented preset combinations and rejects variants and extra fields', () => {
    expect(settingsSchema.parse(defaultSettings)).toEqual(defaultSettings);
    expect(settingsSchema.safeParse({ ...defaultSettings, guessSeconds: 45, category: 'world-cup' }).success).toBe(true);
    expect(settingsSchema.safeParse({ ...defaultSettings, clueSeconds: 9 }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...defaultSettings, maxPlayers: 20 }).success).toBe(false);
  });

  it('validates room codes and human text at the boundary', () => {
    expect(new Set(ROOM_CODE_ALPHABET).size).toBe(32);
    expect(commandSchemas['room:join'].parse({ code: 'ABC234', name: '  Pat  ' }).name).toBe('Pat');
    for (const code of ['ABCO24', 'ABC024', 'abc234', 'ABC2345']) {
      expect(commandSchemas['room:join'].safeParse({ code, name: 'Pat' }).success).toBe(false);
    }
    for (const name of [' ', '!!!', 'ab\u0000cd', 'ab\u202ecd', 'x'.repeat(21)]) {
      expect(playerNameSchema.safeParse(name).success).toBe(false);
    }
  });

  it('enforces strict round mutations with client request and version metadata', () => {
    const meta = { requestId, expectedVersion: 5, roundId: 'round-1' };
    expect(commandSchemas['game:clue'].parse({ ...meta, text: null }).text).toBeNull();
    expect(commandSchemas['game:vote'].safeParse({ ...meta, targetId: null }).success).toBe(true);
    for (const payload of [
      { ...meta, text: '', selfId: 'victim' }, { ...meta, text: '  ' }, { ...meta, text: 'x'.repeat(101) },
      { ...meta, text: 'Ball', expectedVersion: -1 }, { ...meta, text: 'Ball', requestId: 'wrong' },
      { ...meta, text: 'Ball', roundId: undefined },
    ]) {
      expect(commandSchemas['game:clue'].safeParse(payload).success).toBe(false);
    }
    expect(commandSchemas['room:sync'].safeParse({}).success).toBe(true);
    expect(commandSchemas['room:sync'].safeParse(meta).success).toBe(false);
  });

  it('validates acknowledgement and room-closure data', () => {
    const resume = { ...lobby, ...hidden };
    expect(acknowledgementSchema('room:resume').safeParse({ ok: true, data: resume }).success).toBe(true);
    expect(acknowledgementSchema('game:start').safeParse({ ok: true, data: resume }).success).toBe(false);
    expect(acknowledgementSchema('game:start').safeParse({ ok: true, data: { version: 1 } }).success).toBe(true);
    expect(acknowledgementSchema('game:start').safeParse({ ok: false, error: { code: 'STALE_STATE', message: 'Refresh' } }).success).toBe(true);
    expect(acknowledgementSchema('game:start').safeParse({ ok: false, error: { code: 'UNKNOWN', message: 'Unknown' } }).success).toBe(false);
    expect(roomClosedSchema.safeParse({ reason: 'ROOM_EXPIRED' }).success).toBe(true);
  });

  it('requires results only in Results and rejects internal fields in snapshots', () => {
    expect(publicSnapshotSchema.safeParse(lobby).success).toBe(true);
    expect(publicSnapshotSchema.safeParse({ ...lobby, footballer: 'Secret' }).success).toBe(false);
    expect(publicSnapshotSchema.safeParse({ ...lobby, players: [{ ...lobby.players[0], tokenHash: 'private' }] }).success).toBe(false);
    const vote = { playerId: 'a', submitted: false, targetId: null };
    const result = { answer: 'Secret', impostorId: 'a', roster: [{ id: 'a', name: 'Ana' }],
      votes: [vote], winner: 'impostor', reason: 'NO_VOTES', points: [{ playerId: 'a', points: 2 }] };
    expect(publicSnapshotSchema.safeParse({ ...lobby, result }).success).toBe(false);
    expect(publicSnapshotSchema.safeParse({ ...lobby, phase: 'RESULTS', roundId: 'r' }).success).toBe(false);
    expect(publicSnapshotSchema.safeParse({ ...lobby, phase: 'RESULTS', roundId: 'r', roundPlayerIds: ['a', 'b', 'c'], result }).success).toBe(true);
  });

  it('allows an answer only for an innocent and keeps waiting player secrets empty', () => {
    const reveal = { ...lobby, ...hidden, phase: 'REVEAL', roundId: 'round-1', roundPlayerIds: ['a', 'b', 'c'], deadlineAt: 30_000 };
    expect(privateSnapshotSchema.safeParse({ ...reveal, selfId: 'waiting' }).success).toBe(true);
    expect(privateSnapshotSchema.safeParse({ ...reveal, role: 'impostor' }).success).toBe(true);
    expect(privateSnapshotSchema.safeParse({ ...reveal, role: 'impostor', footballer: 'Secret' }).success).toBe(false);
    expect(privateSnapshotSchema.safeParse({ ...reveal, role: 'innocent', footballer: 'Secret' }).success).toBe(true);
    expect(privateSnapshotSchema.safeParse({ ...reveal, role: 'innocent' }).success).toBe(false);
    expect(privateSnapshotSchema.safeParse({ ...reveal, ready: true }).success).toBe(false);
  });

  it('folds accents, case, punctuation and whitespace without fuzzy matching', () => {
    expect(normalizeName('  ANDRÉS-- INIESTA  ')).toBe('andres iniesta');
    expect(nameMatches(' Éto’o ', "Samuel Eto'o", ["Eto'o"])).toBe(true);
    expect(nameMatches('Samuél   Eto-o', "Samuel Eto'o", [])).toBe(false);
    expect(nameMatches('the player is Eto’o', "Samuel Eto'o", ["Eto'o"])).toBe(false);
    expect(nameMatches('...', '...', [])).toBe(false);
  });
});
