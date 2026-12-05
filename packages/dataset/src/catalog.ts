import { categories, difficulties, MIN_POOL_SIZE, normalizeName } from '@impostor/shared';
import type { Settings } from '@impostor/shared';
import { z } from 'zod';

const [, ...explicitCategories] = categories;
const nonempty = z.string().trim().min(1).max(100).refine((value) =>
  !/[\p{Cc}\uFFFD]/u.test(value), 'Invalid text character');
const footballerSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u).max(64),
  name: nonempty,
  aliases: z.array(nonempty),
  nationality: nonempty,
  position: z.enum(['GK', 'DF', 'MF', 'FW']),
  clubs: z.array(nonempty).min(1),
  categories: z.array(z.enum(explicitCategories)),
  difficulty: z.enum(difficulties),
  sources: z.array(z.url({ protocol: /^https$/u })).min(1),
  reviewedOn: z.iso.date(),
});

type FootballerFields = z.infer<typeof footballerSchema>;
export type Footballer = { readonly [Field in keyof FootballerFields]: Readonly<FootballerFields[Field]> };

const datasetSchema = z.array(footballerSchema).superRefine((players, context) => {
  const ids = new Set<string>();
  const canonical = new Set<string>();
  const namesByDifficulty = new Map(difficulties.map((difficulty) => [difficulty, new Set<string>()]));

  for (const [index, player] of players.entries()) {
    function issue(field: string, message: string) {
      context.addIssue({ code: 'custom', path: [index, field], message });
    }

    if (ids.has(player.id)) issue('id', 'Duplicate footballer ID');
    ids.add(player.id);

    const name = normalizeName(player.name);
    if (canonical.has(name)) issue('name', 'Duplicate normalized canonical name');
    canonical.add(name);

    const poolNames = namesByDifficulty.get(player.difficulty)!;
    for (const [offset, value] of [player.name, ...player.aliases].entries()) {
      const normalized = normalizeName(value);
      if (!normalized || poolNames.has(normalized)) {
        issue(offset === 0 ? 'name' : 'aliases', `Invalid or ambiguous normalized name: ${value}`);
      }
      poolNames.add(normalized);
    }

    if (new Set(player.categories).size !== player.categories.length) {
      issue('categories', 'Duplicate category membership');
    }
  }
});

export function validateDataset(input: unknown, minimumEntries = 1): readonly Footballer[] {
  return datasetSchema.min(minimumEntries).parse(input);
}

export function eligibleFootballers(
  players: readonly Footballer[],
  { category, difficulty }: Pick<Settings, 'category' | 'difficulty'>,
): readonly Footballer[] {
  return players.filter((player) =>
    player.difficulty === difficulty && (category === 'all' || player.categories.includes(category)),
  );
}

export function poolAvailability(players: readonly Footballer[]) {
  return categories.flatMap((category) => difficulties.map((difficulty) => {
    const count = eligibleFootballers(players, { category, difficulty }).length;
    return { category, difficulty, count, selectable: count >= MIN_POOL_SIZE };
  }));
}
