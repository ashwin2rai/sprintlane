import { defineConfig, devices } from '@playwright/test'

/**
 * Runs against the production build, served under the /sprintlane/ subpath.
 */
const phone = { ...devices['Pixel 7'], viewport: { width: 390, height: 780 } }

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4173/sprintlane/', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium-phone', use: phone, testIgnore: /webkit/ },
    {
      name: 'webkit-phone',
      use: { ...devices['iPhone 14'] },
      testMatch: /webkit|storage/,
    },
  ],
  webServer: [
    {
      command: 'npx vite preview --port 4173 --strictPort',
      url: 'http://localhost:4173/sprintlane/',
      reuseExistingServer: !process.env.CI,
    },
  ],
})
