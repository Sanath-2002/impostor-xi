import express from 'express';

export function createApp(allowedOrigins: ReadonlySet<string> = new Set()) {
  const app = express();
  app.disable('x-powered-by');

  app.use((request, response, next) => {
    const { origin } = request.headers;
    response.vary('Origin');
    if (origin !== undefined && allowedOrigins.has(origin)) response.set('Access-Control-Allow-Origin', origin);
    next();
  });

  app.get('/healthz', (_request, response) => {
    response.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });

  app.get('/', (_request, response) => {
    response.type('text/plain').send('Impostor XI');
  });

  app.use((_request, response) => {
    response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  return app;
}
