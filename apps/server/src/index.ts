import { parseAllowedOrigins } from './online/config.ts';
import { parseTrustedProxies } from './online/peer.ts';
import { createOnlineServer } from './online/server.ts';

const configuredPort = process.env.PORT ?? '3001';
const port = Number(configuredPort);
if (!/^\d+$/.test(configuredPort) || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

const production = process.env.NODE_ENV === 'production';
const host = production ? '0.0.0.0' : '127.0.0.1';
const online = createOnlineServer({
  allowedOrigins: parseAllowedOrigins(process.env.ALLOWED_ORIGINS, production),
  trustedProxies: parseTrustedProxies(process.env.TRUSTED_PROXY_CIDRS),
});
online.server.once('error', () => {
  console.error('Unable to start Impostor XI HTTP server');
  process.exitCode = 1;
});
online.server.listen(port, host, () => {
  console.info(`Impostor XI HTTP server listening on ${host}:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { void online.close(); });
}
