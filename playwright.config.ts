import { defineConfig, devices } from "@playwright/test";

const port = process.env.PLAYWRIGHT_PORT ?? "3000";
const baseURL =
  process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${port}`;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
const resendBaseUrl = process.env.RESEND_API_BASE_URL?.trim().replace(/\/+$/, "");

const webServers: Array<Record<string, unknown>> = [];
if (!process.env.PLAYWRIGHT_BASE_URL) {
  webServers.push({
    command:
      process.env.PLAYWRIGHT_WEB_SERVER_COMMAND ??
      `npm run dev -- -p ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  });
  if (resendBaseUrl) {
    webServers.push({
      command: "node scripts/mock-resend.mjs",
      url: `${resendBaseUrl}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    });
  }
}

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  outputDir: "test-results",
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    ...(executablePath
      ? { launchOptions: { executablePath } }
      : {}),
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer:
    webServers.length === 0
      ? undefined
      : (webServers.length === 1 ? webServers[0] : webServers) as never,
});
