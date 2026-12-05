import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

function connectSources(raw: string | undefined, hosted: boolean) {
  if (!raw && !hosted) return [
    'http://127.0.0.1:3001', 'ws://127.0.0.1:3001',
    'http://localhost:3001', 'ws://localhost:3001',
  ];

  const backend = raw ? URL.parse(raw) : null;
  const localHttp = backend?.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(backend.hostname);
  if (!backend || backend.origin + '/' !== backend.href || (backend.protocol !== 'https:' && (hosted || !localHttp))) {
    throw new Error('VITE_SERVER_URL must be an HTTPS origin without credentials, a path, query or fragment. Local builds also accept HTTP on loopback.');
  }

  const websocket = new URL(backend.origin);
  websocket.protocol = backend.protocol === 'https:' ? 'wss:' : 'ws:';
  return [backend.origin, websocket.origin];
}

export default defineConfig(({ command, mode }) => {
  const plugins = [react(), tailwindcss()];
  if (command !== 'build') return { plugins };

  const { VITE_SERVER_URL } = loadEnv(mode, process.cwd(), 'VITE_');
  const sources = connectSources(VITE_SERVER_URL, mode === 'hosted');
  const policy = [
    "default-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self'",
    "connect-src 'self' " + sources.join(' '),
  ].join('; ');

  return {
    plugins: [...plugins, {
      name: 'impostor-content-security-policy',
      transformIndexHtml: () => [{
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
        injectTo: 'head-prepend' as const,
      }],
    }],
  };
});
