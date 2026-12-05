import type { GameState } from '@impostor/shared';

export interface Player {
  readonly id: string;
  readonly name: string;
}

export interface LocalSession {
  readonly game: GameState;
  readonly players: readonly Player[];
}

export function requirePlayer(players: readonly Player[], id: string): Player {
  const match = players.find((player) => player.id === id);
  if (!match) throw new Error('Round participant missing from the local roster');
  return match;
}

export function drawIndex(size: number): number {
  const sample = new Uint32Array(1);
  const limit = Math.floor(2 ** 32 / size) * size;
  let value: number;
  do {
    crypto.getRandomValues(sample);
    value = sample[0]!;
  } while (value >= limit);
  return value % size;
}
