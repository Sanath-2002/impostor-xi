import { z } from 'zod';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;
export const MIN_POOL_SIZE = 10;
export const REVEAL_SECONDS = 30;
export const ROUND_LIMIT_MS = 15 * 60 * 1000;

export const categories = [
  'all', 'legends', 'barcelona', 'premier-league', 'la-liga', 'serie-a',
  'bundesliga', 'ligue-1', 'world-cup',
] as const;
export const difficulties = ['easy', 'medium', 'hard'] as const;

export const settingsSchema = z.strictObject({
  category: z.enum(categories),
  difficulty: z.enum(difficulties),
  clueSeconds: z.literal([15, 20, 30]),
  discussionSeconds: z.literal([30, 60, 90]),
  voteSeconds: z.literal([20, 30, 45]),
  guessSeconds: z.literal([20, 30, 45]),
});

export type Settings = Readonly<z.infer<typeof settingsSchema>>;

export const defaultSettings: Settings = Object.freeze({
  category: 'all',
  difficulty: 'easy',
  clueSeconds: 20,
  discussionSeconds: 60,
  voteSeconds: 30,
  guessSeconds: 30,
});
