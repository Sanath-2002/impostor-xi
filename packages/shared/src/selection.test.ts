import { describe, expect, it } from 'vitest';
import { drawFootballer, randomItem, shuffle } from './selection.js';

const pool = ['a', 'b', 'c'].map((id) => ({ id, name: id, aliases: [] }));

describe('footballer selection', () => {
  it('uses every eligible player once before recycling and does not mutate the caller history', () => {
    const prior = new Set(['outside']);
    const first = drawFootballer(pool, prior, null, () => 0)!;
    const second = drawFootballer(pool, first.used, first.footballer.id, () => 0)!;
    const third = drawFootballer(pool, second.used, second.footballer.id, () => 0)!;
    const reset = drawFootballer(pool, third.used, third.footballer.id, () => 0)!;
    expect([first, second, third, reset].map(({ footballer }) => footballer.id)).toEqual(['a', 'b', 'c', 'a']);
    expect(prior).toEqual(new Set(['outside']));
    expect(reset.used).toEqual(new Set(['outside', 'a']));
  });

  it('keeps unrelated history and excludes the previous footballer when a narrow pool rolls over', () => {
    const selected = drawFootballer(pool.slice(0, 2), new Set(['a', 'b', 'c']), 'a', () => 0)!;
    expect(selected.footballer.id).toBe('b');
    expect(selected.used).toEqual(new Set(['c', 'b']));
  });

  it('handles empty and single-player inputs deterministically', () => {
    expect(drawFootballer([], new Set(), null, () => 0)).toBeNull();
    expect(drawFootballer(pool.slice(0, 1), new Set(['a']), 'a', () => 0)?.footballer.id).toBe('a');
  });

  it('uses bounded indexes and never shuffles the input in place', () => {
    const items = Object.freeze(['a', 'b', 'c']);
    expect(shuffle(items, () => 0)).toEqual(['b', 'c', 'a']);
    expect(items).toEqual(['a', 'b', 'c']);
    expect(() => randomItem(items, () => 3)).toThrow(RangeError);
    expect(() => shuffle(items, () => -1)).toThrow(RangeError);
  });
});
