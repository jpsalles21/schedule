/**
 * What people read when a request fails. Validation errors become one sentence
 * about the field and unexpected exceptions a generic message; the details stay
 * in the Worker logs.
 */
type Issue = { code: string; path: PropertyKey[]; minimum?: number | bigint };

export function isValidationError(cause: unknown): cause is { issues: Issue[] } {
  return Boolean(
    cause &&
    typeof cause === "object" &&
    Array.isArray((cause as { issues?: unknown }).issues),
  );
}

export function validationMessage(issues: Issue[]): string {
  const issue = issues[0];
  const field = issue?.path[issue.path.length - 1];
  if (field === "email") return "Enter a valid e-mail.";
  if (field === "password")
    return issue?.code === "too_small" && Number(issue.minimum) > 1
      ? `The password must have at least ${issue.minimum} characters.`
      : "Enter your password.";
  if (field === "code") return "Enter the full code.";
  return "Check what you entered and try again.";
}

export const unexpectedErrorMessage =
  "Something went wrong on our end. Try again in a moment.";
