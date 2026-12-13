/** Errors with a stable code, safe to show to users. Anything else is an internal error. */
export class DomainError extends Error {
  constructor(
    public readonly code:
      | "validation"
      | "forbidden"
      | "not_found"
      | "conflict"
      | "limit_reached"
      | "unauthenticated",
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export const forbidden = (message = "You do not have permission to do this.") => new DomainError("forbidden", message);
