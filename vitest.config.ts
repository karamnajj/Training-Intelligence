import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Firestore rules tests need the emulator: run them with `npm run test:rules`
    exclude: process.env.RULES_TESTS ? [] : ['tests/rules/**'],
    testTimeout: 20_000
  }
});
