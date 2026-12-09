/**
 * WHAT A MAIL FAILURE IS LOGGED AS: the transport's own error code and response code, and nothing else of the error.
 *
 * A transport's error object and its message quote what was refused, and an SMTP rejection usually quotes the
 * recipient's address. So a log line about a failed send carries these two small values (a string such as
 * `EENVELOPE` and a number such as `550`) and the ids of the records it was about, never the error itself.
 * Pure: it reads two fields and returns them.
 */
export function mailFailureCodes(err: unknown): { code: string | null; responseCode: number | null } {
  const raw = err !== null && typeof err === "object" ? (err as { code?: unknown; responseCode?: unknown }) : {};
  const code = typeof raw.code === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(raw.code) ? raw.code : null;
  const responseCode = typeof raw.responseCode === "number" && Number.isInteger(raw.responseCode) && raw.responseCode >= 100 && raw.responseCode < 600 ? raw.responseCode : null;
  return { code, responseCode };
}
