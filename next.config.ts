import path from "node:path";
import type { NextConfig } from "next";

/**
 * The Content Security Policy, one directive per line. Read at build time, so
 * the auth handler domain baked in is the backend's own
 * (`NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, which the Firebase SDK reaches for the
 * sign-in handshake). Sent as a report-only policy: see the header comment
 * below.
 */
/**
 * The one address whose pages a search engine may list: production's own.
 * `NEXT_PUBLIC_APP_URL` is read at build time, as the policy below is, and
 * apphosting.yaml gives production exactly this value
 * (tests/only-production-is-indexed.test.mjs holds the two together).
 */
const INDEXED_ORIGIN = "https://naisi.uk";

/**
 * True only for a build whose own address is production's. Every other build
 * (the staging backend, a laptop, a check on a runner) answers every request
 * with `X-Robots-Tag: noindex`: staging is a working copy with test courses
 * and real accounts on it, and none of it belongs in a search result. A build
 * with no address at all is not production, so it is not indexed either.
 */
function mayBeIndexed(): boolean {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "") === INDEXED_ORIGIN;
}

function contentSecurityPolicy(): string {
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const authOrigin = authDomain ? `https://${authDomain}` : "";
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src 'self' https://accounts.google.com/gsi/client https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/",
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
    "img-src 'self' data: blob: https://firebasestorage.googleapis.com https://lh3.googleusercontent.com https://i.ytimg.com",
    "font-src 'self' data:",
    `connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com wss://firestore.googleapis.com https://firebasestorage.googleapis.com https://firebaseinstallations.googleapis.com https://fcmregistrations.googleapis.com https://www.google.com/recaptcha/ https://accounts.google.com/gsi/ ${authOrigin}`.trim(),
    `frame-src https://accounts.google.com/gsi/ https://www.google.com/recaptcha/ https://www.youtube-nocookie.com/embed/ https://www.youtube.com/embed/ https://www.loom.com/embed/ ${authOrigin}`.trim(),
    "worker-src 'self'",
    "manifest-src 'self'",
  ].join("; ");
}

const nextConfig: NextConfig = {
  // Pin Turbopack's workspace root to this project. Without this, Turbopack
  // auto-detects based on nearby package-lock.json files and can pick up
  // one from a parent folder, which breaks the React Client Manifest
  // ("Could not find the module global-error.js").
  turbopack: {
    root: path.resolve(__dirname),
  },
  // Next announces itself with `x-powered-by: Next.js` on every response
  // unless told not to. Hiding it protects nothing by itself, but it is the
  // label a scanner sorts targets by on the day a framework bug is published.
  // The headers battery asserts the header is absent on a real build.
  poweredByHeader: false,
  // PDFKit draws a certificate's PDF (src/lib/courses/certificates/pdf.ts)
  // and is loaded by Node's own `require`, not bundled. It finds its own
  // files by where it sits on disk (`createRequire(__filename)` for its
  // built-in fonts, a path beside itself for its colour profile), which a
  // bundle moves; the certificate code supplies its own fonts and makes no
  // PDF/A, so neither is read today, and kept outside the bundle neither can
  // break if that changes.
  serverExternalPackages: ["pdfkit"],
  // The PDFs' fonts are read from disk when a route runs, by a path the
  // build cannot see, so they are traced into each route that reads them,
  // with their licences: a certificate's, and a course's printables', drawn
  // in the same fonts through the same door (`openHousePdf`). The standalone
  // build copies only traced files: without this a route works on a laptop
  // and fails deployed. A new route that draws a PDF gets its own line.
  outputFileTracingIncludes: {
    "/api/courses/certificates/\\[code\\]/pdf": ["./src/lib/courses/certificates/fonts/*"],
    "/api/courses/\\[courseId\\]/facilitator-guide/printables/pdf": ["./src/lib/courses/certificates/fonts/*"],
  },
  async headers() {
    return [
      {
        // Response headers every route carries, API routes and static files
        // included. Each one is a browser-side control on a class the server
        // cannot police by itself, and each is asserted on a real build by
        // scripts/e2e/tests/security-headers.test.mjs.
        source: "/:path*",
        headers: [
          // Two years, subdomains included. Not `preload`: joining the
          // browser preload list is a commitment the domain's owner makes,
          // not a header a pull request flips.
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
          // Nothing frames this site. The only iframes in the product point
          // OUT (Google sign-in, reCAPTCHA, YouTube and Loom embeds, and a
          // `srcDoc` email preview), never at our own pages, so DENY and the
          // CSP's `frame-ancestors 'none'` say the same thing twice for the
          // browsers that read only one.
          { key: "X-Frame-Options", value: "DENY" },
          // Full URL to our own origin, origin only across origins, nothing
          // on a downgrade. Magic-link and unsubscribe URLs carry tokens in
          // the query, and a third-party image or embed must not see them.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Powerful features this site never asks for, switched off for the
          // page and every frame it embeds. File inputs (the worksheet image
          // answers) are not the camera feature and keep working.
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Sent as a report-only policy: the browser logs in its console
          // what the policy below would refuse.
          // The origins are the ones the client code reaches: Google
          // Identity Services and reCAPTCHA for scripts, frames and calls;
          // the Firebase Auth, Firestore, Storage and Installations
          // endpoints for calls; Storage, Google account photos and YouTube
          // thumbnails for images; YouTube and Loom for embeds; and the
          // project's own auth handler domain, which differs per backend.
          {
            key: "Content-Security-Policy-Report-Only",
            value: contentSecurityPolicy(),
          },
          // Anything that is not production tells every crawler not to list
          // it, on every response. A header and not a robots.txt rule on
          // purpose: a crawler that is forbidden to fetch a page never sees
          // its noindex, and a blocked address can still be listed bare from
          // a link elsewhere. So robots.txt stays open (src/app/robots.ts)
          // and this header does the refusing.
          ...(mayBeIndexed() ? [] : [{ key: "X-Robots-Tag", value: "noindex" }]),
        ],
      },
      {
        // The service worker file must never be served stale: a cached
        // sw.js would delay both updates and, critically, the kill-switch
        // rollback path (scripts/pwa/sw-kill.js deployed over this URL).
        // Content-Type is deliberately NOT set here; Next already serves
        // .js from public/ correctly and a second value would risk a
        // duplicate header. Verify with `curl -I https://<host>/sw.js`.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
      {
        // The offline fallback is fetched once per worker install. no-cache
        // (not no-store) so the install picks up the current copy while
        // normal HTTP caching stays out of the picture.
        source: "/offline.html",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
  async redirects() {
    return [
      // Instagram bio link points at /stay-in-touch. Instagram appends its
      // own ?utm_source=ig&fbclid=... params, so the bare path 404s and the
      // real target (the #stay-in-touch section on the homepage) is
      // unreachable without this redirect. Query params forward by default,
      // and the # fragment is preserved by the browser following the redirect.
      {
        source: "/stay-in-touch",
        destination: "/#stay-in-touch",
        permanent: true,
      },
      // /resources is HIDDEN FOR NOW. The page is being
      // rewritten and the owner would rather nothing showed than what is
      // there. A redirect is matched before the filesystem, so this takes
      // over from src/app/(public)/resources/page.tsx without touching it:
      // to bring the page back, delete this entry and restore the three
      // links commented out in PublicHeader, PublicFooter and
      // src/content/links.ts. Temporary on purpose: a 308 would be cached by
      // browsers for good, and this is meant to be undone.
      {
        source: "/resources",
        destination: "/",
        permanent: false,
      },
      // /fellowships is the name the menus give the page that lives at
      // /courses. The page keeps its address, so the name forwards to it.
      // An exact source with no pattern in it, so it cannot match /q/<slug>.
      // Temporary on purpose: a 308 is cached by browsers for good, and the
      // page may one day move to this address.
      {
        source: "/fellowships",
        destination: "/courses",
        permanent: false,
      },
      // Short links: naisi.uk/q/<slug> is what a QR code encodes. The scan
      // itself is answered by src/app/api/q/[slug]/route.ts, through the
      // rewrite below, from a record an admin can repoint.
      //
      // NEVER add a redirect here whose source can match /q/<slug>. Next
      // matches redirects before rewrites and before the filesystem, so such
      // an entry would silently take over from the route: nothing would
      // error, and repointing a code in the admin console would do nothing.
      // tests/tracked-links.test.mjs fails on one.
      //
      // The two below cannot match a single-segment slug. They keep the bare
      // prefix and anything deeper off a 404. `permanent: false` on purpose,
      // unlike the entry above: `true` is a 308, which a phone caches for good.
      {
        source: "/q",
        destination: "/links",
        permanent: false,
      },
      {
        source: "/q/:slug/:rest+",
        destination: "/links",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      // The public face of the short-link route. The handler lives under
      // src/app/api so every guard that walks the API tree walks it too.
      {
        source: "/q/:slug",
        destination: "/api/q/:slug",
      },
    ];
  },
};

export default nextConfig;
