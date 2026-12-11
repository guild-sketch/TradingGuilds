// Pure helpers shared by the auth pages (safe in client components).

/** Only same-site paths, so a crafted link can't bounce people to another site. */
export function safeNext(next: string | null | undefined, fallback = "/journal"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next;
}

export const MIN_PASSWORD = 8;

/** Supabase stores passwords with bcrypt, which reads at most 72 bytes. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (new TextEncoder().encode(pw).length > 72) return "Use at most 72 characters.";
  return null;
}
