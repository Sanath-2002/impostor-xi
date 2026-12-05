import { BlockList, isIP } from 'node:net';

const MAX_FORWARDED_LENGTH = 1024;
const MAX_HOPS = 16;

function normalizeIp(value: string | undefined): string | null {
  if (!value || value.includes('%')) return null;
  const family = isIP(value);
  if (family === 4) return value;
  if (family !== 6) return null;

  const address = new URL(`http://[${value}]`).hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/u.exec(address);
  if (!mapped) return address;
  const high = Number.parseInt(mapped[1]!, 16);
  const low = Number.parseInt(mapped[2]!, 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
}

function subnetError() {
  return new Error('TRUSTED_PROXY_CIDRS must list exact proxy addresses or verified CIDR ranges. A universal range is invalid.');
}

export function parseTrustedProxies(value: string | undefined): BlockList | undefined {
  if (!value?.trim()) return undefined;
  const addresses = new BlockList();

  for (const part of value.split(',')) {
    const [literal, prefix, extra] = part.trim().split('/');
    const address = normalizeIp(literal);
    if (!address || extra !== undefined) throw subnetError();
    const ipv6 = isIP(address) === 6;
    const family = ipv6 ? 'ipv6' : 'ipv4';
    if (prefix === undefined) {
      addresses.addAddress(address, family);
    } else {
      const bits = Number(prefix);
      if (!/^\d{1,3}$/u.test(prefix) || bits < 1 || bits > (ipv6 ? 128 : 32)) throw subnetError();
      addresses.addSubnet(address, bits, family);
    }
  }
  return addresses;
}

export function rateLimitPeer(
  remoteAddress: string | undefined,
  forwardedFor: string | string[] | undefined,
  trustedProxies: BlockList | undefined,
): string {
  const peer = normalizeIp(remoteAddress);
  if (!peer) return 'unknown';
  if (!trustedProxies || typeof forwardedFor !== 'string' || !forwardedFor || forwardedFor.length > MAX_FORWARDED_LENGTH) return peer;
  const trusted = (address: string) => trustedProxies.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');
  if (!trusted(peer)) return peer;

  const hops = forwardedFor.split(',');
  if (hops.length > MAX_HOPS) return peer;

  // Walk from the verified transport peer toward the caller, stopping at the first untrusted hop.
  for (let index = hops.length - 1; index >= 0; index--) {
    const address = normalizeIp(hops[index]?.trim());
    if (!address) return peer;
    if (!trusted(address)) return address;
  }
  return peer;
}
