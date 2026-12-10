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

/**
 * The one request "Confirm it now" makes with a TYPED address, from a waiting account that has none or mistyped it:
 * it stores the address on the account (unconfirmed) and sends the confirmation, in one go, and answers the words
 * to show when it refuses. `address` comes back when the address was stored but the email did not go, so the plain
 * button can send it again.
 */
export async function saveAndConfirmAddress(
  email: string,
  next: string | null,
): Promise<{ ok: true; address: string; sent: boolean } | { ok: false; error: string; address?: string }> {
  const failed = { ok: false as const, error: "We could not send the link. Try again in a moment." };
  try {
    const response = await fetch("/api/admissions/applications/me/university-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), ...(next ? { next } : {}) }),
    });
    const body = (await response.json().catch(() => ({}))) as { address?: unknown; sent?: unknown; error?: unknown };
    const address = typeof body.address === "string" ? body.address : undefined;
    if (!response.ok) return { ok: false, error: typeof body.error === "string" ? body.error : failed.error, ...(address ? { address } : {}) };
    return address ? { ok: true, address, sent: body.sent !== false } : failed;
  } catch {
    return failed;
  }
}
