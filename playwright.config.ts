import { defineConfig, devices } from '@playwright/test';

const externalBaseURL = process.env.PLAYWRIGHT_BASE_URL;
const localBaseURL = 'http://localhost:5173';

export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  timeout: 30_000,
  expect: { timeout: 7000 },
  reporter: 'list',
  webServer: externalBaseURL
    ? undefined
    : {
        command: 'npm run dev -- --host localhost --port 5173 --strictPort',
        url: localBaseURL,
        reuseExistingServer: !process.env.CI,
      },
  use: {
    baseURL: externalBaseURL || localBaseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'chromium' } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
