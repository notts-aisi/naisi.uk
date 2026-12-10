/**
 * The one request "Confirm it now" makes: the site's existing `POST /api/verify-email/send`, called with the body the
 * join step and the profile already send, plus `next`, the page to offer the way back to once the address is
 * confirmed. The route holds `next` to the funnel allowlist and carries it inside the signed link; anything it does
 * not allow is left out. (It sits here and not in the join step's own client, whose requests a test pins exactly.)
 */
export async function sendConfirmationLink(
  email: string,
  preferredName: string,
  next: string | null,
): Promise<{ ok: true; sent: boolean } | { ok: false; error: string }> {
  const failed = { ok: false as const, error: "We could not send the link. Try again in a moment." };
  try {
    const response = await fetch("/api/verify-email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim().toLowerCase(), preferredName, ...(next ? { next } : {}) }),
    });
    if (!response.ok) return failed;
    const body = (await response.json().catch(() => ({}))) as { sent?: unknown };
    return { ok: true, sent: body.sent !== false };
  } catch {
    return failed;
  }
}
