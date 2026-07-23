// Shared identity-matching rules — used by the backfill script, the
// customer search API, and the save-time safety net, so all three agree on
// what counts as "the same customer". Name is intentionally never used as
// a match key on its own: two different people can share a common name,
// but an exact email or phone match is a strong, safe signal.

export function normalizeEmail(v: string | null | undefined): string | null {
  if (!v) return null;
  const t = v.trim().toLowerCase();
  return t || null;
}

export function normalizePhone(v: string | null | undefined): string | null {
  if (!v) return null;
  const digits = v.replace(/\D/g, "");
  return digits || null;
}
