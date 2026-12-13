import { defineConfig } from 'vitest/config';

export default defineConfig({
  optimizeDeps: {
    include: ['matter-js'],
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
