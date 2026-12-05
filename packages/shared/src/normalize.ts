export function normalizeName(value: string): string {
  return value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/['’]/gu, '')
    .replace(/\p{P}/gu, ' ')
    .trim()
    .replace(/\s+/gu, ' ');
}

export function nameMatches(input: string, name: string, aliases: readonly string[]): boolean {
  const normalized = normalizeName(input);
  return normalized.length > 0 && [name, ...aliases].some((value) => normalizeName(value) === normalized);
}
