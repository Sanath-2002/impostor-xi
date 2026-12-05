export interface FootballerAnswer {
  readonly id: string;
  readonly name: string;
  readonly aliases: readonly string[];
}

export type RandomIndex = (size: number) => number;

export function randomItem<T>(items: readonly T[], draw: RandomIndex): T {
  if (items.length === 0) throw new RangeError('Cannot draw from an empty collection');
  const index = draw(items.length);
  if (!Number.isInteger(index) || index < 0 || index >= items.length) {
    throw new RangeError('Random index is out of bounds');
  }
  return items[index]!;
}

export function shuffle<T>(original: readonly T[], draw: RandomIndex): T[] {
  const items = [...original];
  for (let index = items.length - 1; index > 0; index--) {
    const picked = draw(index + 1);
    if (!Number.isInteger(picked) || picked < 0 || picked > index) {
      throw new RangeError('Random index is out of bounds');
    }
    [items[picked], items[index]] = [items[index]!, items[picked]!];
  }
  return items;
}

export function drawFootballer<T extends FootballerAnswer>(
  pool: readonly T[],
  used: ReadonlySet<string>,
  lastId: string | null,
  draw: RandomIndex,
): { footballer: T; used: ReadonlySet<string> } | null {
  if (pool.length === 0) return null;

  const nextUsed = new Set(used);
  let available = pool.filter((player) => !used.has(player.id));
  if (available.length === 0) {
    for (const player of pool) nextUsed.delete(player.id);
    available = pool.length > 1 ? pool.filter((player) => player.id !== lastId) : [...pool];
  }

  const footballer = randomItem(available, draw);
  nextUsed.add(footballer.id);
  return { footballer, used: nextUsed };
}
