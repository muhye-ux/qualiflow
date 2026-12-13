// Recreate the end-to-end database and apply all migrations before the app starts.
import { rm } from "node:fs/promises";
import pg from "pg";
import { migrate } from "@qualiflow/db/migrate";

const root = new pg.Client({ connectionString: process.env.ROOT_ADMIN_URL });
await root.connect();
await root.query("drop database if exists qualiflow_e2e with (force)");
await root.query("create database qualiflow_e2e");
await root.end();
await migrate(process.env.DATABASE_ADMIN_URL!, {
  appUrl: process.env.DATABASE_URL!,
  authUrl: process.env.DATABASE_AUTH_URL!,
});
await rm(process.env.EMAIL_FILE_DIR!, { recursive: true, force: true });
console.log("e2e database ready");
