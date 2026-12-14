import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  optimizeDeps: {
    include: ['matter-js'],
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
