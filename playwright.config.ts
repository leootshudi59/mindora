import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests run against the Vite dev server (started automatically).
 * In constrained sandboxes set PW_CHROMIUM to an existing Chromium binary
 * (e.g. /opt/pw-browsers/chromium); on a normal machine run `npx playwright install chromium` once.
 */
const executablePath = process.env.PW_CHROMIUM || undefined

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 7_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    launchOptions: { executablePath, args: ['--no-sandbox'] },
  },
  webServer: {
    command: 'npx vite --port 5173 --host 127.0.0.1 --strictPort',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
