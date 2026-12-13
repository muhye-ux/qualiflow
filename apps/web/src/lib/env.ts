import { loadEnv, type Env } from "@qualiflow/config";

let cached: Env | undefined;
export function env(): Env {
  cached ??= loadEnv();
  return cached;
}
