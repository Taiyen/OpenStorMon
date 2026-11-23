import path from 'node:path';
import { defineConfig } from 'vitest/config';
import configBase from './config.base.ts';

/**
 * Unit tests only — no app/DOM graph is loaded, so the react/babel plugins of config.base
 * are left out and just its aliases are reused.
 */
export default defineConfig({
  resolve: {
    alias: [
      ...(configBase.resolve.alias as { find: string | RegExp; replacement: string }[]),
      { find: /^src\//, replacement: path.resolve(import.meta.dirname, 'src') + '/' },
    ],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./src/test/setup.ts'],
  },
});
