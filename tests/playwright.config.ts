import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3005);
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://qualiflow_admin:admin_dev_password@localhost:5432/postgres";
const db = (user: string, pw: string) => {
  const u = new URL(ADMIN);
  u.username = user;
  u.password = pw;
  u.pathname = "/qualiflow_e2e";
  return u.toString();
};

export const MAIL_DIR = new URL("./e2e/.mail", import.meta.url).pathname;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "off" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `tsx e2e/prepare-db.ts && pnpm --filter @qualiflow/web exec next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    timeout: 120_000,
    reuseExistingServer: false,
    env: {
      APP_ENV: "test",
      APP_URL: `http://localhost:${PORT}`,
      DATABASE_URL: db("app_user", "app_user_e2e_password"),
      DATABASE_AUTH_URL: db("auth_service", "auth_service_e2e_password"),
      DATABASE_ADMIN_URL: (() => { const u = new URL(ADMIN); u.pathname = "/qualiflow_e2e"; return u.toString(); })(),
      ROOT_ADMIN_URL: ADMIN,
      AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-e2e",
      EMAIL_TRANSPORT: "file",
      EMAIL_FILE_DIR: MAIL_DIR,
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
