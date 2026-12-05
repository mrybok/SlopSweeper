import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths, so the build works from any GitHub Pages sub-path.
  base: './',
  plugins: [svelte()],
  test: {
    include: ['src/**/*.test.ts', 'sim/**/*.test.ts'],
    passWithNoTests: true,
  },
});
