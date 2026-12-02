import type { FindingType } from "./puzzle";

/** How each finding type reads in the UI; Qodo's reviewer uses the same three. */
export const FINDING_LABELS: Record<FindingType, string> = {
  bug: "Bug",
  rule: "Rule violation",
  requirement: "Requirement gap",
};
