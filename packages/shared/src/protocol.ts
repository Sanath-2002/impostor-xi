import { z } from 'zod';
import { normalizeName } from './normalize.js';
import { MAX_PLAYERS, MIN_PLAYERS, settingsSchema } from './settings.js';

export const phases = ['LOBBY', 'REVEAL', 'CLUES', 'DISCUSSION', 'VOTING', 'FINAL_GUESS', 'RESULTS'] as const;
export type Phase = (typeof phases)[number];
export const outcomeReasons = ['NO_VOTES', 'TIE', 'INNOCENT_ACCUSED', 'GUESS_CORRECT', 'GUESS_WRONG', 'GUESS_TIMEOUT'] as const;
export type OutcomeReason = (typeof outcomeReasons)[number];
export const abortReasons = ['PLAYER_LEFT', 'ROUND_TIME_LIMIT'] as const;
export type AbortReason = (typeof abortReasons)[number];

export const errorCodes = [
  'INVALID_INPUT', 'ROOM_NOT_FOUND', 'ROOM_FULL', 'ROOM_ACTIVE', 'NAME_TAKEN',
  'UNAUTHORIZED', 'WRONG_PHASE', 'NOT_YOUR_TURN', 'ALREADY_SUBMITTED',
  'STALE_STATE', 'RATE_LIMITED', 'CAPACITY', 'SESSION_EXPIRED', 'POOL_EMPTY',
] as const;
export type ErrorCode = (typeof errorCodes)[number];

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const roomCodeSchema = z.string().regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{6}$`));
const idSchema = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/u);
const versionSchema = z.int().nonnegative();
const opaqueTokenSchema = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/u);

function cleanText(maxLength: number) {
  return z.string()
    .refine((text) => !/[\p{Cc}\p{Bidi_Control}]/u.test(text), 'Control characters are not allowed')
    .transform((text) => text.trim())
    .pipe(z.string().min(1).max(maxLength));
}

export const playerNameSchema = cleanText(20)
  .refine((name) => normalizeName(name).length > 0, 'Enter a name');
export const clueTextSchema = cleanText(100);
export const guessTextSchema = cleanText(100);
const mutation = { requestId: z.uuid(), expectedVersion: versionSchema };
const roundMutation = { ...mutation, roundId: idSchema };

export const commandSchemas = {
  'room:create': z.strictObject({ name: playerNameSchema, settings: settingsSchema }),
  'room:join': z.strictObject({ code: roomCodeSchema, name: playerNameSchema }),
  'room:resume': z.strictObject({ code: roomCodeSchema, token: opaqueTokenSchema }),
  'room:settings': z.strictObject({ ...mutation, settings: settingsSchema }),
  'game:start': z.strictObject(mutation),
  'game:ready': z.strictObject(roundMutation),
  'game:clue': z.strictObject({ ...roundMutation, text: clueTextSchema.nullable() }),
  'game:vote': z.strictObject({ ...roundMutation, targetId: idSchema.nullable() }),
  'game:guess': z.strictObject({ ...roundMutation, text: guessTextSchema }),
  'game:rematch': z.strictObject(roundMutation),
  'room:leave': z.strictObject(mutation),
  'room:sync': z.strictObject({}),
};
export type CommandName = keyof typeof commandSchemas;
export type CommandPayload<Name extends CommandName> = z.output<(typeof commandSchemas)[Name]>;

const identity = { id: idSchema, name: playerNameSchema };
const rosterMemberSchema = z.strictObject(identity);
const clueSchema = z.strictObject({ playerId: idSchema, text: clueTextSchema.nullable() });
const voteSchema = z.strictObject({
  playerId: idSchema,
  targetId: idSchema.nullable(),
  submitted: z.boolean(),
}).refine((vote) => vote.submitted || vote.targetId === null);

const resultSchema = z.strictObject({
  answer: z.string().min(1).max(100),
  impostorId: idSchema,
  roster: z.array(rosterMemberSchema).max(MAX_PLAYERS),
  votes: z.array(voteSchema).max(MAX_PLAYERS),
  winner: z.enum(['impostor', 'innocents']),
  reason: z.enum(outcomeReasons),
  points: z.array(z.strictObject({ playerId: idSchema, points: z.literal([0, 1, 2]) })).max(MAX_PLAYERS),
});

const snapshotFields = {
  code: roomCodeSchema,
  hostId: idSchema.nullable(),
  phase: z.enum(phases),
  version: versionSchema,
  settings: settingsSchema,
  players: z.array(z.strictObject({ ...identity, connected: z.boolean(), score: z.int().nonnegative() })).max(MAX_PLAYERS),
  roundId: idSchema.nullable(),
  roundPlayerIds: z.array(idSchema).max(MAX_PLAYERS),
  deadlineAt: z.int().nonnegative().nullable(),
  serverNow: z.int().nonnegative(),
  turnPlayerId: idSchema.nullable(),
  clues: z.array(clueSchema).max(MAX_PLAYERS),
  readyCount: z.int().min(0).max(MAX_PLAYERS),
  voteCount: z.int().min(0).max(MAX_PLAYERS),
  abortReason: z.enum(abortReasons).nullable(),
};

function validPhaseFields(snapshot: Pick<PublicSnapshotFields, 'phase' | 'roundId' | 'roundPlayerIds' | 'deadlineAt' | 'turnPlayerId' | 'abortReason'>) {
  const { phase, roundId, roundPlayerIds, deadlineAt, turnPlayerId, abortReason } = snapshot;
  return (phase === 'LOBBY') === (roundId === null)
    && (phase === 'LOBBY' ? roundPlayerIds.length === 0 : roundPlayerIds.length >= MIN_PLAYERS)
    && new Set(roundPlayerIds).size === roundPlayerIds.length
    && (phase === 'LOBBY' || phase === 'RESULTS') === (deadlineAt === null)
    && (phase === 'CLUES') === (turnPlayerId !== null)
    && (turnPlayerId === null || roundPlayerIds.includes(turnPlayerId))
    && (phase === 'LOBBY' || abortReason === null);
}

type PublicSnapshotFields = { [Field in keyof typeof snapshotFields]: z.output<(typeof snapshotFields)[Field]> };

const publicFields = { ...snapshotFields, result: resultSchema.optional() };
export const publicSnapshotSchema = z.strictObject(publicFields)
  .refine(validPhaseFields, 'Snapshot fields must agree with the phase')
  .refine((snapshot) => (snapshot.phase === 'RESULTS') === (snapshot.result !== undefined));
export type PublicSnapshot = z.infer<typeof publicSnapshotSchema>;

export const privateSnapshotSchema = z.strictObject({
  ...publicFields,
  selfId: idSchema,
  role: z.enum(['impostor', 'innocent']).nullable(),
  footballer: z.string().min(1).max(100).optional(),
  ready: z.boolean(),
  vote: z.strictObject({ submitted: z.boolean(), targetId: idSchema.nullable() }),
}).refine((snapshot) => {
  const hasAnswer = snapshot.footballer !== undefined;
  return validPhaseFields(snapshot)
    && (snapshot.phase === 'RESULTS') === (snapshot.result !== undefined)
    && (snapshot.role !== null) === snapshot.roundPlayerIds.includes(snapshot.selfId)
    && (!hasAnswer || (snapshot.role === 'innocent' && snapshot.phase !== 'LOBBY'))
    && (snapshot.role !== 'innocent' || snapshot.phase === 'RESULTS' || hasAnswer)
    && (snapshot.phase !== 'LOBBY' || snapshot.role === null)
    && (snapshot.role !== null || (!snapshot.ready && !snapshot.vote.submitted))
    && (snapshot.vote.submitted || snapshot.vote.targetId === null);
}, 'Private snapshot fields must agree with the phase and role');
export type PrivateSnapshot = z.infer<typeof privateSnapshotSchema>;

const versionData = z.strictObject({ version: versionSchema });
const sessionData = z.strictObject({
  code: roomCodeSchema, selfId: idSchema, token: opaqueTokenSchema, snapshot: privateSnapshotSchema,
});

export const commandDataSchemas = {
  'room:create': sessionData,
  'room:join': sessionData,
  'room:resume': privateSnapshotSchema,
  'room:settings': versionData,
  'game:start': versionData,
  'game:ready': versionData,
  'game:clue': versionData,
  'game:vote': versionData,
  'game:guess': versionData,
  'game:rematch': versionData,
  'room:leave': versionData,
  'room:sync': versionData,
} satisfies Record<CommandName, z.ZodType>;

const failureSchema = z.strictObject({
  ok: z.literal(false),
  error: z.strictObject({ code: z.enum(errorCodes), message: z.string().min(1) }),
});

export function acknowledgementSchema<Name extends CommandName>(event: Name) {
  return z.discriminatedUnion('ok', [
    z.strictObject({ ok: z.literal(true), data: commandDataSchemas[event] }),
    failureSchema,
  ]);
}

export const roomClosedSchema = z.strictObject({ reason: z.literal('ROOM_EXPIRED') });
