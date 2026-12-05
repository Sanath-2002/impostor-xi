const localOrigins = 'http://127.0.0.1:5173,http://localhost:5173';

export function parseAllowedOrigins(value: string | undefined, production: boolean): ReadonlySet<string> {
  const raw = value ?? (production ? '' : localOrigins);
  const origins = new Set(raw.split(',').map((entry) => entry.trim()));

  for (const origin of origins) {
    const url = URL.parse(origin);
    if (!url || url.origin !== origin || (url.protocol !== 'https:' && (production || url.protocol !== 'http:'))) {
      throw new Error('ALLOWED_ORIGINS must contain comma-separated origins without paths. Production requires HTTPS.');
    }
  }
  return origins;
}
