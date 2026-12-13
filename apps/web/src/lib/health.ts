import { getPool } from "./db";

export async function checkDatabase(): Promise<"ok" | "unreachable"> {
  try {
    await getPool().query("select 1");
    return "ok";
  } catch {
    return "unreachable";
  }
}
