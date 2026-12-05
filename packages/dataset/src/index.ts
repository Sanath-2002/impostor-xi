import rawRelease from './release.json' with { type: 'json' };
import { validateDataset } from './catalog.js';

export * from './catalog.js';
export const releaseDataset = validateDataset(rawRelease, 500);
