import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';
const browserChannel = process.env.PLAYWRIGHT_BROWSER_CHANNEL;

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL,
    browserName: 'chromium',
    ...(browserChannel ? { channel: browserChannel } : {}),
  },
  webServer: {
    command: 'npm run preview -w @impostor/web',
    url: baseURL,
  },
});
