import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Badge, Button, SCAR_STATUS_TONE } from "./index";

describe("design system", () => {
  it("Button defaults to type=button so it never submits forms by accident", () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" }).getAttribute("type")).toBe("button");
  });
  it("Badge renders its label", () => {
    render(<Badge tone="red">Overdue</Badge>);
    expect(screen.getByText("Overdue")).toBeTruthy();
  });
  it("every SCAR status has a badge tone", () => {
    const statuses = ["draft", "issued", "awaiting_supplier_response", "supplier_response_submitted",
      "under_internal_review", "revision_requested", "corrective_actions_in_progress",
      "pending_effectiveness_verification", "closed", "rejected"];
    expect(statuses.filter((s) => !SCAR_STATUS_TONE[s])).toEqual([]);
  });
});
