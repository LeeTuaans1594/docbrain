import { defineConfig, devices } from "@playwright/test";

/**
 * Smoke E2E against REAL services (Supabase + Gemini) using web/.env.local.
 * Not part of CI (consumes free-tier quota). Run: npx playwright test -c playwright.real.config.ts
 */
const PORT = Number(process.env.E2E_REAL_PORT ?? 3000);

export default defineConfig({
  testDir: "./tests/e2e-real",
  timeout: 180_000,
  expect: { timeout: 60_000 },
  workers: 1,
  reporter: [["list"]],
  globalSetup: "./tests/e2e-real/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer:
    process.env.E2E_ATTACH === "1"
      ? undefined
      : {
          command: `npm run dev -- --port ${PORT}`,
          url: `http://localhost:${PORT}/api/health`,
          reuseExistingServer: true,
          timeout: 120_000,
          env: { DOCBRAIN_MOCK: "0" },
        },
});

