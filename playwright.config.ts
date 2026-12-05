import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';
const backendPort = process.env.PLAYWRIGHT_SERVER_PORT ?? '3001';
const browser = process.env.PLAYWRIGHT_BROWSER === 'webkit' ? 'webkit' : 'chromium';
const browserChannel = process.env.PLAYWRIGHT_BROWSER_CHANNEL;

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL,
    browserName: browser,
    ...(browser === 'chromium' && browserChannel ? { channel: browserChannel } : {}),
  },
  webServer: [
    { command: 'npm run preview -w @impostor/web', url: baseURL },
    {
      command: 'node apps/server/dist/index.js',
      url: 'http://127.0.0.1:' + backendPort + '/healthz',
      env: { NODE_ENV: 'development', PORT: backendPort, ALLOWED_ORIGINS: baseURL },
    },
  ],
});
