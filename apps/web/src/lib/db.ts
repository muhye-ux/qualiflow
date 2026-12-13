import { loadEnv } from "@qualiflow/config";
import pg from "pg";

let pool: pg.Pool | undefined;

/** Shared pool for the restricted app_user role. Use withTenant() from @qualiflow/db for every query. */
export function getPool(): pg.Pool {
  if (!pool) {
    const env = loadEnv();
    pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 10 });
  }
  return pool;
}
