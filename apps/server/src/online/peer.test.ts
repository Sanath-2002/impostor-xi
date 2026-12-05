import { describe, expect, it } from 'vitest';
import { parseTrustedProxies, rateLimitPeer } from './peer.ts';
import { WindowLimiter } from './security.ts';

describe('rate-limit peer identity', () => {
  it('uses a canonical transport address when no verified proxies are configured', () => {
    expect(rateLimitPeer('::ffff:192.0.2.5', '203.0.113.4', undefined)).toBe('192.0.2.5');
    expect(rateLimitPeer('2001:DB8:0:0:0:0:0:1', undefined, undefined)).toBe('2001:db8::1');
    expect(rateLimitPeer(undefined, '203.0.113.4', undefined)).toBe('unknown');
  });

  it('uses only the nearest untrusted hop in a verified ingress chain', () => {
    const proxies = parseTrustedProxies('192.0.2.9, 10.25.0.0/24, 2001:db8:1::/48');
    expect(rateLimitPeer('192.0.2.9', '198.51.100.9, 203.0.113.4, 10.25.0.1, 2001:db8:1::a', proxies)).toBe('203.0.113.4');
    expect(rateLimitPeer('198.51.100.21', '203.0.113.4, 192.0.2.9', proxies)).toBe('198.51.100.21');
    expect(rateLimitPeer('192.0.2.9', '2001:DB8:2:0::1, 10.25.0.1', proxies)).toBe('2001:db8:2::1');
  });

  it('falls back to the peer when the verified suffix is invalid or the chain is all trusted', () => {
    const proxies = parseTrustedProxies('192.0.2.9,10.25.0.0/24');
    for (const chain of [
      '203.0.113.4, bad-value', '203.0.113.4,', '10.25.0.1, 192.0.2.9',
      Array.from({ length: 17 }, () => '203.0.113.4').join(','), 'x'.repeat(1025), ['203.0.113.4'],
    ]) {
      expect(rateLimitPeer('192.0.2.9', chain, proxies)).toBe('192.0.2.9');
    }
  });

  it('rejects universal ranges and malformed proxy configuration', () => {
    for (const range of ['*', '0.0.0.0/0', '::/0', '192.0.2.6/33', '2001:db8::/129', '192.0.2.6,,192.0.2.7', '192.0.2.6/2/3']) {
      expect(() => parseTrustedProxies(range)).toThrow(/TRUSTED_PROXY_CIDRS/u);
    }
    expect(parseTrustedProxies('')).toBeUndefined();
  });
});

describe('bounded request windows', () => {
  it('resets at the exact boundary and reclaims expired keys during the periodic sweep', () => {
    const limiter = new WindowLimiter(2, 2);
    expect(limiter.take('one', 0)).toBe(true);
    expect(limiter.take('one', 0)).toBe(true);
    expect(limiter.take('one', 59_999)).toBe(false);
    expect(limiter.take('two', 0)).toBe(true);
    expect(limiter.take('new', 59_999)).toBe(false);
    expect(limiter.take('one', 60_000)).toBe(true);
    limiter.prune(60_000);
    expect(limiter.take('new', 60_000)).toBe(true);
    expect(limiter.size).toBe(2);
    limiter.delete('new');
    expect(limiter.size).toBe(1);
    limiter.clear();
    expect(limiter.size).toBe(0);
  });
});
