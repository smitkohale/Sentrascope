import type { ZodError } from "zod";

/** Turns Zod issues into one readable line, e.g. "lat: Number must be less than or equal to 90". */
export function formatIssues(error: ZodError): string {
  return error.issues
    .map((issue) => (issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
    .join("; ");
}
