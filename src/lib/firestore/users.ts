import type { Role } from "@/lib/firebase/session";
import { emulatorModeNow } from "../firebase/emulatorWiring";
import type { NotificationPrefs } from "./notifications";

export type AffiliationStatus =
  | "employee"
  | "foundation"
  | "undergraduate"
  | "masters"
  | "phd"
  | "postdoc"
  | "other";

export const STATUS_LABELS: Record<AffiliationStatus, string> = {
  employee: "Employee at the university",
  foundation: "Foundation year",
  undergraduate: "Undergraduate",
  masters: "Master's",
  phd: "PhD",
  postdoc: "Post-doc",
  other: "Other",
};

/** Graduation only makes sense for students on a taught/research programme. */
export const STATUSES_WITH_GRADUATION: AffiliationStatus[] = [
  "foundation",
  "undergraduate",
  "masters",
  "phd",
];

/** Subject field is labelled differently for staff-track / other roles. */
export function subjectLabel(status: AffiliationStatus | undefined): string {
  if (status === "postdoc" || status === "employee") return "Area of work";
  if (status === "other") return "Area of study or work";
  return "Degree name";
}

/**
 * @deprecated Legacy shape kept for compat reads only. New writes use
 * `UserProfile.notifications` (see `./notifications.ts`). Once the admin
 * migration endpoint has backfilled all users, this type can be removed
 * along with the `profile.newsletter` field.
 */
export type NewsletterPrefs = {
  subscribed: boolean;
  deliverToGmail: boolean;
  deliverToUniEmail: boolean;
};

/**
 * Field length budgets. Keep these in sync with firestore.rules — both enforce them.
 * Client-side is for UX (maxLength + counters); rules are the actual security boundary.
 */
export const FIELD_LIMITS = {
  preferredName: 80,
  /**
   * `profile.fullName`. The users rule in firestore.rules holds an account's
   * own write to text of at most this many characters.
   */
  fullName: 120,
  universityEmail: 120,
  statusOther: 120,
  subject: 120,
  motivation: 1000,
  interests: 1000,
  title: 60,
  bio: 500,
  maxPaidMembershipYears: 10,
  /**
   * How many of a member's own changes to their degree or graduation one
   * account keeps (`UserDoc.studyChanges`). The users rule in firestore.rules
   * carries the same number and refuses the next one; the profile form reads
   * this one so it can say so before it tries. Nothing trims the record to
   * make room: trimming is erasing.
   */
  maxStudyChanges: 20,
} as const;

/**
 * Matches @nottingham.ac.uk with optional subdomain (students.nottingham.ac.uk,
 * exmail.nottingham.ac.uk, etc.). Case-insensitive.
 */
export const UNI_EMAIL_PATTERN = /^[^@\s]+@([a-z0-9-]+\.)*nottingham\.ac\.uk$/i;

/**
 * A RESERVED DOMAIN, university.example, THE RULE ACCEPTS ONLY IN EMULATOR MODE (`emulatorModeNow`: the emulator build flag AND a reserved
 * project id). The site only sends a confirmation to a university address, and the emulator browser suite must not carry an
 * address on the university's real domain. `example` is reserved: nothing can ever be delivered to it. With either
 * fact missing, which is every real build, {@link validateUniversityEmail} is exactly what it was.
 */
export const EMULATOR_UNI_EMAIL_PATTERN = /^[^@\s]+@([a-z0-9-]+\.)*university\.example$/i;

/**
 * The HTML `pattern` attribute of a university-email input, derived from the same rule as
 * {@link validateUniversityEmail}: the university's own domain, and in emulator mode (`emulatorModeNow`) the reserved
 * one too. Outside emulator mode, which is every deployed build, it is exactly the string the register page has always
 * carried. (A browser refuses a submit whose value fails it before any script runs, so it has to agree with the rule.)
 */
export function universityEmailHtmlPattern(emulator: boolean = emulatorModeNow()): string {
  return emulator
    ? "^[^@\\s]+@([a-zA-Z0-9-]+\\.)*(nottingham\\.ac\\.uk|university\\.example)$"
    : "^[^@\\s]+@([a-zA-Z0-9-]+\\.)*nottingham\\.ac\\.uk$";
}

/**
 * Broader than UNI_EMAIL_PATTERN: matches ANY University of Nottingham address
 * we don't want used as a permanent sign-in identity — the UK campus
 * (nottingham.ac.uk + subdomains like exmail.nottingham.ac.uk) plus the China
 * (edu.cn) and Malaysia (edu.my) campuses. Used to BLOCK these on email/password
 * sign-up: uni addresses lapse at graduation, and a uni member who signs up with
 * one would double up with the Google member flow. Uni affiliation is proven
 * separately via the magic-link, so blocking the login costs nothing. Anchored
 * on the domain end so it does NOT catch Nottingham Trent (ntu.ac.uk).
 */
export const NOTTINGHAM_DOMAIN_PATTERN =
  /@([a-z0-9-]+\.)*nottingham\.(ac\.uk|edu\.cn|edu\.my)$/i;

export function isNottinghamEmail(email: string): boolean {
  return NOTTINGHAM_DOMAIN_PATTERN.test(email.trim());
}

/**
 * Matches ANY academic / institutional email — UK-style `.ac.<cc>` (ac.uk,
 * ac.nz, …), US `.edu`, and `.edu.<cc>` (edu.cn, edu.au, …), with optional
 * subdomains. Used to require a PERMANENT PERSONAL email as the sign-in identity
 * for everyone: institution emails lapse when you graduate / change jobs, so
 * keying an account to one locks people out. The `[a-z]{2}` ccTLD guard keeps
 * `foo@bar.edu.com`-style domains from false-matching. UoN affiliation is still
 * proven separately via the magic-link.
 */
export const ACADEMIC_DOMAIN_PATTERN =
  /@([a-z0-9-]+\.)*(ac\.[a-z]{2}|edu|edu\.[a-z]{2})$/i;

export function isAcademicEmail(email: string): boolean {
  return ACADEMIC_DOMAIN_PATTERN.test(email.trim());
}

export function validateUniversityEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return "University email is required.";
  if (trimmed.length > FIELD_LIMITS.universityEmail) return "That email is too long.";
  if (!UNI_EMAIL_PATTERN.test(trimmed) && !(emulatorModeNow() && EMULATOR_UNI_EMAIL_PATTERN.test(trimmed))) {
    return "That doesn't look like a Nottingham email. If your affiliation uses a different address format, contact ai-safety@uonsu.com and we'll review it.";
  }
  return null;
}

export type UserProfile = {
  preferredName: string;
  /**
   * The person's full name, as they gave it ("Priya Shah"): asked when they
   * join, once on Home of an account made before it was asked, and always on
   * Profile. Only the committee is shown it; everybody else is shown the name
   * they go by (`nameForViewer` in src/lib/names/staffName.ts). Every file
   * that names the field is listed in tests/full-name-readers.test.mjs.
   */
  fullName?: string;
  /**
   * When Home last asked for the full name and the person answered it or put
   * the question away. Home asks while neither this nor `fullName` is set.
   */
  fullNameAskedAt?: Date;
  universityEmail?: string;
  status?: AffiliationStatus;
  statusOther?: string; // free-text description when status === "other"
  subject?: string; // degree name, or area of work if employee/postdoc
  /** @deprecated kept for legacy users created before the status/subject split. */
  course?: string;
  /** @deprecated kept for legacy users created before the status/subject split. */
  year?: string;
  expectedGraduation?: string; // ISO month like "2027-06"
  motivation: string;
  interests?: string;
  /** @deprecated Use `notifications` instead — kept for compat reads on
   * un-migrated user docs. `normaliseNotifications()` in `./notifications.ts`
   * picks between the two. */
  newsletter?: NewsletterPrefs;
  /**
   * Per-category notification preferences. New shape. Once all users are
   * migrated (via the admin backfill endpoint) the `newsletter` field above
   * can be removed.
   */
  notifications?: NotificationPrefs;
  /**
   * ISO timestamp of when the user verified control of `universityEmail` via
   * the magic-link flow. Unset for legacy users (they get a non-blocking
   * nudge in ProfileForm); required for public-signup merges to be safe.
   */
  uniEmailVerifiedAt?: Date;
  /**
   * Set to true by the SES webhook when a Bounce or Complaint event names
   * this user's universityEmail. Cleared on the next uni-email change, which
   * also stamps universityEmailLockUntil — abuse-cycle break.
   */
  universityEmailWasSuppressed?: boolean;
  /**
   * ISO timestamp until which further uni-email changes are blocked on the
   * self-serve profile form. Stamped `now + 24h` when the user changes their
   * email while universityEmailWasSuppressed was true. Admin edits bypass.
   */
  universityEmailLockUntil?: Date;
};

/**
 * THE NAME A SIGNED-IN PERSON GOES BY, read off their own `users` document:
 * the profile's preferred name when it has text, else the stored display name
 * when it has text, else null, and the caller then uses the address.
 *
 * THE NAME THEY GO BY COMES FIRST. The display name of an account made with
 * Google is Google's name for them, often their whole name, and the privacy
 * policy says everybody but the committee sees the name somebody goes by. So
 * this reads the two in the order `goByNameOf` in src/lib/names/staffName.ts
 * does, which every screen's rule (`nameForViewer`) starts from.
 *
 * ONE RULE, ASKED ON BOTH SIDES. `getCurrentUser` gives every route its
 * `displayName` through it, and `AuthProvider` gives every page its
 * `accountName` through it, so a form that shows a signed-in person their own
 * name shows exactly what a route then stores. The event sign-up is where the
 * two had drifted: the form read the Firebase Auth display name, which is
 * empty for anybody who made their account with an email address and a
 * password, while the route read this document.
 *
 * "Has text" means something other than spaces. A stored empty string is not
 * a name: an account written with `preferredName: ""` falls through to the
 * display name rather than being called nothing. What comes back is trimmed,
 * and anything that is not a string reads as absent.
 *
 * Pure and client safe: no server import, so the provider and the session
 * reader can both call it.
 */
export function accountNameOf(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const doc = data as { displayName?: unknown; profile?: unknown };
  const textOf = (value: unknown): string | null =>
    typeof value === "string" && value.trim() ? value.trim() : null;
  const profile =
    doc.profile && typeof doc.profile === "object"
      ? (doc.profile as { preferredName?: unknown })
      : {};
  return textOf(profile.preferredName) ?? textOf(doc.displayName);
}

/**
 * Private admin-assigned tags indicating which side(s) of our course programme a
 * user is aligned with. Admin-only in Firestore rules; not shown on public pages.
 */
export type Track = "technical" | "governance";
export const ALL_TRACKS: Track[] = ["technical", "governance"];
export const TRACK_LABELS: Record<Track, string> = {
  technical: "Technical",
  governance: "Governance",
};

/**
 * Orthogonal-to-role permissions an admin can grant. Admins always have all
 * permissions implicitly (see `canDraftNewsletter` / `canApproveNewsletter`);
 * the `permissions` field only matters for non-admin roles.
 */
export type UserPermissions = {
  draftNewsletter?: boolean;
  approveNewsletter?: boolean;
  draftEvent?: boolean;
  approveEvent?: boolean;
  draftCourse?: boolean;
  approveCourse?: boolean;
  /**
   * Membership periods, tier grants and revokes, and the `/admin/membership`
   * console. Deliberately NOT part of the SU-recognised PII tier: membership
   * is money and provenance rather than roster data, so recognising a
   * committee member does not hand them the society's payment record.
   *
   * Moving the CURRENT period pointer is full-admin only even with this key,
   * because it silently re-badges every member on the site at once.
   */
  manageMembership?: boolean;
  /**
   * Circulating a worksheet: sending one to people, adding recipients to a
   * circulation already in flight, and the recipient picker route
   * (`GET /api/worksheets/recipients`) that both need.
   *
   * Granted PER PERSON by an admin, and deliberately NOT automatic for
   * SU-recognised committee. Building and reading worksheets is open to the
   * whole committee; putting one in front of named people, with a task and an
   * email each, is the act worth naming somebody for. Admins hold it
   * implicitly like every other key.
   *
   * It is also what stands in for a users-collection read: the picker never
   * lists `users` from the browser, it calls the route, which requires this
   * key and answers with uids, display names and photos only. So a non-SU
   * committee member can be given the key without being given member PII,
   * and the users rule is untouched.
   */
  circulateWorksheet?: boolean;
};

/**
 * THE ROSTER FLOOR UNDER EVERY PERMISSION KEY.
 *
 * `permissions` is admin-granted and orthogonal to the governance role, which
 * is the point of it: a plain `member` can hold `draftEvent` without being
 * promoted. What it is NOT is a grant that outlives the account: the `can*`
 * helpers below count a key only for an account on the roster (`member`,
 * `committee` or `admin`).
 *
 * Admins are exempt from the test only because `role === "admin"` already is
 * the test. The same floor is written into `hasPerm()` in `firestore.rules`,
 * and into `holdsStanding` in `lib/firebase/eligibility.ts` for the arrays
 * that grant by naming somebody rather than by holding a key.
 */
function onTheRoster(user: Pick<UserDoc, "role">): boolean {
  return user.role === "member" || user.role === "committee" || user.role === "admin";
}

export function canDraftNewsletter(user: Pick<UserDoc, "role" | "permissions">): boolean {
  return (
    user.role === "admin" ||
    (onTheRoster(user) && Boolean(user.permissions?.draftNewsletter))
  );
}

export function canApproveNewsletter(
  user: Pick<UserDoc, "role" | "permissions">,
): boolean {
  return (
    user.role === "admin" ||
    (onTheRoster(user) && Boolean(user.permissions?.approveNewsletter))
  );
}

export function canDraftEvent(user: Pick<UserDoc, "role" | "permissions">): boolean {
  return (
    user.role === "admin" ||
    (onTheRoster(user) && Boolean(user.permissions?.draftEvent))
  );
}

export function canApproveEvent(
  user: Pick<UserDoc, "role" | "permissions">,
): boolean {
  return (
    user.role === "admin" ||
    (onTheRoster(user) && Boolean(user.permissions?.approveEvent))
  );
}

export function canDraftCourse(user: Pick<UserDoc, "role" | "permissions">): boolean {
  return (
    user.role === "admin" ||
    (onTheRoster(user) && Boolean(user.permissions?.draftCourse))
  );
}

export function canApproveCourse(
  user: Pick<UserDoc, "role" | "permissions">,
): boolean {
  return (
    user.role === "admin" ||
    (onTheRoster(user) && Boolean(user.permissions?.approveCourse))
  );
}

/**
 * Who may author an admission round: an admin, or a member holding
 * `approveCourse`.
 *
 * Deliberately NOT `canDraftCourse`, and deliberately not a new permission
 * key. Authoring a round means writing the questions a cohort is judged on,
 * the criteria they are scored against and the dates the whole intake hangs
 * off, which sits with whoever may already sign off a course rather than with
 * everyone who may draft one. A separate `manageAdmissions` key was
 * considered and dropped: admissions authority is `reviewerUids` and
 * `finalDeciderUid` on the round itself, plus this gate for authoring, and a
 * third axis would only be a thing to forget to grant.
 */
export function canAuthorAdmissionRound(
  user: Pick<UserDoc, "role" | "permissions">,
): boolean {
  return (
    user.role === "admin" ||
    (onTheRoster(user) && Boolean(user.permissions?.approveCourse))
  );
}

/**
 * Who may create and edit membership periods, grant and revoke tiers, and
 * open the membership console. Admins implicitly, like every other key.
 *
 * Membership GATES NOTHING anywhere: it is a badge and a record. This key
 * decides who may write that record, never what anybody may reach.
 */
export function canManageMembership(
  user: Pick<UserDoc, "role" | "permissions">,
): boolean {
  return (
    user.role === "admin" ||
    (onTheRoster(user) && Boolean(user.permissions?.manageMembership))
  );
}

/**
 * Who may circulate a worksheet and add recipients to one. Admins
 * implicitly, like every other key.
 *
 * The circulation ROUTES are the enforcement point (no Firestore rule keys
 * off this in v1, because creating a circulation is a route and not a client
 * write). Anything that gates on it must call this rather than test the raw
 * key, so the admin-implicit half is never forgotten in one place and
 * remembered in another.
 */
export function canCirculateWorksheet(
  user: Pick<UserDoc, "role" | "permissions">,
): boolean {
  return (
    user.role === "admin" ||
    (onTheRoster(user) && Boolean(user.permissions?.circulateWorksheet))
  );
}

/**
 * Who may be APPOINTED a reviewer or a final decider on a round.
 *
 * Admins, and SU-recognised committee. Reviewers read applications, which are
 * member PII plus free text about the applicant's circumstances, so the bar is
 * the same trust boundary that already gates the `users` collection and the
 * committee task board rather than a looser one invented for admissions. A
 * non-SU committee member or a plain member cannot be appointed however the
 * request is shaped: the roles route checks this against each candidate's live
 * user document, never against what the browser sent.
 */
export function isEligibleAdmissionsReviewer(
  user: Pick<UserDoc, "role" | "suRecognised">,
): boolean {
  return user.role === "admin" || (user.role === "committee" && Boolean(user.suRecognised));
}

/**
 * A UK academic year label: four-digit start year, slash, two-digit end year —
 * "2026/27". The same shape a course run carries in `academicYear`, and what
 * Firestore rules check before letting an admin add a paid-membership tag.
 */
export const ACADEMIC_YEAR_PATTERN = /^\d{4}\/\d{2}$/;

/** 1-indexed month the UK academic year rolls over on (1 August). */
const ACADEMIC_YEAR_START_MONTH = 8;

const LONDON_YEAR_MONTH = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
});

/**
 * The academic year containing `now`, e.g. "2026/27". Rolls over on 1 August,
 * so September 2026 and January 2027 both return "2026/27".
 *
 * The month is read in Europe/London rather than off `Date.getMonth()`: App
 * Hosting runs UTC, and during BST an instant like 23:30 UTC on 31 July is
 * already 1 August in London. That hour is the whole reason this goes through
 * Intl. (The courses week-plan helpers carry the fuller civil-date maths for
 * run pacing; this one stays local so `users.ts` — which auth, admin, and email
 * code all import — takes on no dependency of its own.)
 */
export function currentAcademicYear(now: Date = new Date()): string {
  const parts = LONDON_YEAR_MONTH.formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const startYear = month >= ACADEMIC_YEAR_START_MONTH ? year : year - 1;
  return `${startYear}/${String((startYear + 1) % 100).padStart(2, "0")}`;
}

/**
 * Whether an admin has tagged this user as a paid member for `year`.
 *
 * This is a BADGE, never a gate. Course applications are open to every
 * signed-in user (including `pending` ones) and the tag is surfaced only to
 * reviewers deciding an application — nothing may branch access on it.
 */
export function hasPaidMembership(
  user: Pick<UserDoc, "paidMembershipYears">,
  year: string = currentAcademicYear(),
): boolean {
  return Boolean(user.paidMembershipYears?.includes(year));
}

/**
 * One change a member made to their own degree or graduation, on their own
 * profile page: what each field they changed said BEFORE, and when.
 *
 * Stored on the member's own document as a MAP, one entry per save, keyed by
 * an id the browser makes up:
 *
 *   studyChanges: { "<id>": { at, subject?, expectedGraduation? } }
 *
 * A map and not a list, because Firestore refuses a server timestamp inside a
 * list and accepts one inside a map. So `at` is the server's own time, the
 * users rule holds it to exactly that, and a phone with the wrong clock can
 * neither be refused for it nor date an entry as it likes.
 *
 * Three things a maintainer has to keep:
 *
 *  - THE SAVE WRITES IT. The profile form adds the entry in the same write as
 *    the change (`src/features/profile/studyChange.ts`), and the users rule in
 *    firestore.rules refuses a member's own write that changes either field
 *    without one. A change is from one answer to another: filling a field
 *    that was empty leaves no entry.
 *  - NOTHING REMOVES ONE. The same rule refuses a member's own write that
 *    takes an entry away or rewrites it, and no code trims the map. An admin's
 *    edit of somebody's profile is not the member's change and adds nothing.
 *  - ONE PAGE SHOWS IT: the admin's page for one person. A new reader has to
 *    be written down in `tests/profile-study-changes.test.mjs`, which lists
 *    every file that names the field.
 */
export type StudyChange = {
  /** The entry's key in the stored map. */
  id: string;
  /** When the change was saved. Null only between a save and the server's answer to it. */
  at: Date | null;
  /**
   * What the degree said before, when this save changed it: `profile.subject`,
   * or the older `profile.course` on an account that never stored a subject.
   */
  subject?: string;
  /** What `profile.expectedGraduation` said before ("2027-06"), when this save changed it. */
  expectedGraduation?: string;
};

export type UserDoc = {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  role: Role;
  profile?: UserProfile;
  /**
   * The member's own changes to their degree or graduation, newest first.
   * Absent on an account that has made none. See `StudyChange`.
   */
  studyChanges?: StudyChange[];
  title?: string | null;
  bio?: string | null;
  showOnMembers?: boolean;
  tracks?: Track[];
  /**
   * Academic years ("2026/27") an admin has tagged this user as a paid member
   * for. Admin-set and pinned against self-edits in Firestore rules, exactly
   * like `tracks`; array-contains-queryable, capped at
   * `FIELD_LIMITS.maxPaidMembershipYears`. Absent — not empty — on users who
   * have never been tagged, so a membership badge never renders off a stray
   * empty array. Read it through `hasPaidMembership()`.
   */
  paidMembershipYears?: string[];
  permissions?: UserPermissions;
  /**
   * True only for committee members the Students' Union formally recognises.
   * Admin-set (locked against self-edits in Firestore rules). Gates access to
   * member PII (the users collection) and the committee task board; non-SU
   * committee are scoped to the tasks they are on.
   */
  suRecognised?: boolean;
  /**
   * SERVER-OWNED. True while this user is a reviewer or the final decider on
   * at least one admission round. Written only by
   * `PUT /api/admissions/rounds/[roundId]/roles`, and pinned in
   * `firestore.rules` absent-at-create and unchanged-on-self-update exactly
   * like `suRecognised`.
   *
   * It is a DENORMALISATION of `admissionRounds.reviewerUids` /
   * `finalDeciderUid`, and it exists for one reason: the Admissions sidebar
   * entry. `AppShell` gates every nav item client-side from the `useAuth()`
   * snapshot, which is a live `onSnapshot` on this document. Gating on "does
   * this uid appear in some round's reviewerUids" has no field behind it, so
   * it would cost an `admissionRounds` query on every authed navigation for
   * every user, or the entry would simply never appear for exactly the
   * non-admin SU reviewers the reviewer surface exists to serve.
   *
   * The round arrays remain the AUTHORITY: every admissions route re-checks
   * membership of the round it is acting on. This flag decides whether a link
   * is drawn, never what may be read.
   */
  admissionsReviewer?: boolean;
  approvedAt?: Date | null;
  approvedBy?: string | null;
  rejectedAt?: Date | null;
  rejectedBy?: string | null;
  createdAt?: Date | null;
};

type Raw = Record<string, unknown>;

function tsToDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  const obj = v as { toDate?: () => Date };
  return typeof obj?.toDate === "function" ? obj.toDate() : null;
}

/**
 * De-duplicated list of well-formed academic-year tags. Anything that isn't a
 * string matching ACADEMIC_YEAR_PATTERN is dropped rather than carried through,
 * so a hand-edited doc can't put junk in front of a reviewer.
 */
function asAcademicYearList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  for (const y of v) {
    if (typeof y === "string" && ACADEMIC_YEAR_PATTERN.test(y)) seen.add(y);
  }
  // NEWEST FIRST, before the slice. The slice used to keep whichever ten
  // happened to be stored first, so a document that had grown past the cap
  // could drop the CURRENT year and blank a member's badge while ten stale
  // ones stayed. A four-digit start year leads the string, so a plain
  // descending comparison is the right order and needs no parsing.
  return Array.from(seen)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, FIELD_LIMITS.maxPaidMembershipYears);
}

/**
 * A member's own changes to their degree or graduation, newest first.
 *
 * EVERY key of the stored map is one entry, so the length of what comes back
 * is the number the users rule counts against its cap. A part of an entry that
 * cannot be read is left off it; the entry itself is never dropped. Anything
 * that is not a map (no field at all on an older account, or a hand edit)
 * reads as no changes.
 */
function asStudyChanges(v: unknown): StudyChange[] {
  if (!v || typeof v !== "object" || Array.isArray(v)) return [];
  const changes = Object.entries(v as Raw).map(([id, stored]): StudyChange => {
    const entry =
      stored && typeof stored === "object" && !Array.isArray(stored) ? (stored as Raw) : {};
    const change: StudyChange = { id, at: tsToDate(entry.at) };
    if (typeof entry.subject === "string" && entry.subject.length > 0) {
      change.subject = entry.subject;
    }
    if (typeof entry.expectedGraduation === "string" && entry.expectedGraduation.length > 0) {
      change.expectedGraduation = entry.expectedGraduation;
    }
    return change;
  });
  // An entry with no time yet was written a moment ago and the server has not
  // answered, so it is the newest there is.
  const when = (change: StudyChange) =>
    change.at ? change.at.getTime() : Number.POSITIVE_INFINITY;
  return changes.sort((a, b) => {
    const [ta, tb] = [when(a), when(b)];
    if (ta !== tb) return tb > ta ? 1 : -1;
    // The same instant: by id, so the order is the same on every read.
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function normalizeUser(id: string, data: Raw): UserDoc {
  const rawTracks = Array.isArray(data.tracks) ? (data.tracks as unknown[]) : [];
  const tracks = rawTracks.filter(
    (t): t is Track => t === "technical" || t === "governance",
  );
  // Absent rather than empty when there is nothing to show — see UserDoc.
  const paidMembershipYears = asAcademicYearList(data.paidMembershipYears);
  const studyChanges = asStudyChanges(data.studyChanges);
  const rawPermissions = (data.permissions ?? {}) as Record<string, unknown>;
  const permissions: UserPermissions = {
    draftNewsletter: Boolean(rawPermissions.draftNewsletter),
    approveNewsletter: Boolean(rawPermissions.approveNewsletter),
    draftEvent: Boolean(rawPermissions.draftEvent),
    approveEvent: Boolean(rawPermissions.approveEvent),
    draftCourse: Boolean(rawPermissions.draftCourse),
    approveCourse: Boolean(rawPermissions.approveCourse),
    manageMembership: Boolean(rawPermissions.manageMembership),
    circulateWorksheet: Boolean(rawPermissions.circulateWorksheet),
  };
  return {
    uid: id,
    email: (data.email as string) ?? null,
    displayName: (data.displayName as string) ?? null,
    photoURL: (data.photoURL as string) ?? null,
    role: (data.role as Role) ?? "pending",
    profile: data.profile as UserProfile | undefined,
    ...(studyChanges.length > 0 ? { studyChanges } : {}),
    title: (data.title as string | null | undefined) ?? null,
    bio: (data.bio as string | null | undefined) ?? null,
    showOnMembers: Boolean(data.showOnMembers),
    tracks,
    ...(paidMembershipYears.length > 0 ? { paidMembershipYears } : {}),
    permissions,
    suRecognised: Boolean(data.suRecognised),
    admissionsReviewer: Boolean(data.admissionsReviewer),
    approvedAt: tsToDate(data.approvedAt),
    approvedBy: (data.approvedBy as string) ?? null,
    rejectedAt: tsToDate(data.rejectedAt),
    rejectedBy: (data.rejectedBy as string) ?? null,
    createdAt: tsToDate(data.createdAt),
  };
}
