// Mirrors storage_quota() and the bucket size limits in migration 0011. The database enforces
// them; these are for messages and the Account page.
export const STORAGE_QUOTA_MB = 100;

/** Turns a Supabase Storage upload error into something a member can act on. */
export function uploadProblem(message: string): string {
  if (/member storage quota|row-level security/i.test(message))
    return `You've used your ${STORAGE_QUOTA_MB} MB of file storage. Delete old screenshots or bar files to make room.`;
  if (/maximum allowed size|payload too large|too large/i.test(message)) return "That file is over the size limit.";
  return "Upload failed: " + message;
}

/** "12.3 MB" from bytes. */
export function megabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}
