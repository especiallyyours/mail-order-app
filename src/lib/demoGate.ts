// Lightweight app-level password gate for temporary public demo links.
// Only active when DEMO_GATE_PASSWORD is set in the environment — local
// dev and the real production deploy (once DEMO_GATE_PASSWORD is unset)
// are completely unaffected.
export const DEMO_GATE_COOKIE = "demo_gate";

export async function hashDemoPassword(password: string): Promise<string> {
  const data = new TextEncoder().encode(password);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
