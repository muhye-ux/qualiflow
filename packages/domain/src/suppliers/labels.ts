/** Supplier enums and labels. No server imports, so client components can use them. */
export const SUPPLIER_STATUSES = [
  "pending_approval", "approved", "conditional_approval", "under_evaluation", "suspended", "disqualified",
] as const;
export type SupplierStatus = (typeof SUPPLIER_STATUSES)[number];
export const RISK_CLASSES = ["low", "medium", "high", "critical"] as const;
export type RiskClass = (typeof RISK_CLASSES)[number];

export const STATUS_LABEL: Record<SupplierStatus, string> = {
  pending_approval: "Pending Approval",
  approved: "Approved",
  conditional_approval: "Conditional Approval",
  under_evaluation: "Under Evaluation",
  suspended: "Suspended",
  disqualified: "Disqualified",
};
export const RISK_LABEL: Record<RiskClass, string> = { low: "Low", medium: "Medium", high: "High", critical: "Critical" };
