import { randomBytes } from "node:crypto";
import type pg from "pg";
import { z } from "zod";
import { withTenant } from "@qualiflow/db";
import { DomainError } from "../errors";

/** Countries served from the US region; everything else defaults to the EU region. */
const US_REGION_COUNTRIES = new Set(["US", "CA", "MX"]);

export function defaultRegionFor(country: string): "eu" | "us" {
  return US_REGION_COUNTRIES.has(country.toUpperCase()) ? "us" : "eu";
}

const CURRENCY_BY_COUNTRY: Record<string, string> = {
  US: "USD", CA: "CAD", MX: "MXN", GB: "GBP", AE: "AED", SA: "SAR", CH: "CHF",
  DE: "EUR", NL: "EUR", FR: "EUR", IT: "EUR", ES: "EUR", AT: "EUR", BE: "EUR", IE: "EUR", PL: "PLN",
};

export function defaultCurrencyFor(country: string): string {
  return CURRENCY_BY_COUNTRY[country.toUpperCase()] ?? "USD";
}

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const registerOrganizationInput = z.object({
  name: z.string().trim().min(2, "Enter your company name").max(200),
  country: z.string().trim().length(2, "Choose a country").transform((c) => c.toUpperCase()),
  timezone: z.string().refine(isValidTimeZone, "Unknown time zone"),
  locale: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/).default("en-US"),
  currency: z.string().regex(/^[A-Za-z]{3}$/).transform((c) => c.toUpperCase()).optional(),
  region: z.enum(["eu", "us"]).optional(),
});
export type RegisterOrganizationInput = z.input<typeof registerOrganizationInput>;

export function slugify(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return base || "org";
}

/**
 * Register a new organization with the signed-in, verified user as its administrator (AC 1).
 * Starts a free trial. Audited inside the database function.
 */
export async function registerOrganization(pool: pg.Pool, userId: string, raw: RegisterOrganizationInput) {
  const parsed = registerOrganizationInput.safeParse(raw);
  if (!parsed.success) {
    throw new DomainError("validation", parsed.error.issues[0]?.message ?? "Invalid input", {
      issues: parsed.error.issues,
    });
  }
  const input = parsed.data;
  const region = input.region ?? defaultRegionFor(input.country);
  const currency = input.currency ?? defaultCurrencyFor(input.country);

  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = attempt === 0 ? slugify(input.name) : `${slugify(input.name)}-${randomBytes(3).toString("hex")}`;
    try {
      return await withTenant(pool, { actorKind: "internal", organizationId: null, userId }, async (c) => {
        const { rows } = await c.query<{ id: string }>(
          `select register_organization($1, $2, $3, $4, $5, $6, $7) as id`,
          [input.name, slug, input.country, input.timezone, input.locale, currency, region],
        );
        return { organizationId: rows[0]!.id, slug, region, currency };
      });
    } catch (err) {
      const e = err as { code?: string; constraint?: string; message?: string };
      if (e.code === "23505" && e.constraint === "organizations_slug_key") continue;
      if (e.code === "28000") throw new DomainError("unauthenticated", e.message ?? "Not signed in");
      throw err;
    }
  }
  throw new DomainError("conflict", "Could not create a unique address for this organization. Try a different name.");
}
