import { defineConfig, configDefaults } from 'vitest/config';

// Keep vitest's own defaults, and skip other checkouts' copies of the tests:
// agent worktrees under .claude/ and the built site under dist/.
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, '**/.claude/**', '**/dist/**'],
    // Vitest's 5 s default is passed by load alone when the files run side by side. A test that needs more says so.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
