import { createHash, randomBytes, randomInt } from 'node:crypto';
import { ROOM_CODE_ALPHABET } from '@impostor/shared';

const WINDOW_MS = 60_000;
const MAX_PEERS = 2048;

export function roomCode() {
  return Array.from({ length: 6 }, () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]).join('');
}

export function token() {
  return randomBytes(32).toString('base64url');
}

export function digest(value: string) {
  return createHash('sha256').update(value).digest();
}

export class WindowLimiter {
  private readonly windows = new Map<string, { count: number; expiresAt: number }>();
  private readonly limit: number;
  private readonly capacity: number;

  constructor(limit: number, capacity = MAX_PEERS) {
    this.limit = limit;
    this.capacity = capacity;
  }

  take(key: string, now: number): boolean {
    let window = this.windows.get(key);
    if (!window || now >= window.expiresAt) {
      if (!window && this.windows.size >= this.capacity) return false;
      window = { count: 0, expiresAt: now + WINDOW_MS };
      this.windows.set(key, window);
    }
    if (window.count >= this.limit) return false;
    window.count++;
    return true;
  }

  get size() {
    return this.windows.size;
  }

  delete(key: string) {
    this.windows.delete(key);
  }

  prune(now: number) {
    for (const [key, window] of this.windows) {
      if (now >= window.expiresAt) this.windows.delete(key);
    }
  }

  clear() {
    this.windows.clear();
  }
}
