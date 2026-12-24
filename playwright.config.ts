import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
export const E2E_BASE_URL = `http://localhost:${PORT}`;
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://hd:hd@localhost:5432/hiring_dashboard_e2e";
export const E2E_EMAIL_FILE = ".data/e2e-emails.jsonl";
export const E2E_ADMIN_EMAIL = "admin@example.org";
// Story 9.5: the secret the e2e server checks delivery events with (a `whsec_` base64 secret, test only).
export const E2E_EMAIL_WEBHOOK_SECRET = "whsec_ZTJlLW9ubHktZW1haWwtd2ViaG9vay1zZWNyZXQtMDEyMzQ1Njc4OQ==";
export const E2E_FILE_STORE_DIR = ".data/e2e-files";
// The server's own output, kept so a test can check what it logs (launch-check item 9).
export const E2E_SERVER_LOG = ".data/e2e-server.log";
// Story 14.1: the fake Google keeps its state here, so the server and the test share it.
export const E2E_GOOGLE_FAKE_FILE = ".data/e2e-google-fake.json";
// Test-only Google settings (dummy values; the fake never calls Google). The key is 32 bytes, base64.
export const E2E_GOOGLE_TOKEN_KEY = "ZTJlLW9ubHktZ29vZ2xlLXRva2VuLWtleS0wMTIzNDU=";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: E2E_BASE_URL, trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // Opt-in Safari engine check (E2E_WEBKIT=1; needs `npx playwright install webkit`):
    // drag, keyboard reorder and hover from the usability pass.
    ...(process.env.E2E_WEBKIT
      ? [{ name: "webkit", use: { ...devices["Desktop Safari"] }, testMatch: /usability\.spec\.ts$/ }]
      : []),
  ],
  webServer: {
    command: `mkdir -p .data && npm run build && npm run start -- -p ${PORT} 2>&1 | tee ${E2E_SERVER_LOG}`,
    url: `${E2E_BASE_URL}/sign-in`,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      BETTER_AUTH_URL: E2E_BASE_URL,
      BETTER_AUTH_SECRET: "e2e-only-secret-0123456789abcdefghijklmnopqrstuvwxyz",
      EMAIL_TRANSPORT: "capture",
      // The specs sign the same few people in far more often than the sign-in limit allows.
      SIGN_IN_LIMIT: "off",
      EMAIL_CAPTURE_FILE: E2E_EMAIL_FILE,
      EMAIL_FROM: "Hiring dashboard <test@example.org>",
      FIRST_ADMIN_EMAIL: E2E_ADMIN_EMAIL,
      LAUNCH_CHECK_DATE: "",
      FILE_LINK_SECRET: "e2e-only-file-link-secret-0123456789abcdefghijklmnop",
      FILE_STORE_DIR: E2E_FILE_STORE_DIR,
      EMAIL_WEBHOOK_SECRET: E2E_EMAIL_WEBHOOK_SECRET,
      // Story 3.2: Draft with AI answers with fixed texts; the Claude API is never called.
      AI_DRAFT_TRANSPORT: "fake",
      ANTHROPIC_API_KEY: "",
      // Story 14.1: Google Calendar answers from a file; Google is never called.
      GOOGLE_CALENDAR_TRANSPORT: "fake",
      // Story 21.3: place search and driving miles answer with made-up places; no map service is called.
      PLACES_TRANSPORT: "fake",
      // Story 22.9: made-up events; Planning Center is never called.
      PLANNING_CENTER_TRANSPORT: "fake",
      GOOGLE_FAKE_FILE: E2E_GOOGLE_FAKE_FILE,
      GOOGLE_CLIENT_ID: "e2e-google-client-id",
      GOOGLE_CLIENT_SECRET: "e2e-google-client-secret",
      GOOGLE_TOKEN_KEY: E2E_GOOGLE_TOKEN_KEY,
    },
  },
});
