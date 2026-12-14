import { expect, type Page } from "@playwright/test";
import { linkFromLatestEmail } from "./mail";

/** Sign up, verify email and create a company. Leaves the page on the dashboard. */
export async function signUpCompany(page: Page, opts: { name: string; email: string; company: string; country?: string }) {
  await page.goto("/signup");
  await page.getByLabel("Full name").fill(opts.name);
  await page.getByLabel("Work email").fill(opts.email);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Check your inbox")).toBeVisible();
  await page.goto(await linkFromLatestEmail(opts.email, "Confirm your email"));
  await page.getByLabel("Company name").fill(opts.company);
  await page.getByLabel("Country").selectOption(opts.country ?? "DE");
  await page.getByRole("button", { name: "Start free trial" }).click();
  await expect(page.getByRole("heading", { name: /Welcome/ })).toBeVisible();
}
