# Testing model

How this repo decides what to test, with the worked examples.

## The bugs lived in the seams

Most checks inspect one layer at a time. `tsc` proves the types. `eslint`
proves the style. `npm test` proves the functions. The rules suite under
`scripts/rules-tests/` proves what `firestore.rules` allows. Each can be green
while a bug sits between two of them:

- **A client query whose shape does not satisfy its rule.** Firestore judges a
  `list` or a `listen` on the query's shape, not on the rows it returns, so a
  listener that carries one clause (`audienceId`) when its rule needs two
  (`audience` and `audienceId`) is refused whole for every non-admin. The
  rules suite cannot see it (the rule is right) and no unit test can see it
  (the query is syntactically fine).
- **A query with no declared index.** A collection-group query on one field
  needs a COLLECTION_GROUP-scoped index declared in `firestore.indexes.json`.
  The Firestore emulator does not enforce indexes, so without the declaration
  every suite passes and the query throws FAILED_PRECONDITION the first time
  it runs for real.
- **A client module reaching a server-only one.** A `"use client"` component
  imports a small helper that, several modules down, reaches a file carrying
  `import "server-only"`. Typecheck, lint and the unit suite are all green and
  the production build fails, because Next enforces that boundary only when it
  bundles.

None of these is a bug in one layer. Each is two correct layers that do not
agree. So the tests that catch them have to hold two layers together, and we
call those tests guards.

## The guards, by path

A guard walks the tree, enumerates every site of a given kind, and checks each
one against the other layer. Where a site cannot be resolved from source it is
reported and must be declared, never skipped. The three below are
the worked examples; the family they join is listed after them.

### `scripts/rules-tests/tests/client-queries.test.mjs`

Client query versus Firestore rule, run in the emulator suite. Its data lives
beside it in `client-queries.registry.mjs`.

- **Enumerates** every read issued through the client SDK: every file under
  `src` importing from `firebase/firestore`, and in each one every `getDocs`,
  `getDocsFromServer`, `getDoc`, `getCountFromServer`,
  `getAggregateFromServer`, `onSnapshot` and transaction read. For each
  site it resolves the collection path (string literals, string constants and
  object constants such as `SITE_NOTICE_PATH.collection`) and the clause
  shape: each `where` as a field and operator, each `orderBy` as a field and
  direction, `limit` as present. Values are treated as dynamic.
- **The registry** has one entry per distinct (file, path, clause set). Each
  entry states the gate the calling page sits behind, an outcome (`allowed` or
  `refused`) for every base persona, optional outcomes for the `permissions`
  variants, a `seed` hook for the fixture the rule needs, and the executable
  form the test runs. Matching is bidirectional: a read with no entry fails
  naming its file, line and shape; an entry matching no read fails as stale.
  A read the scanner cannot resolve (the spread constraints in `useTasks`, the
  ternary reference in `useWeek`) fails unless an entry declares the shapes it
  can take, pins the literal call site each shape was read from, and states
  how many unreadable reads the file carries.
- **Executes** every entry against the emulator as every persona it names
  (signed-out, pending, member, non-SU committee, SU committee, admin, plus
  the permission variants) and asserts the stated outcome. A refusal for a
  persona who can reach the page is a finding to raise, not a line to write
  down.
- **Named regression cases** pin three query shapes and the registration
  reads, which run as an account with no `users` document yet.

### `tests/firestore-indexes.test.mjs`

Query versus declared index, a Node suite with no emulator and no credentials.

- **Enumerates** every query in `src` and `scripts` (excluding
  `scripts/rules-tests`, which only ever runs against the emulator): Admin SDK
  chains rooted at `.collection()` or `.collectionGroup()`, including chains
  that span lines, grow through a variable, sit inside `countAgg(...)` or a
  transaction, or come through the seed script's `fixtureQuery` wrapper; and
  the client `query(collection(...), where(...), orderBy(...))` form. It
  captures the collection or group, each filter's field and operator, and each
  sort field and direction.
- **Encodes Firestore's index rules** as a table, each entry quoting the
  documentation sentence it came from. Five of them were also settled by
  read-only probes against a real Firestore database: equality-only queries merge the
  automatic single-field indexes, array-contains merges the same way, a
  trailing `orderBy(__name__)` is served by the automatic index in either
  direction, an index is never scanned in reverse, and the required field
  order is equalities, then the explicit sort fields, then any inequality
  field the sort does not name (which is also why a longer index does not
  serve a shorter query).
- **The registries** cover the four sites the scanner cannot read: three
  whose collection or filter field is a variable (`UNRESOLVED_SITES`) and one
  whose constraint list is spread from arguments (`SPREAD_SITES`), plus the
  one wrapper (`COLLECTION_WRAPPERS`) and any query recorded as missing an
  index (`KNOWN_MISSING_INDEXES`). Every list of query sites is checked both
  ways: an unregistered site fails, and an entry matching nothing fails.
  `COLLECTION_WRAPPERS` names a helper rather than a site, so it is checked
  only for a written reason.
- **Fails** on a query that needs an index and has none, printing file, line,
  shape, rule and the JSON stanza to paste. **Warns** on a declared index no
  query uses. `FIRESTORE_INDEXES_PATH` points it at a different index file,
  which is how the negative control runs without touching the real one.

### `tests/client-server-boundary.test.mjs`

Client module versus server-only module.

- **Enumerates** every file under `src` that begins with `"use client"`, then
  walks the real import graph from each one (relative and `@/` specifiers,
  static and dynamic, value imports only: a type-only import is erased by
  TypeScript and carries nothing into the bundle) and fails naming the whole
  chain if any reached module imports `server-only`. Today that is roughly
  four hundred and fifty client files and four thousand edges.

### The wider family

The same shape, older:

- `tests/no-admin-gating.test.mjs`: every page under `src/app/(app)/admin`
  sits inside one of the four gated route trees (`(admin-only)`, `courses`,
  `admissions`, `membership`), and each tree's layout still calls its gate. A
  page dropped straight into the admin directory fails.
- `tests/pages-ask-who-is-calling.test.mjs`: a server page or layout whose
  render can read with the Admin SDK asks who is calling in the same file,
  before its first read. Next does not render a layout again on every
  navigation, and a layout does not decide whether the segments below it
  render, so a gate that sits only in a layout above a page is not the
  page's gate. The guard walks every `page.tsx` and `layout.tsx` under
  `src/app`, follows each server file's imports through every module that is
  not `"use client"` to find the ones that reach the Admin SDK, and reads
  each one's component with the compiler's parser: a gate in `GATES`,
  awaited at the top level of the body, comes before the first read and the
  first return. A gate on one branch, in a `try`, a `catch` or a callback,
  called without `await`, or awaited beside a read in one `Promise.all` does
  not count, and a call through a namespace import of a repository module is
  a read. The trees come from the layouts: every page beneath a layout with a
  gate asks that gate, or one `IMPLIES` says asks as much, and a layout whose
  gate is only the session and that refuses more inline (the authed shell's
  "an approved account") has that question written down. A page that asks
  less is in `ASKS_LESS` with the reason (it reads only the caller's own rows,
  or refuses by the caller's own place after its gate). The pages that are
  open on purpose (the public site, the pages a signed or random token opens,
  the pages a printed code lands on, the anonymous forms) are in `OPEN` with
  the reason. Every list is checked both ways, each gate's own body is held to
  the exact predicate it claims, and an import the walk cannot follow fails.
- `tests/impersonation-guard.test.mjs`: every mutating route under the
  guarded API trees calls `assertNotImpersonating()` at its top. `MUST_GUARD`
  lists the routes with the reason each is high-trust; a new mutating route
  in a guarded tree fails until it calls the guard or lands in `ALLOWLIST`
  with a reason.
- `tests/courses-draft-reads.test.mjs`: only the files in `ALLOWED` touch
  `courses` or `courseRuns` client-direct, read or write, each with the gate
  it sits behind.
- `tests/e2e-no-privilege-grants.test.mjs` and
  `tests/funnel-harness-guards.test.mjs`: the two end-to-end harnesses can
  never be aimed at production, never grant a role or permission, and only
  address the Firestore collections on their own declared lists.
- `tests/notification-classification.test.mjs`: every send in `src` declares
  which of the three notification classes it belongs to. The scanner walks the
  tree for calls to `sendEmail`, the two push mirrors and every named wrapper
  (`sendRsvpEmail`, `notifyWorksheetEvent`, the admission wrappers, the week's email,
  and the rest, enumerated rather than remembered); `REGISTRY` maps each
  `file#symbol` to `grid` with its row, `transactional`, or `notice`, with a
  written reason. Both directions, and the class is read out of the source
  rather than believed: a `grid` entry's file (or the file its `via` names,
  for a sender that delegates) must reference one of the five markers that
  resolve a row, a file whose entries are all `transactional` must reference
  none of them, and a `notice` entry must call one of the lane's two doors. The
  matching negative for `notice` is per FILE and not per entry, because two
  files genuinely carry both lanes (`courseFacilitatorEmails.ts`, and the run
  composer route, whose body flag chooses between an opt-outable announcement
  and a notice): a file whose entries are ALL notice must reference no marker at
  all, and a mixed file is registered once per lane instead.
  Each entry also pins `calls`, how many times that file calls
  that symbol, so a second send dropped into a file the registry already names
  fails instead of folding into the entry above it. The markers are themselves
  checked to reach `resolveRow`, so a sixth way of reading a preference cannot
  appear that compares a stored value to `false` by hand; `TRACKED`, the
  scanner's whole reach, is checked against the tree in both directions, so an
  exported wrapper with callers that nobody added to it fails rather than
  removing its call sites from the registry; and the scanner's own regex is
  exercised on synthetic call sites, definitions, comments and property
  accesses so a guard that had quietly stopped matching would fail rather than
  pass.
- `tests/route-framing-headers.test.mjs`: no source file sets a response's
  `Content-Length`, `Content-Encoding` or `Transfer-Encoding`. The server
  frames a response and Next.js drops those three from what a route returns,
  so a route that sets one states something no browser is told. Every mention
  of one of the three in code is held to a read off a request: a key of a
  headers object, `set` or `append` with its arguments on any line, a pair in
  an array, a pattern and a name kept in a constant all fail. A file that
  names one is parsed with the TypeScript compiler, so a comment may name
  them and nothing inside a string can hide the code after it.
- `tests/pwa-offline-assets.test.mjs`: the service worker's write-nothing
  contract.
- `tests/event-location-disclosure.test.mjs`: an event's exact location
  reaches a person only through `src/lib/events/location.ts`, and only when
  they hold a confirmed place. The helper is executed (a hidden location with
  an empty public label yields a placeholder, never the exact text), the RSVP,
  approve, cancel, broadcast and update routes are executed with the real
  templates rendered to HTML, and every file under `src` that touches the
  three location fields is registered in `SITES` with a role and a reason,
  both directions: a renderer imports the helper and reads none of the fields
  raw, a relay may pass them along but may not branch on `locationHidden`,
  a template takes a finished line, and exactly one file branches.
- `tests/event-visibility-readers.test.mjs`: who an event is for is read in
  one place, `src/lib/events/reach.ts`. The helper is executed (missing reads
  as "members", any value that is none of the three as "chosen", so an event
  nobody can tell the audience of is listed and announced nowhere), every
  `.ts` and `.tsx` under `src` is read for a comparison of a `visibility`
  outside it (a task's and a worksheet question's are registered with what
  they are, and held to comparing none of an event's values), every file
  that imports the helper is registered with what it asks, both directions,
  and the rules' read branch is held to the same two decisions.
  `tests/event-chosen-people.test.mjs` runs the routes and pages of an event
  for chosen people as every kind of caller against a real term.
- `tests/missed-events.test.mjs`, its last block: whether somebody missed
  the last two events they had a place at is an admin's alone and reads no
  survey. Every file under `src` that imports `src/lib/events/missedEvents.ts`
  is listed and held to the admin check it sits behind, and the module's own
  imports are walked, however deep, for survey code. And because the count
  trusts that nothing writes to a confirmed sign-up after its event starts
  unless the place itself changed, every file that names the sign-ups
  collection is registered with what it writes and what that does to the
  count, both directions.
- `tests/event-check-ins.test.mjs`, its last block: every write of a
  check-in says which way the person came in. It walks every call of
  `recordCheckIn` under `src` and holds each one's `how` to a registered
  expression with the reason it is that person's own way, both directions,
  and the writer itself refuses the old catch-all `qr`, which once recorded
  every self check-in as a scan of the door code whichever way it came.
- `tests/event-rsvp-identity.test.mjs`: the public RSVP route executed as a
  guest, a member, a pending and a rejected account. A signed-out submission
  is answered identically whether or not the address already holds an RSVP,
  files nothing on a duplicate and mails the address instead; a member's
  submission is keyed on the account, so a guest row under their address
  blocks nothing; a decided row is never reset. The tree half:
  `EMAIL_KEYED_DOCS` lists every document id under `src` built from an
  address with the reason a caller cannot turn it into a question, and
  `HASHING_ROUTES` every route handler that hashes anything with what it
  hashes, both checked in both directions with per-file counts.
- `tests/public-client-props.test.mjs`: no Server Component an anonymous
  visitor can render hands a whole document to a client component, because
  React serialises every prop a client component receives into the page's
  HTML whether or not the component renders it. It walks every page and
  layout outside `(app)` and `api`, then every Server Component they reach,
  and fails on a client-component attribute whose value is an identifier the
  file declares as a document (a `…Doc` annotation or an `await get…()`),
  unless the site is in `ALLOWED` with the reason the whole document is
  public.
- `scripts/rules-tests/tests/users-profile-self-edit.test.mjs` with
  `tests/profile-study-changes.test.mjs`: a client WRITE versus the rule that
  judges it. A member can correct their own degree and graduation on
  `/profile`, and a change from one answer to another has to add one entry to
  `studyChanges` on their document saying what the answer was, which the
  admin's page for that person shows. The form's write is built by one plain
  function, `studyWrite` in `src/features/profile/studyChange.ts`. The rules
  suite loads that function from source, runs it, and sends what it returns
  through the users rule as a member, so the saves that must go through are
  never a copy of the form's; the writes that must be refused (a change with
  no entry, an entry that misstates what the document said, an earlier entry
  removed or rewritten, an entry with a time that is not the server's) are
  written by hand, because no code builds them. The plainest case is the one
  that matters most: an account from before the record existed, with no such
  field, saves everything it could save before. The unit file holds the same
  function as a table of what is written in each case, compares the cap and
  the key pattern in `firestore.rules` with the constants the form reads, and
  lists every file under `src` that names the field with what it does with
  it, both ways, so a second reader of the entries cannot appear unlisted.
  The same pair holds what a degree IS to one reading. The rule decides
  whether a save changed somebody's degree by reading `subject` where it is
  text with something in it and the older `course` otherwise, and `degreeOf`
  in the form's module reads it the same way for every page that shows a
  degree, searches by it or fills a box with it. `tests/lib/storedDegrees.mjs`
  is one table of stored profiles with the degree each holds: the unit file
  runs it through the function and the rules suite through the rule. The unit
  file also lists, both ways, every file that reads a property called
  `course`, every caller of the function and every file that reads `subject`
  straight off a profile, so a second reading cannot appear unlisted. And the
  rule holds the three fields to text, or nothing, in whatever an account
  writes to its own document, on a create and on an update.
- `scripts/rules-tests/tests/course-placements-told.test.mjs`: a page rule
  versus the database rule that mirrors it. A placement an admin makes is
  shown to nobody but an admin until Publish has told its owner: the pages
  ask `placementIsTold` (`src/lib/firestore/courseEnrolments.ts`), and
  `firestore.rules` asks `isToldPlacement` before a person reads their own
  `courseEnrolments` row or writes `courseProgress`. The suite loads the
  pages' function from source and runs it and the rules over a hundred
  stored rows (every role, self-enrolled flag and Publish stamp that is
  absent, null, the right type or the wrong one, each read back through the
  SDK as a route reads it), and fails on any row the two answer differently,
  whichever side moved.
- `tests/authority-at-use.test.mjs`: being named on a document is not a
  standing grant. A dozen documents carry an array of uids that decides what
  the people in it may do (a run's `trackLeadUids`, a round's `reviewerUids`,
  a circulation's `staffUids`, a worksheet's `authorUid`), each written behind
  a bar that is asked again when the authority is used. It lives once, in
  `src/lib/firebase/eligibility.ts`, keyed by `collection.field`, with the
  appointment site named per entry; `isNamedWithStanding` asks both halves at
  once and an approved-account floor is applied centrally so a bar written as
  a bare permission test cannot admit a rejected account. The guard walks
  every `.ts` and `.tsx` under `src` for the raw comparison in six shapes
  (`.includes`, `.indexOf`, `===`, the reversed `===`, `array-contains`, and
  a `some`/`find`/`filter` predicate), reading source with comments and
  TypeScript casts stripped so a gate split over four lines still reads as
  one. A hit that is not the helper fails unless `RAW_SITES` says it is a
  client component or not a gate, with a per-file per-field count and a
  reason; an entry may carry `provedBy`, a literal the file must still
  contain, which turns "covered elsewhere in this file" into an assertion.
  Both directions there, and both between the registry and the tree: an
  authority named at a call site must exist (a typo otherwise throws on the
  branch nobody exercises) and an authority nobody calls fails as dead policy.
  Then it executes: the whole persona matrix is written out cell by cell, and
  each bar is checked against the bar its APPOINTMENT applies, by running the
  real `isEligibleAdmissionsReviewer` and `canCirculateWorksheet` and by
  pinning the two roles routes' `ELIGIBLE_ROLES` literal and
  `isLibraryUser()` in `firestore.rules`. The scanner's own patterns are
  exercised on synthetic gates and near-misses, so one that had quietly
  stopped matching fails rather than passes.

  The same file carries the two neighbours of the class. A PERMISSIONS KEY
  carries the same floor as a name on a document, in the nine `can*`
  helpers in `lib/firestore/users.ts`, every one of them executed here against
  every persona, and no route handler or server page may read a raw
  `permissions.<key>` beside them. And the RULES say the
  same sentence, because the browser can read
  the document directly: every helper in `firestore.rules` whose body tests
  `request.auth.uid` against a document field is found by a brace-matched walk
  of the file and must carry a role test, with `NOT_APPOINTMENTS` naming the
  ownership scalars that are excused and why. Both lists are checked in both
  directions.

  The two halves are proved together rather than separately: flipping a rules
  helper changes what `scripts/rules-tests/tests/client-queries.registry.mjs`
  answers for the `pending` persona, so each registry outcome that moves has
  to be written down as a decision.
- `tests/send-recipient-scope.test.mjs`: who the server contacts is the
  server's decision, never a list the caller wrote. A uid array the caller
  writes on a document (a comment's `mentions`, the reviewer arrays on a
  task's subtasks) is filtered against the task's roster before anything is
  sent. The rule lives once, in `src/lib/tasks/recipientScope.ts`: a task
  notification reaches `completerUids ∪ reviewerUids` and nobody else, which is
  the pool every picker in the product offers. The guard executes the
  chokepoint and the three task send routes that read such a list, as a member
  and as a pending account, and
  walks every file under `src/app/api` and `src/lib` that can send for every
  recipient it names, in five shapes: a member read, a
  destructured one, one off a call result, a recipient the REQUEST names
  singularly (`body.uid`), and a list the file assembles for itself.
  `RECIPIENT_SOURCES` says where each
  one comes from: a `gate` on the caller, a server-written `roster`, a
  `caller`-written value with the literal that scopes it, a `derived` value
  naming its source, a `record` of who acted, or a list `assembled` here, which
  must have a registered source in its own file or a written reason why the
  scan cannot see one. Both directions, per-file per-name counts, and the
  claims that a value reaches no recipient are checked against the lines that
  mention it rather than believed. The doors it scans for are shared with the
  classification guard (`tests/lib/sendDoors.mjs`).
- `tests/deadlines-enforced.test.mjs`: a deadline somebody is told about is
  enforced by the write it bounds. The guard asks the tree two questions. Every deadline-shaped
  field in the `src/lib/firestore` normalisers is registered with who it binds,
  where they are told, and either where it is refused past or, in writing, why
  nothing refuses (a task due date is a nudge between colleagues; a scheduler
  lease binds no person). And every function that COMPUTES a deadline has each
  of its call sites classified as telling, enforcing or deriving, both
  directions against the tree, with the sentence that closes the class: a
  predicate with a `tells` site and no `enforces` site fails. Then it executes the boundary, the
  draft save either side of it, and the later-stage submit one millisecond
  either side of the deadline.
- `tests/public-write-gating.test.mjs`: an endpoint a stranger can drive to a
  side effect is gated like one. The guard decides, per
  exported handler under `src/app/api`, whether an anonymous caller reaches its
  body, and the word that matters is TOP LEVEL: a handler that refuses a
  missing session only inside a branch is still reached by an anonymous
  caller, so a check that asked whether the file
  mentions a session at all would call it gated. Nor is a refusal that holds
  only when something else is missing too (the self check-in's
  `!parsed.token && !user`): a conjunction refuses everybody with no session
  only when every part of it does, so that handler is read as reached
  through what a stranger brings. `PUBLIC_HANDLERS` then
  answers for each one what it does and what gates it, both directions, and
  applies the rule: a handler that SENDS to a caller-chosen address carries a
  rate limit and either a captcha or a per-address cooldown; one that WRITES
  carries a rate limit or a credential the caller presented; one reached
  through something brought in place of a session names the credential that
  checks it. Every literal named is checked against the file. The runtime
  half, `scripts/e2e/tests/public-write-gating.test.mjs`, asks a deployed
  backend the question a source scan cannot: whether the secret behind the gate
  is actually provisioned there.
- `tests/gate-before-data.test.mjs`: a route proves who is calling before it
  reads or writes anything. The guard reads every exported handler under `src/app/api` in call
  order and requires the first recognised gate (`GATES`: the session helpers,
  the applicant and staff gates, a signed-token verify, reCAPTCHA, a
  constant-time secret compare, or the SDK's `verifyIdToken`) to come before
  the first Firestore touch. A helper defined in the same file is read the
  same way at the point it is called, so a gate inside `requireEnroller()` or
  `keyAccepted()` counts where the wrapper is called and a read inside one is
  a touch where it is called. Everything imported from the repository that
  runs before the gate must be in `PURE`, and the claim is checked against the
  function's own body; a package import is not classified because it cannot
  reach this app's Firestore without the handle. When the gate is a session
  gate, the handler's top-level refusal of a missing session must precede the
  first touch as well. `PUBLIC` lists the handlers with no gate before their
  first touch, each with its reason and the literal that stands in for the
  gate (a throttle, a signed token verified inside a helper, a read that only
  ever returns published documents), and `TOUCHES_BEFORE_GATE` the handlers
  that touch Firestore ahead of their gate on purpose, through a helper, with
  the touch named. Every list is checked both ways and the scanner's
  reading is exercised on synthetic handlers. It shares its reading of a route
  file with the public-write guard through `tests/lib/routeScan.mjs`.
- `tests/response-projection.test.mjs`: no whole document reaches a response
  without a projection that names its reader. A normaliser produces the shape
  the server works with, every field typed. The guard reads every
  `NextResponse.json(...)` under `src/app/api` as a value or as an object
  literal's values, and a value is raw when it is `.data()`, a normaliser
  call, a `.map` whose callback produces one of those (the callback's RETURN is
  what is read, so an inline hand-picked object is a projection and a spread
  of the document is not), an identifier bound to any of those in the
  enclosing function (the binding's whole expression, with the last `.map` in
  the chain deciding), a spread of one, or a ternary with such a branch. A raw
  value must pass through a name in `PROJECTIONS`, the registry of projection
  functions with the persona each serves and what it withholds, or sit in
  `ALLOWED` with the reason the whole document is the right answer for that
  persona (one entry today: the course page editor echoing the page its author
  just saved). Both directions on both lists, the projection's module is
  checked against every route that imports it, and a reverse walk over
  `src/lib` and `src/features` requires every export named like a projection
  to be in `PROJECTIONS` or in `PROJECTIONS_ELSEWHERE` with where it is
  applied instead. Its scope is the route file: it does not follow a document
  through a helper in another module, and a single field is not a document.
- `scripts/e2e/tests/security-headers.test.mjs`: the response headers
  `next.config.ts` declares are what a running server sends. A declaration is
  not a header until it is on the wire (a `source` that does not match, a
  later rule overriding an earlier one, a platform stripping one), so the
  battery asks a real build, on the home page, the sign-in page, a protected
  redirect, an API refusal, the service worker and the offline page, and reads
  what came back: `Strict-Transport-Security` for two years with subdomains,
  `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`,
  a `Permissions-Policy` with camera, microphone, geolocation, payment and USB
  off, `X-Content-Type-Options: nosniff`, and a
  `Content-Security-Policy-Report-Only` whose `script-src` carries no
  `'unsafe-inline'`. The service worker's own no-store rule and the offline page's
  no-cache rule are asserted to survive the global rule. Registered in
  `AUTH_BATTERIES` with an empty `drives`, because it proves headers and not
  handlers.
- `tests/persona-route-gates.test.mjs` and
  `scripts/e2e/tests/persona-route-gates.test.mjs`, with the answer key in
  `tests/persona-route-gates.registry.mjs`: what every route and page answers
  every persona. The class is "the
  gate's answer to persona X is not what the model says", and a source guard
  can read the order of a handler's calls but never its answer. So the
  question is asked by request, of every route under `src/app/api` and every
  page under `src/app/(app)`, as every persona (`anonymous`, `pending`,
  `rejected`, `member`, non-SU `committee`, `suCommittee`, `admin`, a
  plain member holding each `permissions` key, three who hold a role on a
  programme, `lead`, `facilitator` and `participant`, two who hold a role
  on an event, `eventAuthor` and `eventCollaborator`, and `invitee`, on an
  event's list of the people invited to it), with ids that address nothing
  and empty bodies so the answer is the gate's or the first validation's, and
  each cell is held to the registry: a status per persona, a redirect target
  per persona for a page, the allowed top-level fields for a 2xx, and a reason
  per entry. Ids that address nothing prove who a route refuses outright and
  never whether a programme's lead can reach another programme's records, so a
  second pass asks the course hub (every route under `/api/courses` and
  `/api/surveys`, the routes and pages under a programme on an application
  form, and every page under `/learn`, walked from the address by `isHubKey`)
  about records: `scripts/e2e/lib/personaWorld.mjs` writes two programmes to
  the same emulator, each with a running run, two groups, three published
  weeks, a survey sent to the people holding a place and an open ask to
  facilitate. THEIRS is led by the `lead`
  persona (SU-recognised committee, the bar a lead stands behind), with the
  `facilitator` facilitating its first group and holding a place in it, as
  this term's facilitators do, and the `participant` in its second; ANOTHER
  has the same shapes, led and staffed by accounts that are none of the
  personas. Every persona asks every hub key with a segment the world fills
  (`asksBothSets`) with each programme's ids, and the registry's
  `REAL_ROUTES` and `REAL_PAGES` say what each gets with each, every cell with
  its reason: `theirs` names the three role personas, and everybody else's
  cell on THEIRS is their `another` cell, because the two programmes are
  mirrors in every field a gate reads. The same world writes two events, and
  every route and page whose code asks the sign-ups rule
  (`src/lib/events/signupAccess.ts`) or who runs an event's list
  (`src/lib/events/invitationAccess.ts`; found from the code, both ways, so a
  new reader or decider of an event's requests or its list is asked the day it
  lands) is asked about both: THEIRS written by `eventAuthor` (a member
  holding draftEvent) and helped by `eventCollaborator` (committee the SU does
  not recognise), ANOTHER by accounts that are none of the personas, each with
  a request waiting for a decision, and each for chosen people, its list
  naming its asker and, on THEIRS, `invitee`. Those columns say
  `world: "event"`, and their `theirs` names the two event roles; no column
  names the invitee, since being invited is no role on any of them. A
  mutating route is sent an empty body, so a gate that admits somebody stops
  at the first validation; a cell where
  nothing would stop it (a route that takes no body, or reads an empty one as
  a choice) is marked `ACTS` with what it would do, and is not sent, so no
  write lands. A route that checks its body first answers 400 to everybody
  signed in on both programmes, and its gate is not reached, unless its
  columns carry a whole `realDrive.body`: then every cell is a refusal or
  `ACTS`, so the body reaches only somebody refused (the lead-gated week
  routes are asked that way, and so are twenty four where a facilitator
  could reach another group's records, a lead another programme's, a
  participant another programme's run, or anybody an ask or a survey meant for
  somebody else). A page
  that draws a calm "not here" in place of itself (`STATES`) is read for those
  words, because the refusal and the page are both a 200. How a cell is read
  (a key's path, a redirect put back into key shape, the calm states, an
  outcome held to its expectation) is a module of its own,
  `scripts/e2e/lib/personaCells.mjs`, held offline to those rules, so a
  refusal whose words change fails under `npm test` instead of reading as an
  open page, and a state is spelled with words only its refusal draws: never a
  boundary's or a layout's, which every page beneath them carries (the first
  recording read the not-found page's heading as a refusal on every page).
  The world's teardown deletes every document it wrote, reads every path
  again, and the run fails if anything is left. The design
  decision, written up in `scripts/e2e/lib/personas.mjs`
  and in "Safety properties" in `scripts/e2e/README.md`: the harness's rule
  that it never grants a role above `pending` on a real project stays
  literally true, because the elevated personas exist only in a Firestore
  emulator that `scripts/e2e/run.mjs` starts for the run, behind a second copy
  of the build on `:3101`; their Auth accounts are bare harness
  accounts with no document. That is also what makes it safe to drive every
  mutating route as an admin: what it mutates is the emulator. The fence guard
  admits exactly two modules on those terms, the personas and their world,
  executes each one's refusal with the emulator variable unset and pointed
  off-loopback, reads both to check that every exported function asserts the
  emulator first (the world takes the assertion from the persona module rather
  than defining its own), and holds the world to a declared list of its own
  collections while every other harness file keeps the original three. The
  offline half runs under `npm test` with no build: the tree and the registry
  are checked against each other in both directions, every entry for a
  persona that is not one, a status that is not one, a page outcome naming no
  redirect, a 2xx with no `fields`, and an anonymous 2xx with no written
  `public` reason, so a new route or page fails on arrival until somebody
  writes down what every persona gets; and the second pass's columns are held
  to the tree in both directions too, so a new course hub route or page fails
  until somebody writes down what every persona gets about a programme they
  lead, staff or hold a place on, and about another one. The runtime half
  runs in local mode only (there is no emulator behind
  a deployed backend), is required in CI, and can record what it observed
  (`E2E_PERSONA_RECORD`) so a wholesale change is re-keyed as a diff read as
  decisions.
- `tests/lib/stripSource.mjs`, proved by the guards that use it: reading a
  TypeScript file as code is done once, by a tokeniser, rather than by four
  regexes per guard. The four-regex version desyncs on a trailing comment with
  an apostrophe in it: `// don't` survives the whole-line rule and the
  single-quote pass then swallows everything to the next apostrophe, which a
  scanner reports as nothing to see rather than as a failure. `assertReadable`
  is the standing
  answer to the cases a tokeniser still cannot parse: a caller asks whether the
  result is plausible for its input, and a collapse fails loudly.
- `tests/lib/outputGuard.mjs`, loaded into every `npm test` process by the
  `--import` flag on the test script and proved by
  `tests/output-lines.test.mjs`: no test process may print a line over 20 KB.
  The loader turns every module under test into a `data:` URL, so a stack
  frame printed by code under test carries a whole module graph and one line
  runs to 440 KB, which GitHub's runner handles a line at a time and stalls
  on for minutes. A test that drives a
  failure path the code is expected to log mutes that method for its own
  duration with `t.mock.method(console, "error", () => {})` (or `"warn"`); the
  CI job keeps its `cut` as the backstop.
- `tests/public-tree.test.mjs`: everything tracked is public, so the tree
  carries no identifier of a live environment beyond the few that
  configuration has to name, nothing shaped like a credential, no address
  that is neither on a reserved domain nor listed with what it is, and none
  of the working labels of a review. It also holds that nothing git ignores
  is tracked, and that the root holds only the listed documents and dot
  folders. It walks every tracked file, and each of its lists is checked in
  both directions.
- `tests/clock-times-printed.test.mjs`: a time of day is printed in the
  house's clock ("6pm", "Mondays 6pm to 8pm"), never as the stored "18:00".
  It reads every file under `src` with the compiler's parser and fails on
  `startTimeLocal` or `endTimeLocal` put straight into a template literal,
  JSX text, a concatenation or an attribute somebody reads, unless `ALLOWED`
  lists the place with how often and why nobody reads it as a time (a sort
  key, an id, a stored label compared byte for byte). Both directions, and
  the formatter and the scanner are executed.
- `tests/clock-time-bounds.test.mjs`, with `tests/lib/workCost.mjs` and its
  reader `tests/lib/clockReadings.mjs`: no unit test holds work to how long
  the clock ran, because a busy machine stretches the clock without limit
  and a bound on it fails now and then with nothing wrong. A test that says
  "this is quick" costs the work with `costOf` and holds it with
  `assertCostUnder`, which fails only when both the CPU time and the clock
  are over the ceiling. Where a slower core could reach the ceiling, the
  time box also costs the work on a tenth of its input and
  `assertCostInStep` fails only when the work is over the ceiling AND
  either grew from the tenth by more than a written multiple, which no core
  changes, or cost more than half the ceiling on the tenth alone, which is a
  cost that does not grow with the input (an honest reader's tenth is a
  small part of its whole). The
  guard reads every unit test file with the compiler's parser, the clock
  under whatever name it was imported or taken out as, and lists both ways:
  where the clock's run is measured (the helper only), every comparison of a
  measured time either way round (ceilings and floors), every read of CPU
  time, every ceiling a slower core multiplies with what its work costs,
  every wall-clock limit a test can fail by with what load alone would need
  to reach it (the time box's two limits are plain wall clocks), and every
  reading it cannot account for. A ceiling or a multiple must be a number
  written in the file, the ceiling at least 50 ms and the multiple at most 30.
- `tests/member-conduct-flag.test.mjs` holds who reaches a flag.
  `FLAG_READERS` lists, both ways and each with a reason, every file under
  `src` that names the collection (as a string or a constant), imports a
  constant holding its name under any name, imports anything of the flags'
  own module, or names a flag projection, route, opening writer or screen;
  each sits in the admin area or is the account deletion or the record of
  openings. A file that reaches the collection must be listed as an opening
  (and call an opening writer), a write or the account deletion; anything
  else that reads a stored record into flags fails. `FLAG_HANDLERS` lists
  every mutating handler under the flag routes, and any elsewhere that
  reaches the collection, in every export form Next accepts, as a write or
  an opening; every write may build no answer but an error or `{ ok, id }`
  and return nothing else, writes only the flags document, and never an
  account document. It also runs every route as signed out, a member, the
  person the flag is about, a facilitator, a reviewer, a lead, committee with
  and without SU recognition, a membership holder, a course drafter, a
  pending account, an admin on their own record and a view-as session, and
  holds each opening to being recorded before the answer it is for. The
  marker an intake's standing lead is shown (never a reviewer) where an admin
  decides an application alone adds four kinds of file, each allowed only at the exact paths in
  `MARKER_PLACES`: the marker function's own file (one record read by id,
  one exported function, run for every kind of record to answer one
  boolean), the files that call it (each held in order to recording a
  showing before any answer that carries the marker), the deciding writers
  (each asks inside its transaction, after `canDecide` and after the
  application is found to be there and sent, before any write, and answers
  only through the recorded refusal) and the two POSTs. No file of the
  combined form's review asks it. `tests/intake-admin-first.test.mjs` runs
  the routes as the lead, a reviewer, an admin and everybody else, and holds
  that an account with no sent application of the intake answers exactly as
  one with no flag. `tests/get-handlers-readonly.test.mjs` names every writer
  of the record of openings, so a GET that called one fails. An admin's flag
  column beside a course's lists (an intake's All applications and People)
  admits the two screens leads see too at the exact paths in `COLUMN_PLACES`,
  as screens only; each list route is held in order to working its list out
  on the server, reading those people's flags, recording one opening naming
  exactly those answered, then answering. `tests/admin-flag-columns.test.mjs`
  runs both routes as every kind of caller and draws the two screens for a
  lead and for an admin. The write that flags several people of a finished
  course at once is the one write listed in `COUNT_ANSWERS`, whose answer may
  be `{ ok: true, added, notAdded }` in place of `{ ok, id }`, or beside its
  error, when a press stops part way, how many people it dealt with first
  (`{ error, done }`, `done` by that name alone), and nothing more.
- `tests/full-name-readers.test.mjs` holds who reads a full name: every file
  under `src` that names the `fullName` field, a staff name or a function
  that returns one is listed with who reads it (the rule itself, a shape, the
  person's own, the committee, a scrub, or another thing that is also called
  `fullName`), both ways. A committee entry names its gate as text the file
  must contain, or the files that import it, each itself behind the gate; an
  `other` entry may not read an account's full name. Its last section lists
  every file that takes names out of words before they leave the site, with
  where its names come from, so a scrub that does not know the full name
  fails as surely as a screen that shows it. The rule it stands beside is run
  as every kind of viewer in `tests/names-rule.test.mjs`, because the privacy
  policy says only the committee sees a full name.
- `tests/claude-output-readers.test.mjs` holds who reads what Claude says
  about a week's work: every file under `src` that addresses
  `courseWeekReviews` (the record, the review's store, the two deletions), and
  every file outside the review's own library that reaches it, each with why
  it may, both ways; the review's loaders called only by its admin-only page
  and route, and no browser file reaching its server code. It also fails when
  the notes kept about a person reach a review, or a weekly note's drafts,
  because the privacy policy says Claude's grades are never kept on
  anybody's record and what Claude returns is seen by admins only. An
  explainer reads one theme for the admin's form and nothing else: the guard
  holds the explainers' record and every reader of it (the tickets, the
  overview, the week's email, the week's page) off the review. Its second
  half holds the same for Claude's end-of-week drafts (`courseNoteDrafts`):
  the files that address them and that reach them, both ways, their loader
  handing a draft to an admin and never the programme's lead, their presses
  refusing everybody but an admin first, and a draft reaching a person's
  notes only through the notes' own store when an admin saves it.
- `tests/answers-markup-boundary.test.mjs` keeps an applicant's answer out of
  HTML and out of maths. Every file under `src/lib/answers` and
  `src/components/answers` is read, `.js` and `.jsx` included, and one sets
  markup from a string (`QuestionText.tsx`, a question's maths, KaTeX's own
  MathML made on the server), once, from a maths segment; the compiler's parser
  looks for every name markup is set under, as a property, a key, an
  attribute or a string. In every file that deals in segments, nothing is cast
  to `never`, `any` or `unknown`, no cast is cast again, and no `html` is
  handed a cast. Across `src` only the `server-only` maths module imports
  `katex`. `MATHS_READERS` lists every file that reaches the maths module in
  any form, with what text it hands it, both ways; none exports what it took
  from it, and none reaches the answer renderer. The answer renderer, and
  every file that imports it, never reach the maths module however deep. Each
  check is also run over made-up sources that break it.

### Settings that are not files

Some settings the site depends on are not files, so a check of the tree cannot
see them: an API key's restrictions, the sign-in providers a project has
switched on, and the rule that says which checks a branch requires. Each
has the same two layers. The expectation is a registry inside the script that
checks it, with a reason per entry; an offline guard ties the registry to the
code; and the script compares the live setting with the registry.

- `scripts/check-api-key-restrictions.mjs`: each project's web API key is
  restricted to exactly the services the client calls, and the project's
  default key, which Firebase writes into its email links whether or not the
  site uses it, is registered and exists. Needs a cloud identity, so it runs
  in the end-to-end workflow, and by hand against any other project.
- `scripts/check-auth-providers.mjs`, with `tests/auth-providers.test.mjs`:
  each project has switched on exactly the sign-in providers the code calls.
  The offline half reads every import from `firebase/auth` under `src` and
  requires each to be classified, in both directions. The live half needs NO
  credential: it attempts a sign-in that cannot succeed and reads the refusal
  (a provider that is on refuses the credential, one that is off refuses the
  operation), so it can run against every project. `--admin` reads the configuration
  itself and adds anonymous, phone and email-link sign-in.
- `scripts/check-branch-rules.mjs`, with `tests/branch-rules.test.mjs`: `main`
  and `dev` require what `BRANCH_RULES` declares. The offline half requires
  every declared check to be the exact name of a job in `.github/workflows`,
  because a required check whose job was renamed never reports and every pull
  request then waits on it for ever. The live half reads the rulesets, which
  are public. A rule is changed by a pull request to that file and then
  applied with `--apply`.

`.github/workflows/config-drift.yml` runs the three credential-free ones (sign-in providers, branch rules and
whether search engines are told to list production and not staging, in
`scripts/check-robots-header.mjs`) on a
schedule. A failure there, like a failed nightly, opens an issue
(`scripts/ci/alert-issue.mjs`, held by `tests/ci-alert-issue.test.mjs`, which
also fails a scheduled workflow that reports to nobody).

Three smaller guards hold the rest of the pipeline's configuration:
`tests/ci-e2e-result.test.mjs` (the required end-to-end check, below),
`tests/static-analysis-config.test.mjs` (CodeQL skips test directories and
nothing else) and `tests/dependabot-config.test.mjs` (a dependency held back
from a major version says why and what lifts the hold).

### What waits for the next privacy policy version

The privacy policy is not written step by step. A change that newly stores
something about a person, lets somebody new read it, or sends it somewhere
adds an entry to a list kept outside this repository (what is stored, who
reads it, how long it is kept, where it goes), and an entry to
`tests/policy-awaiting.registry.mjs` whose id (`PL-` and three digits) names
it. Before a promotion the next version is written from that list in one
pass. The registry holds ids, files, names and labels, never a word of what is
stored.

`tests/policy-awaiting.test.mjs` holds it:

- **The policy test's walks.** A walk of `tests/privacy-policy.test.mjs` that
  holds files to a list hands what it found to `assertExactlyTheseFiles` (a
  list with a reason per file) or `assertWalkFinds` (a list compared
  directly). Both read the registry by the walk's own description: an entry
  holds a file `{ file, walk }` for one walk, a file a walk finds on none of
  its lists passes only when it is held for that walk, a file on the walk's
  list and held for it fails, and so does a held file the walk no longer
  finds. With nothing held, each walk is exactly as strict as before. A walk
  that holds a property every file it finds must have (every route that
  reaches the access-requirements answer logs the opening, for example) takes
  no entry and is on `STRICT_WALKS` with why. The guard reads the policy
  test's own source (`tests/lib/policyWalks.mjs`), so a walk written either
  way that is neither fails. Pins of the code (an `assert.match` on one
  file's text) take no entry either: change one on purpose, with "CHANGED ON
  PURPOSE" and the entry's id in its comment.
- **Every collection, every email, every outside service.** Every Firestore
  collection the code under `src` names (`tests/lib/collectionNames.mjs`),
  every kind and notice surface the email log can hold
  (`tests/lib/sendLogUnions.mjs`, read from the unions the log's writers
  take), and every outside host the code writes an address for and every
  package the site runs on (`tests/lib/outsideHosts.mjs`): each name is on
  exactly one list, the tree the guard starts from, an entry's `collections`,
  `emails` or `services`, or a list of things that hold or send nothing about
  a person, with why. Both ways. What a walk cannot read (a collection named
  at run time, a cast to a kind, an address taken from a setting or written
  only as a scheme) is listed with a reason (the collection calls with their
  count).
- **Pinned to the policy version.** Each of those trees has a digest pinned
  to the current version (read from `src/content/legal/privacy`), and the ids
  entered while it is current are kept beside it, in `PINNED`. Adding a name
  to a tree, dropping an entry or emptying the registry fails until the next
  version is written; a name the code drops goes on a list of its own.
- **Nothing that waits is promoted.** A pull request into `main` fails while
  the registry holds anything, and its failure says what the promoter does, in
  order: write the next version from the list; resolve each entry against its
  sentences (its files onto the lists of the walks they are held for, its
  names into their trees); record the ids as resolved by that version; start
  that version's empty set of ids and empty the registry; pin each tree's
  digest for it. The same file proves that the job that runs the unit suite
  runs on such a pull request and hands the suite `GITHUB_BASE_REF`.
- **The ids.** Each is `PL-` and three digits, unique and written on its own
  `id:` line; its files exist under `src` and are held for a walk the policy
  test has; its labels are `MUST_NAME` labels or test titles of the policy
  test; and no token shaped like an id in `tests`, `src` or `docs`, in any
  form, names an id the registry lacks. `PINNED`'s own record is the one
  place that walk leaves out (its ids, held by their form, are what a
  promotion keeps after emptying the registry), so after the promotion's steps
  only a pointer written anywhere else, such as a "CHANGED ON PURPOSE"
  comment, fails.

What it does not hold: a new field on a record that already exists, a new
reader that no walk of the policy test looks for, a new path in Storage, and
anything outside `src` but the site's packages. Nor do the email and host
walks see an email of a kind the log already has or one sent with no kind, a
push, new data sent to a service the site already uses, or the host of an
address built at run time. Those are held by each step's entry in the list and
by review.

To add an entry: write the step's entry in the list outside the repository
first (it is owed whether or not a test fails); add
`{ id, files, collections, emails, services, labels }` to `AWAITING` with the
next free id, and the id to the current version's `entered` in `PINNED`; put
in `files` each file a walk now finds on no list, as `{ file, walk }` with the
walk's description from its failure; put each new collection, kind or
surface, host or package that is about a person in its list (one that is not
goes on the list for things that hold nothing, with why; never into a tree);
put in `labels` the policy test's labels for the sentences the step meets;
then run the two files.

### The standing review

Before every promotion, a review pass is run over the API routes changed since
a given ref (for example `origin/main`), together with the unchanged routes
that import a changed helper. Each route is read against one checklist:
authentication before data, authorisation against the model with a live
re-check of any stored authority, IDOR, response leakage through a projection
that names its reader, write scope, secrets, oracles, ordering, and who a route
contacts. A finding one of the guards should have caught is still a finding,
and the review names that guard and says why it did not catch it. The pass is
run by hand from the branch about to be promoted; it is not part of `npm test`.

### What every registry and allowlist has in common

- It is written out in full, so it reads as a list of decisions and a
  deletion shows up as a diff.
- Every entry carries a written reason, and in most of the lists the test
  checks the reason is real text rather than a placeholder. The two
  exceptions are `MUST_GUARD` and `GATED_TREES`, whose reasons are printed in
  the failure message but not length-checked.
- Every list of sites is checked in both directions. A site with no entry
  fails; an entry with no site fails. A list that can only grow is a list
  nobody trusts. (`COLLECTION_WRAPPERS` in the index guard is the one
  exception: it names a helper, and only its reason is checked.)
- A site the scanner cannot read is reported, never skipped. Silence is the
  failure mode these tests exist to remove.
- An exception is written down and checked both ways too.
  `KNOWN_MISSING_INDEXES` in the index guard is the example: each entry is
  checked both ways, so declaring the index fails the test until the entry is
  deleted.

## Review detects, guards enforce

A review, or an incident, is how a new class of failure is found. It is not
how the class is kept out. When one turns up, the fix lands with a guard for
the class in the same pull request: the instance is fixed and the tree is
walked for every other instance, present and future. Fixing the instance
without the guard is the thing not to do, because the next instance arrives
with the next feature and nobody is reviewing for a class they have already
forgotten.

## Guards enumerate the tree

A test that covers only the bug you found is a regression test. It is worth
having, and the guards above each carry named regression cases. But it does
not change the odds, because it points at one file. A guard walks every
route, every query or every client file, so new work is covered without
anyone remembering that the guard exists. That is the difference between the
`ProfileForm` pin in the client-queries suite (one query, one clause) and the
scan around it (every client read in the repo, every persona).

## What every change runs

Locally before a pull request, and in CI on every pull request
(`.github/workflows/checks.yml`):

```sh
npx next typegen && npx tsc --noEmit
npm run lint            # 0 errors and 0 warnings
npm test                # the Node suites under tests/
cd scripts/rules-tests && npm test   # the emulator suite; Java required
npm run build           # a real production build
```

A lint warning fails the run: the script is `eslint --max-warnings 0`, and
the tree has none. A working copy with files a developer keeps modified
locally can report warnings of its own, which are that copy's and not the
tree's: check on a fresh clone before treating one as a regression.

The build is not optional and is not a formality. Next enforces the client
and server boundary only when it bundles, so a tree that is green on
everything else can still be undeployable.

Two local traps, neither of which exists in CI: a stale `.next/dev/types`
directory left by an old `next dev` session is included by `tsconfig.json`
and breaks `tsc` with route types that no longer exist; and a locally
modified file that has fallen behind a type it implements fails both `tsc`
and the build's type check. When the
main checkout is in that state, a detached `git worktree` with node_modules
copied in (`cp -Rc`, because Turbopack refuses a symlinked node_modules) is a
faithful stand-in for CI.

## Test as a member, never only as an admin

Admins take a different branch of nearly every rule in `firestore.rules`, and
that branch is resource-independent: it matches the whole collection whatever
the query's shape. So a surface tested only as an admin proves nothing about
what a member sees, by construction.
Every guard that executes a query runs it as every persona, and every manual
check of a member-facing surface is done through a member account or the
admin "view as" tool.

## End-to-end suite

The end-to-end suite is built to cover the surfaces that lose an intake or a
member if they break silently. Its coverage map
lists every uncovered surface with a reason and a trigger for when
it gets covered, and the intent is full coverage over time, in risk order. A
change to a covered surface updates its spec in the same pull request.

### Running it

```sh
npm install --no-save playwright && npx playwright install chromium   # once

npm run e2e:browser                     # every spec, against the deployed target
npm run e2e:browser -- --local          # against a server the run builds and starts
npm run e2e:browser -- --local --skip-build      # reuse the previous local build
npm run e2e:browser -- --spec applicant-funnel   # one spec, or several, comma-separated
node scripts/run-e2e.mjs --list         # what it can run

# against a loopback server that is ALREADY running (somebody else's --local
# run, or one started by hand). Nothing is built or started, and the reCAPTCHA
# stub still arms, because it keys off the origin rather than off the flag.
E2E_TARGET=http://127.0.0.1:3100 node scripts/run-e2e.mjs --spec applicant-funnel
```

`scripts/run-e2e.mjs` walks `scripts/e2e-fixtures/`, seeds each selected spec's
throwaway world on the target's project, drives the spec files in Chromium, tears
every fixture down in a `finally`, and exits non-zero unless the tests passed
AND every teardown manifest reads zero. Both facts, because a green suite that
left rows behind has polluted a shared environment. Prerequisites, the fence
around what it may touch and the hand-driven fixture CLI are in
`scripts/e2e/README.md`.

### What a run proves, and what it does not

- **Chromium only.** This repo has already shipped a Safari-only defect (a
  `<button>` whose inline background WebKit painted over), so a green run is a
  regression net and never a substitute for the manual Safari pass before `dev`
  goes to `main`. Google sign-in is not automatable at all, by design.
- **The reCAPTCHA-dependent legs run against a deployed target only through
  the harness bypass.** Google's real widget answers headless Chromium with an image
  challenge, which no spec may solve. Each spec declares those steps in
  `recaptchaDependentSteps`. With no bypass secret the runner accepts exactly
  that set as skipped, only against a deployed target, and only when the
  marker carries the shared `RECAPTCHA_SKIP_REASON`; any other skip is a
  shortfall and fails the run. With `E2E_RECAPTCHA_BYPASS_SECRET` set, the
  specs send the bypass header with a tokenless request and
  every step must run. Tokenless on the wire, not in the form: a form that
  refuses to post without a token (the RSVP form does) is handed a
  placeholder by the stub, which blanks it in the request body on its way out
  (`armRecaptcha` in `scripts/e2e/lib/browser.mjs`).
  The gate (`src/lib/recaptcha/bypass.ts`) grants only
  when the server holds the same variable, the header matches and the
  acting identity is a harness address; a token that is present is always
  verified with Google, and `tests/recaptcha-bypass.test.mjs` keeps the
  variable out of `apphosting.yaml` and the bypass out of the verifier.
- **A pinned defect is a defect, not a passing feature.** The funnel pinned
  one: the public course page's second `CourseCTA` went on offering "Take this
  place" after a member had left the course, because the hero and foot
  placements each mounted their own `GroupPicker` with their own state and the
  foot one never learnt about the drop-out. The assertion said to delete itself
  once the page mounted one picker, that fix landed (the foot now links up to
  the hero's picker), and the same line asserts the corrected behaviour. The
  rule generalises: a real defect a spec finds is pinned with the fix's own
  instructions, never silently fixed or silently worked around, and the fix
  deletes the pin in the same change.
- **Claude is a fake in local mode.** The local server's Claude features
  reach a fake on loopback that the run starts (`scripts/e2e/lib/fakeClaude.mjs`),
  never Anthropic: a local run costs nothing and answers the same words every
  time, and a spec reads what would have been sent. The site honours the base
  URL only when it is a loopback address, and `tests/e2e-fake-claude.test.mjs`
  holds each canned answer to its caller's own checker. Against a deployed
  target the real model answers. "A fake Claude in local mode" in
  `scripts/e2e/README.md` says how to add a caller.
- **A policy version shipping stops nothing.** On a production build the
  member area sends a signed-in account whose stored policy version is behind
  the current one to `/re-consent` before it renders a page, which after a
  bump includes the admin account the admin specs sign in as.
  The shared sign-in helper presses the real Accept button when the handoff
  lands there and waits for the page to take the browser home, so the account
  is current by its own acceptance and no console edit is ever the fix.
  Member-journey seeds its member as a legacy account (no version on the
  document) so the gate, the consent page and `/api/account/reconsent` are
  driven on every production run, not only the first after a bump; and
  `tests/funnel-harness-guards.test.mjs` fails on a `policyVersion` key
  written anywhere in the harness but the seed of a harness-created account.
- **A cancelled run cleans up after itself.** Both CI jobs end with a step
  that runs `if: always()` and tears down whatever the fixture ledgers still
  name (`node scripts/run-e2e.mjs --teardown`), because a cancelled runner is
  killed before the runner's own `finally` finishes. When the ledgers are gone
  too, `--sweep <runId,...>` removes a run's rows and accounts by the run id
  every fixture row embeds. Never cancel a dev-mode run without one of the two.
- **A spec that reads its own mail runs only where the mail is caught.** The
  suite's no-real-mail promise is that every fixture address is suppressed
  before anything is seeded, which is a promise because `sendEmail()` consults
  the suppression list for every caller and logs an `emailSends` row at status
  `suppressed` for each address it drops.
  `tests/email-suppression-chokepoint.test.mjs` is the guard that keeps the
  check there and proves it by execution as well as by source. Suppression is the
  wrong instrument for a journey that has to CLICK an emailed link, though, so
  such a spec declares `requiresCaughtMail: true` and the runner skips it,
  saying why, wherever `mailIsCaught()` is false.
- **Nothing here proves infrastructure or `firestore.rules`.** The harness
  seeds through the Admin SDK, which bypasses rules entirely; rules belong to
  the emulator suite in `scripts/rules-tests/`.

### Adding a spec

One file directly in `scripts/e2e-fixtures/` exporting one `SPEC` (a world
several specs share is a helper module in a subdirectory, which exports none),
and one spec file under `tests/e2e/`. The runner discovers it by walking the directory, so
nothing else has to be edited.

```js
export const SPEC = {
  name, specFile, steps, recaptchaDependentSteps,
  needs: { admin },                        // true when it signs in as an admin
  requiresCaughtMail: true,                // optional; skipped where mail is not caught
  covers: { routes: [...], pages: [...] }, // src/app keys, minus /route.ts or /page.tsx
  status: "verified" | "unverified",       // see below
  seed: async ({ runId, suppress, options, onState }) => state,
  countRows: async (state) => counts,      // every row and account, plus counts.total
  teardown: async (state) => counts,       // remove everything, then countRows again
};
```

The rules the guards enforce, each because of a way a run can lie:

- **Fixtures reach Firestore through `core.mjs` and nowhere else.**
  `fixtureDoc`, `fixtureQuery`, `fixtureSubcollection` and
  `membershipConfigDoc` check the collection against `FIXTURE_COLLECTIONS`
  before any credential is obtained. Accounts come from `createFixtureUser`,
  which writes role `pending` and nothing above it.
- **The drain list is the manifest's honesty.** Every collection a seed writes
  or a driven route creates is on `FIXTURE_COLLECTIONS` and is counted by
  `countRows`. A collection nobody counted is a manifest that reads zero
  because it looked in the wrong place, so enumerate what a route writes by
  reading the route and every helper it imports.
- **`seed` calls `onState(state)` before its first write**, then fills that
  same object. A seed that throws half way otherwise leaves accounts and rows
  with no ledger naming them.
- **`teardown` asserts `isHarnessAccount` on every address in the state file
  before it deletes anything**, then removes route-created leaves, then the
  fixture objects, then the accounts.
- **Test ids are literal on both sides.** A spec asks by
  `page.getByTestId("area-thing")` and a component carries
  `data-testid="area-thing"`, kebab-case, no template literals.
  `tests/e2e-test-ids.test.mjs` fails an id asked for and not carried, an id
  carried and not asked for, and a computed id on either side. The one
  exception is a wrapper that takes an id as a parameter (counting a picker to
  two, measuring one control): declare it in `DYNAMIC_LOCATORS` with the
  wrapper's name and the literal ids it is called with, each of which must
  still appear literally somewhere in the same spec file. The guard reads the
  wrapper's own call sites too, so an id handed to it that the entry does not
  declare fails here rather than as a locator timeout in a browser run.
- **A spec acts through Playwright's actionable methods and never through
  coordinates it measured.** `click`, `fill`, `press`, `hover`, `dragTo` and
  `scrollIntoViewIfNeeded` check that the target is what the pointer will hit
  immediately before acting, and retry; a spec that reads a box and moves the
  mouse itself is racing the page between the two. `tests/e2e-interaction-guard.test.mjs`
  fails raw mouse coordinates, `elementFromPoint`, `getBoundingClientRect`,
  hand scrolling, `dispatchEvent` and fixed sleeps in a spec; measurement that
  only asserts is allowlisted with its reason. Anything geometric a spec
  really needs is a helper in `scripts/e2e/lib/browser.mjs` with its own
  diagnostics. With `E2E_TRACE=1` on your own machine a failing step saves a
  trace beside its screenshot, so read the trace before adding a wait: see "Diagnosing a failing step" in
  `scripts/e2e/README.md`.
- **A wait for something to go picks it out by what it is, not by words a
  press can change.** A button's words change the moment it is pressed
  ("Letting it through…"), so a wait for the row that says the old words ends
  at the press, before the request has reached the server, and a page closed
  then can cancel it. `tests/e2e-disappearance-waits.test.mjs` reads the
  waits for something to go in `tests/e2e`, `tests/e2e-emulators` and
  `scripts/e2e` (nowhere else) in the forms they use: `waitFor` detached or
  hidden, a polled count of nought or not visible, a negated
  `waitForFunction` on `document.querySelector`, and the expect forms. It
  follows the thing waited on through a variable or a helper in the same
  file, and fails one picked out by fixed words (`hasText`, `getByText`, a
  role's name, a label, a text selector written as a plain string) unless
  `ALLOWED` says why those words cannot go before the write lands. A wait it
  reads but cannot follow is named in `UNRESOLVED` with its reason and their
  number is held, so no wait it reads passes silently. Its written limit, in
  its own header: it does not read a text selector built from a template, words
  in an attribute selector (`[aria-label="…"]`), a wait for a pressed button
  to stop being enabled (`:not([disabled])`), or a `waitForFunction` or
  polled check of any other shape, which it does not count at all.
- **The guards run under `npm test`**, with no browser and no credentials:
  `tests/funnel-harness-guards.test.mjs` (the fence and the SPEC contract),
  `tests/e2e-coverage-map.test.mjs` (the map below) and
  `tests/e2e-interaction-guard.test.mjs` (the rule above).

### The status field, and burning down the allowlist

`SPEC.status` is `"unverified"` until the spec has passed end to end at least
once with a teardown manifest of zero, and `"verified"` afterwards. The
coverage map counts the covers of verified specs ONLY. An unverified spec
contributes nothing and is printed on every run as "spec written, never run",
because a spec that has never passed proves nothing about the routes it names,
and a map that counted intentions would be wrong in the direction nobody
checks.

`tests/e2e-coverage-map.test.mjs` walks every `route.ts` and `page.tsx` under
`src/app` and requires each one to be either exercised (by a verified spec's
`covers`, or by one of the fetch batteries in `AUTH_BATTERIES`) or written down
in `NOT_COVERED` with a reason and a `coverWhen` trigger. It fails on a surface
that is neither, on an entry whose key no longer exists, and on an entry a
verified spec now covers.

So the burn-down is one move: when a spec starts covering a surface, its keys
move out of `NOT_COVERED` and into that spec's `covers` **in the same pull
request**. The stale-entry check is what makes the move compulsory rather than
tidy.

A `coverWhen` names an event outside the file: a rebuild landing, a cohort
starting, a real export arriving, the risk-ordered list reaching that group.
"When a spec drives this route" is not a trigger, it is the gap restating
itself, so the guard refuses a trigger that recites its own key back.

### In CI

`.github/workflows/e2e.yml` runs the suite in both modes: a `local` job on
every pull request from a branch in this repository (the fetch batteries, then
the browser specs, against a server the job builds and boots with the captcha
relaxed and mail caught by Mailpit), and a `dev` job nightly and
on demand (both halves against a deployed backend, with the
reCAPTCHA-dependent legs skipped and reported). The nightly checks out `dev`,
the branch that target deploys from, rather than the default branch a schedule
starts on; a dispatch keeps the ref it is given. The trigger is `pull_request` and
never `pull_request_target`, and the two jobs share one queue because they
share one Firebase project: one runs at a time, none is cancelled, and
every run waits its turn (`queue: max`; by default a newer arrival cancels the
one already waiting).

**The suite's verdict is a check of its own, "End-to-end result".** The branch
rules require it by that name. GitHub counts a job skipped by its own `if:` as
a success, and the `local` job skips for three unrelated reasons, so requiring
the job itself would let a suite that could not run pass as one that did.
`scripts/ci/e2e-result.mjs` reads why the job has the result it has: ran and
passed is a pass; failed, cancelled, or skipped because the repository has no
test identity is a fail; skipped because the run was started by Dependabot or
comes from a fork (neither is given the repository's secrets), or because it is
the weekly dependency update's own branch (`chore/dependency-updates-<date>`,
kept away from them by its name: it is opened under a maintainer's account, and
nobody has read its updates when its checks start), is a pass with a notice
into `dev` and a HOLD into `main`.

**Running the suite on a Dependabot pull request.** A maintainer who has read
the bump pushes a commit to its branch, and an empty one is enough:
`git commit --allow-empty -m "ci: run the end-to-end suite" && git push`. The
next run is theirs, with the access the suite needs. Re-running the existing
run does not work: a re-run keeps the privileges of whoever started it. For
the weekly dependency update's branch a new commit changes nothing, because the
branch's name is the mark: push the same commits to a branch of your own under
another name and open the pull request from that.

**A nightly that does not pass opens an issue.** `nightly-alert` runs on the
schedule whatever became of the `dev` job, a skip included, and opens or
updates one issue. The settings the workflow expects and why the failure
screenshots are opt-in are in
`scripts/e2e/README.md`.

### The emulator browser spec

`npm run e2e:emulators` runs a second, separate browser suite
(`tests/e2e-emulators/`) against the Firebase emulators only, with seeded
made-up people under a reserved `demo-` project id. It holds no credential, so
its own workflow (`.github/workflows/browser-spec.yml`, the job "Browser spec
(emulators)") runs on a fork's pull request too, and it is not a required check.
It proves the per-course applications journey for an applicant, a reviewer, a
course lead and an admin, and what the site refuses; and, on a seeded course
under way, the coursework grid for its lead and an admin and a session report
in two parts that nobody it names can read. Which step (or unit test)
holds each audit finding is the table in `tests/e2e-emulators/AUDIT-CHECKS.md`,
read by `tests/e2e-emulators-audit-checks.test.mjs`. What it does, why it
cannot reach a real project or send real mail, and its flags are in
`scripts/e2e/README.md`, "The emulator browser spec".
