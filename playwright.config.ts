import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  use: {
    launchOptions: { executablePath: process.env.PW_EXECUTABLE_PATH },
    baseURL,
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',
    url: baseURL,
    env: { VITE_PORTAL_SUPABASE_URL: baseURL, VITE_PORTAL_SUPABASE_PUBLISHABLE_KEY: 'local-test-key' },
    reuseExistingServer: false,
  },
});
