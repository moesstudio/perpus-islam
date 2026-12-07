import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 30_000,
  expect: {
    timeout: 8_000,
  },
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5183",
    channel: "chrome",
    headless: true,
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command:
        "rm -f /tmp/turats-e2e-state.json && TURATS_STATE_PATH=/tmp/turats-e2e-state.json SUPER_ADMIN_EMAIL=admin@moestech.my.id SUPER_ADMIN_PASSWORD=TestAdminPass123! PORT=3101 ../backend/target/debug/turats-api",
      url: "http://127.0.0.1:3101/healthz",
      reuseExistingServer: false,
      timeout: 20_000,
    },
    {
      command: "API_URL=http://127.0.0.1:3101 npm run dev -- --host 127.0.0.1 --port 5183",
      url: "http://127.0.0.1:5183",
      reuseExistingServer: false,
      timeout: 20_000,
    },
  ],
});
