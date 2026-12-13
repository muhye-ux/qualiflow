import type { ReactNode } from "react";
import { cn } from "./cn";

export type BadgeTone = "green" | "amber" | "red" | "blue" | "gray" | "violet";

const tones: Record<BadgeTone, string> = {
  green: "bg-success-50 text-success-600",
  amber: "bg-warning-50 text-warning-600",
  red: "bg-danger-50 text-danger-600",
  blue: "bg-brand-50 text-brand-600",
  gray: "bg-gray-100 text-gray-700",
  violet: "bg-review-50 text-review-600",
};

export function Badge({ tone = "gray", children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-px text-xs font-medium whitespace-nowrap", tones[tone])}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

/** Status → tone mapping shared by every screen, so statuses look the same everywhere. */
export const SCAR_STATUS_TONE: Record<string, BadgeTone> = {
  draft: "gray",
  issued: "blue",
  awaiting_supplier_response: "amber",
  supplier_response_submitted: "violet",
  under_internal_review: "violet",
  revision_requested: "amber",
  corrective_actions_in_progress: "blue",
  pending_effectiveness_verification: "blue",
  closed: "green",
  rejected: "red",
};

export const SUPPLIER_STATUS_TONE: Record<string, BadgeTone> = {
  pending_approval: "gray",
  approved: "green",
  conditional_approval: "amber",
  under_evaluation: "blue",
  suspended: "red",
  disqualified: "red",
};
