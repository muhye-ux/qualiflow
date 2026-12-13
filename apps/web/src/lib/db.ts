import pg from "pg";
import { env } from "./env";

const globalForPg = globalThis as unknown as { qfAppPool?: pg.Pool; qfAuthPool?: pg.Pool };

/** Pool for app_user. Every query must run through withTenant() from @qualiflow/db. */
export function getPool(): pg.Pool {
  globalForPg.qfAppPool ??= new pg.Pool({ connectionString: env().DATABASE_URL, max: 10 });
  return globalForPg.qfAppPool;
}

/** Pool for auth_service, used only by Better Auth. */
export function getAuthPool(): pg.Pool {
  const url = env().DATABASE_AUTH_URL;
  if (!url) throw new Error("DATABASE_AUTH_URL is not set");
  globalForPg.qfAuthPool ??= new pg.Pool({ connectionString: url, max: 5 });
  return globalForPg.qfAuthPool;
}
