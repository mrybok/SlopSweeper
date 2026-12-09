import { mergeConfig } from 'vitest/config';
import base from './vite.config.ts';

// The unit tests as Stryker runs them (`pnpm mutate`). With every line of
// `src/core/` counting which test ran it, the tests that play whole games
// take several times as long as they do on their own.
export default mergeConfig(base, { test: { testTimeout: 300_000 } });
