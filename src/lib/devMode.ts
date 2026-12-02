/**
 * Checks whether a signed-in Google account email is in the comma-separated
 * `NEXT_PUBLIC_DEV_EMAILS` allowlist.
 */
export function isDevEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const raw = process.env.NEXT_PUBLIC_DEV_EMAILS ?? "";
  if (!raw.trim()) return false;

  const normalized = email.trim().toLowerCase();
  return raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    .includes(normalized);
}
