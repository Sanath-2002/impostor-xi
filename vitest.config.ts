import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@impostor/shared': fileURLToPath(new URL('./packages/shared/src/index.ts', import.meta.url)),
      '@impostor/dataset': fileURLToPath(new URL('./packages/dataset/src/index.ts', import.meta.url)),
    },
  },
  test: { include: ['apps/**/*.test.ts', 'packages/**/*.test.ts'] },
});
