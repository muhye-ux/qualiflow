import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "@playwright/test";

const MAIL_DIR = new URL("./.mail", import.meta.url).pathname;

interface Mail { to: string; subject: string; text: string; html: string }

/** Wait for the newest email to an address and return the first link in it. */
export async function linkFromLatestEmail(to: string, subjectIncludes: string): Promise<string> {
  let found: Mail | undefined;
  await expect.poll(async () => {
    const files = (await readdir(MAIL_DIR).catch(() => [] as string[])).sort().reverse();
    for (const f of files) {
      const m = JSON.parse(await readFile(join(MAIL_DIR, f), "utf8")) as Mail;
      if (m.to.toLowerCase() === to.toLowerCase() && m.subject.includes(subjectIncludes)) { found = m; return true; }
    }
    return false;
  }, { timeout: 15_000 }).toBe(true);
  const url = found!.text.match(/https?:\/\/\S+/)?.[0];
  if (!url) throw new Error(`No link in email "${found!.subject}"`);
  return url;
}
