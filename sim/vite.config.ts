import { defineConfig } from 'vite';

// Bundles the simulator for Node. It is run from the repository root
// (`pnpm sim`), so the paths are relative to that.
export default defineConfig({
  build: {
    ssr: 'sim/cli.ts',
    // Under node_modules so that git, Prettier and oxlint already ignore it.
    outDir: 'node_modules/.sim',
    emptyOutDir: true,
    copyPublicDir: false,
    minify: false,
    target: 'esnext',
  },
});
