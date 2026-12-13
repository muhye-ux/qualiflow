import { randomBytes } from "node:crypto";
import pg from "pg";
import type { TestProject } from "vitest/node";
import { migrate } from "../src/migrate";

// Each test run gets a fresh, fully migrated database that is dropped afterwards.
const ADMIN_URL =
  process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://qualiflow_admin:admin_dev_password@localhost:5432/postgres";
const APP_PASSWORD = "app_user_test_password";

declare module "vitest" {
  export interface ProvidedContext {
    adminUrl: string;
    appUrl: string;
    authUrl: string;
  }
}

export default async function setup(project: TestProject) {
  const dbName = `qualiflow_test_${randomBytes(4).toString("hex")}`;
  const root = new pg.Client({ connectionString: ADMIN_URL });
  await root.connect();
  await root.query(`create database ${dbName}`);
  await root.end();

  const adminUrl = new URL(ADMIN_URL);
  adminUrl.pathname = `/${dbName}`;
  const appUrl = new URL(adminUrl);
  appUrl.username = "app_user";
  appUrl.password = APP_PASSWORD;
  const authUrl = new URL(adminUrl);
  authUrl.username = "auth_service";
  authUrl.password = "auth_service_test_password";

  await migrate(adminUrl.toString(), { appUrl: appUrl.toString(), authUrl: authUrl.toString() });
  project.provide("adminUrl", adminUrl.toString());
  project.provide("appUrl", appUrl.toString());
  project.provide("authUrl", authUrl.toString());

  return async () => {
    const c = new pg.Client({ connectionString: ADMIN_URL });
    await c.connect();
    await c.query(`drop database if exists ${dbName} with (force)`);
    await c.end();
  };
}
