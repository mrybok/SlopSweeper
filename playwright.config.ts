import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const CI = Boolean(process.env.CI);

// The tests drive a browser that is already installed, so nothing has to be
// downloaded: Edge on Windows, Chrome elsewhere (GitHub's runners ship it).
// E2E_BROWSER overrides the choice; `chromium` means Playwright's own build,
// after `pnpm exec playwright install chromium`.
const requested =
  process.env.E2E_BROWSER ??
  (process.platform === 'win32' ? 'msedge' : 'chrome');
const channel = requested === 'chromium' ? undefined : requested;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: /touch\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], channel },
    },
    {
      name: 'phone',
      testMatch: /touch\.spec\.ts$/,
      use: { ...devices['Pixel 7'], channel },
    },
  ],
  // The production build, served the way `pnpm preview` serves it: what is
  // tested is what gets deployed, worker and asset paths included.
  webServer: {
    command: `pnpm build && pnpm preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
});
