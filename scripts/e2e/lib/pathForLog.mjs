/**
 * WHERE A PAGE WAS, FOR ANYTHING A BROWSER RUN PRINTS OR KEEPS: the path and
 * the query of an address, never its origin, never what follows a `#`, and
 * never a link's secret.
 *
 * Both browser suites print and keep addresses when a step fails (the log
 * line, the kept page's text file, the lines of what its requests said, the
 * writes a close cut off), and the emulator suite uploads what it keeps on a
 * failing pull request. So every such address goes through `pathForLog`.
 *
 * A route whose address carries a secret is printed in its shape with the
 * secret as `…`; a query value is printed as `…` under a key a secret goes by
 * or when it is long enough to be a token.
 */

/** A segment of a route's shape that a link carries as its secret, printed as `…`. `null` matches any one segment. */
const SECRET = Symbol("secret");

/**
 * The page routes whose address carries a secret, by their shape from the first segment: an emailed confirmation
 * link, a survey's own link, a feedback link, a certificate's code, and an RSVP's own pages. Every page route under
 * `src/app` with a dynamic segment named for a token, a code, a key or a secret must be one of these
 * (`tests/e2e-failed-step-line.test.mjs` walks them).
 */
const SECRET_ROUTES = [
  { shape: ["verify-email", SECRET] },
  { shape: ["survey", SECRET] },
  { shape: ["feedback", SECRET] },
  { shape: ["c", SECRET] },
  { shape: ["events", null, "rsvp", SECRET] },
];

/** Query keys whose value is a secret wherever they appear (a signed token, Firebase's own action code and key, a link back). */
const SECRET_QUERY_KEYS = new Set(["t", "token", "code", "oobcode", "apikey", "key", "sig", "signature", "secret", "continueurl", "link"]);

/** A query value this long is taken for a token whatever its key: an id or a slug is shorter. */
const LONG_QUERY_VALUE = 32;

/**
 * The path and query of `url`, with a secret segment of a route in `SECRET_ROUTES`, and the value of a secret or a
 * long query parameter, as `…`. An address that is not a web page's says only its scheme (`about:blank` in full).
 */
export function pathForLog(url) {
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch {
    return "(unknown)";
  }
  if (parsed.protocol === "about:") return `about:${parsed.pathname}`;
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return parsed.protocol;
  const segments = parsed.pathname.split("/");
  for (const { shape } of SECRET_ROUTES) {
    if (segments.length < shape.length + 1) continue;
    const fits = shape.every((part, at) => (part === SECRET || part === null ? segments[at + 1] !== "" : segments[at + 1] === part));
    if (!fits) continue;
    shape.forEach((part, at) => {
      if (part === SECRET) segments[at + 1] = "…";
    });
    break;
  }
  const query = [...parsed.searchParams].map(([key, value]) => {
    const secret = SECRET_QUERY_KEYS.has(key.toLowerCase()) || value.length >= LONG_QUERY_VALUE;
    return `${encodeURIComponent(key)}=${secret ? "…" : encodeURIComponent(value)}`;
  });
  return `${segments.join("/")}${query.length > 0 ? `?${query.join("&")}` : ""}`;
}
