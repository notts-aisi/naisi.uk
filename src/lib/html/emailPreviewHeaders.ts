/**
 * The headers on a route's answer that is a whole email drawn as HTML for an
 * editor's preview.
 *
 * The editors draw that answer inside a sandboxed frame that runs no script.
 * These headers say the same of the answer itself, should it ever be opened as
 * a page of its own: a sandbox with no permissions, nothing loaded but images,
 * the inline styles an email is made of, and no guessing at the content type.
 */
export const EMAIL_PREVIEW_HEADERS: Readonly<Record<string, string>> = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy":
    "sandbox; default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline'",
  "x-content-type-options": "nosniff",
};
