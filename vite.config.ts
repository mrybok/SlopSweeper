import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';
import { markdown } from './build/markdown.ts';
import { REPOSITORY } from './src/app/route.ts';
import { FIGURE_NAMES } from './src/ui/figures/names.ts';

export default defineConfig({
  // Relative asset paths, so the build works from any GitHub Pages sub-path.
  base: './',
  plugins: [
    svelte(),
    // The page on how the solver guesses is `docs/heuristics.md`, shown by
    // the app as well; its links to other files lead to the repository.
    // The pictures of boards in it are left to the app, which draws them
    // from the game's own tiles.
    markdown({ files: `${REPOSITORY}/blob/main/`, figures: FIGURE_NAMES }),
  ],
  test: {
    include: ['src/**/*.test.ts', 'sim/**/*.test.ts', 'build/**/*.test.ts'],
    passWithNoTests: true,
    // The tests that play whole games or check against the brute-force oracle
    // take seconds, and several times longer on a busy CI runner. The default
    // of 5 s made them fail there now and then.
    testTimeout: 30_000,
    // `pnpm coverage`. Only what the unit tests are for: the components are
    // tested in a browser (`e2e/`), so here they would count as untested,
    // and so would the few files of `src/ui/` that only they use. It is what
    // `pnpm mutate` takes in (`stryker.config.json`), and `sim/cli.ts`.
    coverage: {
      provider: 'v8',
      include: [
        'src/core/**/*.ts',
        'src/app/**/*.ts',
        'src/ui/**/*.ts',
        'sim/**/*.ts',
        'build/**/*.ts',
      ],
      exclude: [
        '**/*.test.ts',
        '**/testing/**',
        '**/*.d.ts',
        'sim/vite.config.ts',
        'src/ui/actions.ts',
        'src/ui/icons.ts',
        'src/ui/figures/mount.ts',
        'src/ui/figures/pointed.svelte.ts',
      ],
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage',
    },
  },
});
