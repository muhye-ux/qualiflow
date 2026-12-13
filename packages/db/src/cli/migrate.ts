import { loadEnv } from "@qualiflow/config";
import { migrate } from "../migrate";

const env = loadEnv();
if (!env.DATABASE_ADMIN_URL) throw new Error("DATABASE_ADMIN_URL is required to run migrations");
const result = await migrate(env.DATABASE_ADMIN_URL, env.DATABASE_URL);
console.log(`Applied ${result.applied.length} migration(s)${result.applied.length ? ": " + result.applied.join(", ") : ""}`);
