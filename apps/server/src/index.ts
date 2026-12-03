import { createApp } from './app.ts';

const configuredPort = process.env.PORT ?? '3001';
const port = Number(configuredPort);
if (!/^\d+$/.test(configuredPort) || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

const host = process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1';
createApp().listen(port, host, (error) => {
  if (error) {
    console.error('Unable to start Impostor XI HTTP server', error.message);
    process.exitCode = 1;
    return;
  }

  console.info(`Impostor XI HTTP server listening on ${host}:${port}`);
});
