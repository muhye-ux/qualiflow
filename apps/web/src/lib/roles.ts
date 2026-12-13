import type { RoleKey } from "@qualiflow/domain";

export const ROLE_OPTIONS: { key: RoleKey; label: string; description: string }[] = [
  { key: "org_admin", label: "Administrator", description: "Company settings, team, billing" },
  { key: "quality_manager", label: "Quality Manager", description: "Suppliers, SCARs, reviews and approvals" },
  { key: "quality_officer", label: "Quality Officer", description: "Registers defects, uploads evidence, follows up" },
  { key: "procurement_manager", label: "Procurement Manager", description: "Views suppliers and performance" },
];

export const roleLabel = (key: string) => ROLE_OPTIONS.find((r) => r.key === key)?.label ?? key;
