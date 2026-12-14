import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { signUpCompany } from "./helpers";

// AC 3: suppliers can be created, edited, imported and exported. AC 16: desktop and phone.
test("add, edit, change status and manage contacts of a supplier", async ({ page }, info) => {
  const run = `${info.project.name}-${Date.now()}`;
  await signUpCompany(page, { name: "Lena Krüger", email: `sup-${run}@example.test`, company: `Supplier Test ${run}` });
  await expect(page.getByText("0 suppliers of 100")).toBeVisible();

  await page.goto("/app/suppliers");
  await expect(page.getByText("No suppliers yet")).toBeVisible();
  await page.getByRole("link", { name: "Add supplier" }).first().click();

  // Validation errors keep what was typed
  await page.getByLabel("Supplier name").fill("Bergmann Verpackung AG");
  await page.getByRole("button", { name: "Add supplier" }).click();
  await expect(page.getByText("Choose a country").last()).toBeVisible();
  await expect(page.getByLabel("Supplier name")).toHaveValue("Bergmann Verpackung AG");

  await page.getByRole("combobox", { name: /^Country/ }).selectOption("DE");
  await page.getByLabel("Category", { exact: true }).selectOption({ label: "Packaging" });
  await page.getByLabel("City").fill("Hamburg");
  await page.getByLabel("Risk class").selectOption("high");
  await page.getByLabel("Next evaluation date").fill("2027-03-31");
  await page.getByRole("button", { name: "Add supplier" }).click();

  await expect(page.getByRole("heading", { name: "Bergmann Verpackung AG" })).toBeVisible();
  await expect(page.getByText("Supplier SUP-0001 added.")).toBeVisible();
  await expect(page.getByText("Pending Approval").first()).toBeVisible();
  await expect(page.getByText("31 Mar 2027")).toBeVisible();
  await expect(page.getByText(/Not yet available/)).toBeVisible();

  // Edit
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Phone").fill("+49 40 1234567");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Changes saved.")).toBeVisible();
  await expect(page.getByText("+49 40 1234567")).toBeVisible();

  // Status change needs a reason and is kept in history
  await page.getByLabel("New status").selectOption("approved");
  await page.getByLabel("Reason").fill("Initial audit passed");
  await page.getByRole("button", { name: "Change status" }).click();
  await expect(page.getByText("Status changed.")).toBeVisible();
  await expect(page.getByText("Initial audit passed")).toBeVisible();

  // Contacts
  await page.getByRole("button", { name: "Add contact" }).click();
  await page.getByRole("textbox", { name: /^Name/ }).fill("Jana Bergmann");
  await page.getByLabel("Email", { exact: true }).fill("jana@bergmann.example");
  await page.getByLabel("Primary contact").check();
  await page.getByRole("button", { name: "Save contact" }).click();
  await expect(page.getByText("jana@bergmann.example")).toBeVisible();
  await expect(page.getByText("Primary", { exact: true })).toBeVisible();

  // The list shows it and search finds it
  await page.goto("/app/suppliers?q=bergmann");
  await expect(page.getByRole("link", { name: "Bergmann Verpackung AG" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Approved" })).toBeVisible();
  await page.goto("/app/suppliers?q=nothing-matches");
  await expect(page.getByText("No suppliers match these filters.")).toBeVisible();

  // Dashboard checklist reflects the real count
  await page.goto("/app");
  await expect(page.getByText("1 supplier of 100")).toBeVisible();
});

test("import suppliers from CSV and export them again", async ({ page }, info) => {
  const run = `${info.project.name}-${Date.now()}`;
  await signUpCompany(page, { name: "Murat Demir", email: `imp-${run}@example.test`, company: `Import Test ${run}` });
  await page.goto("/app/suppliers/import");

  // A file with problems is reported row by row and nothing is imported
  await page.getByLabel("CSV file").setInputFiles({
    name: "bad.csv", mimeType: "text/csv",
    buffer: Buffer.from("Name;Country;Risk\nGood One;DE;Low\n;FR;\nBad Risk;IT;extreme\n"),
  });
  await expect(page.getByText("1 ready to import")).toBeVisible();
  await expect(page.getByText("2 with errors")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Import/ })).toHaveCount(0);

  // A valid file
  await page.getByRole("button", { name: "Choose another file" }).click();
  await page.getByLabel("CSV file").setInputFiles({
    name: "suppliers.csv", mimeType: "text/csv",
    buffer: Buffer.from([
      "Name,Country,City,Category,Approval status,Risk,Contact name,Contact email",
      "Müller Etiketten GmbH,DE,Köln,Labels and printed materials,Approved,Medium,Jana Müller,jana@mueller.example",
      "Gulf Aromatics FZE,AE,Dubai,Fragrances,Under evaluation,High,,",
      "\"Lyon Pompes, SAS\",FR,Lyon,Components,,,,",
    ].join("\r\n")),
  });
  await expect(page.getByText("3 ready to import")).toBeVisible();
  await expect(page.getByText("New categories that will be created: Fragrances.")).toBeVisible();
  await page.getByRole("button", { name: "Import 3 suppliers" }).click();
  await expect(page.getByText("Imported 3 suppliers and created 1 new category.")).toBeVisible();
  await page.getByRole("link", { name: "View suppliers" }).click();
  await expect(page.getByText("3 active suppliers of 100")).toBeVisible();
  await expect(page.getByRole("link", { name: "Lyon Pompes, SAS" })).toBeVisible();

  // Filter by status
  await page.goto("/app/suppliers?status=approved");
  await expect(page.getByRole("link", { name: "Müller Etiketten GmbH" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Gulf Aromatics FZE" })).toHaveCount(0);

  // Export
  await page.goto("/app/suppliers");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Export CSV" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^suppliers-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = await readFile((await download.path())!, "utf8");
  expect(csv).toContain("Müller Etiketten GmbH");
  expect(csv).toContain("jana@mueller.example");
  expect(csv).toContain('"Lyon Pompes, SAS"');
});
