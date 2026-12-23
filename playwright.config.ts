import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  // The deploy job runs all of these. One that fails by chance gets a second try there, and is then
  // listed as flaky, so chance does not stop a release.
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/summer-plan/',
    ...devices['Desktop Chrome'],
    viewport: { width: 360, height: 780 },
  },
  webServer: {
    command: 'npx vite build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/summer-plan/',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
