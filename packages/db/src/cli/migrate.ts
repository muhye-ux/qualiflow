import { loadEnv } from "@qualiflow/config";
import { migrate } from "../migrate";

const env = loadEnv();
if (!env.DATABASE_ADMIN_URL) throw new Error("DATABASE_ADMIN_URL is required to run migrations");
if (!env.DATABASE_AUTH_URL) throw new Error("DATABASE_AUTH_URL is required to run migrations");
const result = await migrate(env.DATABASE_ADMIN_URL, { appUrl: env.DATABASE_URL, authUrl: env.DATABASE_AUTH_URL });
console.log(`Applied ${result.applied.length} migration(s)${result.applied.length ? ": " + result.applied.join(", ") : ""}`);
