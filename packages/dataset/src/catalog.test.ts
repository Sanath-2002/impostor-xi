import { describe, expect, it } from 'vitest';
import { defaultSettings } from '@impostor/shared';
import rawFixtures from './fixtures.json' with { type: 'json' };
import { eligibleFootballers, poolAvailability, releaseDataset, validateDataset } from './index.js';

const fixtureDataset = validateDataset(rawFixtures, 30);

const [first, second] = fixtureDataset;
if (!first || !second) throw new Error('Expected reviewed fixtures');

describe('reviewed dataset and pool availability', () => {
  it('validates the 500 release players and enables all 27 release pools', () => {
    expect(releaseDataset).toHaveLength(500);
    const pools = poolAvailability(releaseDataset);
    expect(pools).toHaveLength(27);
    expect(pools.every(({ selectable }) => selectable)).toBe(true);
    expect(releaseDataset.find(({ id }) => id === 'cristiano-ronaldo')).toMatchObject({
      name: 'Cristiano Ronaldo', categories: ['world-cup', 'premier-league'],
    });
  });

  it('validates 30 unique sourced fixtures and exposes the default pool', () => {
    expect(fixtureDataset).toHaveLength(30);
    expect(new Set(fixtureDataset.map(({ id }) => id)).size).toBe(30);
    expect(eligibleFootballers(fixtureDataset, defaultSettings)).toHaveLength(10);
    expect(eligibleFootballers(fixtureDataset, { category: 'barcelona', difficulty: 'hard' })).toHaveLength(10);
    expect(() => validateDataset(fixtureDataset, 500)).toThrow();
  });

  it('enables each ten-player fixture pool and disables smaller or empty pools', () => {
    const pools = poolAvailability(fixtureDataset);
    expect(pools).toHaveLength(27);
    expect(pools.filter((pool) => pool.selectable)).toHaveLength(9);
    expect(pools.find((pool) => pool.category === 'world-cup')).toMatchObject({ count: 0, selectable: false });
    expect(poolAvailability(fixtureDataset.slice(1)).find((pool) => pool.category === 'all' && pool.difficulty === 'easy'))
      .toMatchObject({ count: 9, selectable: false });
  });

  it('rejects duplicate identities or aliases that collide in a selectable pool', () => {
    expect(() => validateDataset([first, { ...second, id: first.id }])).toThrow(/Duplicate footballer ID/u);
    expect(() => validateDataset([first, { ...second, difficulty: 'hard', name: first.name.toUpperCase() }]))
      .toThrow(/Duplicate normalized canonical name/u);
    expect(() => validateDataset([first, { ...second, aliases: ['  LEWÁNDOWSKI!  '] }]))
      .toThrow(/ambiguous normalized name/u);
    expect(() => validateDataset([first, { ...second, aliases: ['LEWÁNDOWSKI'], difficulty: 'hard' }]))
      .not.toThrow();
  });

  it.each([
    { reviewedOn: '2025-02-29' }, { reviewedOn: '04/12/2026' }, { categories: ['all'] }, { categories: ['other'] },
    { categories: ['legends', 'legends'] }, { position: 'unknown' }, { sources: [] }, { sources: ['http://example.com'] },
    { nationality: '' }, { clubs: ['SL Ben\u0000ca'] }, { aliases: ['---'] }, { clubs: [] }, { id: 'Invalid ID' },
  ])('rejects malformed metadata for %j', (patch) => {
    expect(() => validateDataset([{ ...first, ...patch }])).toThrow();
  });
});
