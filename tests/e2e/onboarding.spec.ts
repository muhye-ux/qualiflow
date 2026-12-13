import { expect, test } from "@playwright/test";
import { linkFromLatestEmail } from "./mail";

// AC 1: a company can register independently. AC 2: an administrator can invite employees.
// AC 16: runs on a desktop and a phone viewport.
test("a company registers, invites a quality officer, and the officer joins", async ({ page, browser }, info) => {
  const run = `${info.project.name}-${Date.now()}`;
  const adminEmail = `admin-${run}@example.test`;
  const officerEmail = `officer-${run}@example.test`;
  const password = "correct-horse-battery";

  // Sign up
  await page.goto("/");
  await page.getByRole("link", { name: "Start free trial" }).click();
  await page.getByLabel("Full name").fill("Lena Krüger");
  await page.getByLabel("Work email").fill(adminEmail);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Check your inbox")).toBeVisible();

  // Signing in before verifying is refused
  await page.goto("/signin");
  await page.getByLabel("Email").fill(adminEmail);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("isn't confirmed yet")).toBeVisible();

  // Verify email → set up company
  await page.goto(await linkFromLatestEmail(adminEmail, "Confirm your email"));
  await expect(page.getByRole("heading", { name: "Set up your company" })).toBeVisible();
  await page.getByLabel("Company name").fill(`Northwind Cosmetics ${run}`);
  await page.getByLabel("Country").selectOption("DE");
  await page.getByRole("button", { name: "Start free trial" }).click();
  await expect(page.getByRole("heading", { name: /Welcome, Lena/ })).toBeVisible();
  await expect(page.getByText(/Growth trial · 14 days left/)).toBeVisible();

  // Invite a quality officer
  await page.goto("/app/team");
  await page.getByLabel("Work email").fill(officerEmail);
  await expect(page.getByLabel(/Quality Officer/)).toBeChecked();
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByText(`Invitation sent to ${officerEmail}`)).toBeVisible();
  await expect(page.getByText("Pending invitations")).toBeVisible();

  // The officer accepts in a separate browser session
  const officer = await browser.newContext(info.project.use);
  const op = await officer.newPage();
  await op.goto(await linkFromLatestEmail(officerEmail, "invited you"));
  await expect(op.getByRole("heading", { name: /Join Northwind Cosmetics/ })).toBeVisible();
  await op.getByRole("link", { name: "Create your account" }).click();
  await expect(op.getByLabel("Work email")).toHaveValue(officerEmail);
  await op.getByLabel("Full name").fill("Murat Demir");
  await op.getByLabel("Password").fill(password);
  await op.getByRole("button", { name: "Create account" }).click();
  await expect(op.getByText("Check your inbox")).toBeVisible();
  await op.goto(await linkFromLatestEmail(officerEmail, "Confirm your email"));
  await op.getByRole("button", { name: "Accept invitation" }).click();
  await expect(op.getByRole("heading", { name: /Welcome, Murat/ })).toBeVisible();

  // Officers cannot manage the team
  await op.goto("/app/team");
  await expect(op.getByText("Invite a colleague")).toHaveCount(0);
  await expect(op.getByText("Lena Krüger")).toBeVisible();
  await officer.close();

  // The admin sees the new member with the right role
  await page.reload();
  const row = page.getByRole("row", { name: /Murat Demir/ });
  await expect(row).toContainText("Quality Officer");
});

test("password reset", async ({ page }, info) => {
  const email = `reset-${info.project.name}-${Date.now()}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Full name").fill("Reset User");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("first-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.goto(await linkFromLatestEmail(email, "Confirm your email"));
  await expect(page.getByRole("heading", { name: "Set up your company" })).toBeVisible();
  await page.context().clearCookies();

  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("we've emailed a link")).toBeVisible();
  await page.goto(await linkFromLatestEmail(email, "Reset your QualiFlow password"));
  await page.getByLabel("New password", { exact: true }).fill("second-password-456");
  await page.getByLabel("Confirm new password").fill("second-password-456");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Your password was changed")).toBeVisible();

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("first-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Incorrect email or password")).toBeVisible();
  await page.getByLabel("Password").fill("second-password-456");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Set up your company" })).toBeVisible();
});

test("app pages require sign-in", async ({ page }) => {
  for (const path of ["/app", "/app/team", "/onboarding"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/signin/);
  }
});
