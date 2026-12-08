import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { formatSiteDate } from "@/lib/datetime/siteTime";
import type { SessionUser } from "@/lib/firebase/session";
import { namesFor } from "../../editor/people";
import { isId } from "../../keys";
import { canDecide, canReadAssessment, roleOnIntake } from "../access";
import { assessmentBlockOf, currentFingerprint, type AssessmentBlock } from "./assess";
import { INTAKE_DECISIONS_COLLECTION } from "../staffCollections";
import { intakeApplicationId } from "../collections";
import { isIdPart } from "../collections";
import { NO_NAME } from "../review/project";
import { loadWorld } from "../review/world";
import type { Answer } from "../review/read";
import { drawOutcome } from "@/lib/email/intakeOutcome";
import { INTAKE_APPLICATIONS_COLLECTION } from "../collections";
import { finalWasSent, holdsAPlace, interviewIsOpen, lastSentOutcome, pendingOutcome } from "./state";
import { EMAIL_KIND_OF, NOT_FOUND_ERROR, OUTCOME_LABEL, type DecideOutcome } from "./model";
import { normaliseIntakeApplication } from "../apply/normalise";
import { outcomeTestStanding } from "./outcomeTest";
import { OUTCOME_EMAIL_KINDS, OUTCOME_KIND_LABEL, type OutcomeEmailKind } from "./words";
import { own } from "../../keys";

/**
 * THE READS BEHIND READY TO SEND, ON HOLD AND INTERVIEWS: deciders only (an
 * admin, or this intake's lead), every field chosen here. A caller with no
 * role, a reviewer, the lead of another intake and the applicant are told
 * "Not found". Staff only.
 */

const day = (at: Date | null) => (at ? formatSiteDate(at, { day: "numeric", month: "short", year: "numeric" }) : null);
const civil = (value: string | null) => {
  if (!value) return null;
  const at = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(at.getTime()) ? value : day(at);
};
const notFound = (): { ok: false; status: 404; error: string } => ({ ok: false, status: 404, error: NOT_FOUND_ERROR });

export type ReadyRow = {
  uid: string;
  name: string;
  firstName: string;
  outcome: DecideOutcome;
  outcomeLabel: string;
  /** The email this sends, or null for a decline. */
  kind: OutcomeEmailKind | null;
  kindLabel: string | null;
  decidedBy: string;
  decidedOn: string | null;
  /** The kind's test is current for this intake. A decline needs none. */
  tested: boolean;
  /** This accept is a second place this term. */
  secondPlace: boolean;
  /** The caller may send it: false for a lead on a second place. */
  mayPress: boolean;
  /** After an interview: the notes of the meeting. */
  afterInterview: boolean;
};

export type HoldRow = { uid: string; name: string; reason: string; lookAgainOn: string | null; heldBy: string };

export type InterviewRow = { uid: string; name: string; invitedOn: string | null; metOn: string | null; notes: string; finalChosen: boolean };

export type TestRow = { kind: OutcomeEmailKind; label: string; state: "none" | "stale" | "fresh"; waiting: number };

export type ReadyView = {
  role: "admin" | "lead";
  course: string;
  term: string;
  ready: ReadyRow[];
  onHold: HoldRow[];
  interviews: InterviewRow[];
  tests: TestRow[];
  /** How many of the listed rows "Send n now" would send. */
  sendable: number;
};

/** Who holds a place on another intake of the term, from every application of the term. */
async function placeHolders(db: Firestore, termId: string, intakeId: string): Promise<Set<string>> {
  const snap = await db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).get();
  const held = new Set<string>();
  for (const doc of snap.docs) {
    const read = normaliseIntakeApplication(doc.id, doc.data());
    if (read && read.intakeId !== intakeId && holdsAPlace(read)) held.add(read.uid);
  }
  return held;
}

export async function readReadyToSend(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<Answer<ReadyView>> {
  if (!isId(termId) || !isIdPart(intakeId)) return notFound();
  const world = await loadWorld(db, termId, intakeId);
  if (!world) return notFound();
  const role = roleOnIntake(user, world.access);
  if (role !== "admin" && role !== "lead") return notFound();
  const held = await placeHolders(db, termId, intakeId);
  const names = await namesFor(db, [...world.decisions.values()].flatMap((d) => [d.decidedByUid ?? ""]));
  const settings = world.settings;
  const ready: ReadyRow[] = [];
  const onHold: HoldRow[] = [];
  const interviews: InterviewRow[] = [];
  for (const app of world.applications) {
    const decision = world.decisions.get(app.uid);
    if (!decision || app.stage !== "sent" || !canDecide(user, world.access, { termId, intakeId, uid: app.uid })) continue;
    const by = (uid: string | null) => (uid ? (names.get(uid) ?? NO_NAME) : NO_NAME);
    if (decision.unreadable) continue;
    if (decision.hold && !decision.wasSent) {
      onHold.push({ uid: app.uid, name: app.displayName, reason: decision.hold.reason, lookAgainOn: civil(decision.hold.lookAgainOn), heldBy: by(decision.decidedByUid) });
      continue;
    }
    if (interviewIsOpen(decision) || (decision.wasSent && !finalWasSent(decision))) {
      interviews.push({
        uid: app.uid,
        name: app.displayName,
        invitedOn: day(decision.interview.invitedAt),
        metOn: day(decision.interview.metAt),
        notes: decision.interview.notes,
        finalChosen: pendingOutcome(decision) !== null,
      });
    }
    const pending = pendingOutcome(decision);
    if (pending === null) continue;
    const outcome = pending as DecideOutcome;
    const second = outcome === "accept" && held.has(app.uid);
    const kind: OutcomeEmailKind | null = second ? "second-place" : EMAIL_KIND_OF[outcome];
    ready.push({
      uid: app.uid,
      name: app.displayName,
      firstName: app.displayName.trim().split(/\s+/)[0] ?? "",
      outcome,
      outcomeLabel: OUTCOME_LABEL[outcome],
      kind,
      kindLabel: kind ? OUTCOME_KIND_LABEL[kind] : null,
      decidedBy: by(decision.decidedByUid),
      decidedOn: day(decision.decidedAt),
      tested: kind === null || (settings !== null && outcomeTestStanding(kind, settings).state === "fresh"),
      secondPlace: second,
      mayPress: !second || role === "admin",
      afterInterview: lastSentOutcome(decision) === "interview",
    });
  }
  const tests: TestRow[] = OUTCOME_EMAIL_KINDS.map((kind) => ({
    kind,
    label: OUTCOME_KIND_LABEL[kind],
    state: settings ? outcomeTestStanding(kind, settings).state : "none",
    waiting: ready.filter((row) => row.kind === kind).length,
  }));
  return {
    ok: true,
    value: { role, course: world.context.entry.name, term: world.context.term.round.label, ready, onHold, interviews, tests, sendable: ready.filter((row) => row.tested && row.mayPress && !row.secondPlace).length },
  };
}

export type PreviewView = { subject: string; paragraphs: string[]; first: string; button: { label: string; href: string } | null; link: string };

/** The email exactly as that person would get it, for a decider. No address is in it. */
export async function readPreview(db: Firestore, user: SessionUser, termId: string, intakeId: string, uid: string): Promise<Answer<PreviewView>> {
  if (!isIdPart(uid)) return notFound();
  const world = await loadWorld(db, termId, intakeId);
  if (!world) return notFound();
  if (!canDecide(user, world.access, { termId, intakeId, uid })) return notFound();
  const decision = world.decisions.get(uid);
  const pending = decision && !decision.unreadable ? pendingOutcome(decision) : null;
  if (!decision || pending === null) return notFound();
  const outcome = pending as DecideOutcome;
  const held = outcome === "accept" ? await placeHolders(db, termId, intakeId) : new Set<string>();
  const kind = outcome === "accept" && held.has(uid) ? "second-place" : EMAIL_KIND_OF[outcome];
  if (!kind) return notFound();
  const other = decision.suggestedIntake ? own(world.context.term.programmes, decision.suggestedIntake.intakeId) : undefined;
  const drawn = drawOutcome({
    kind,
    to: "",
    termId,
    intakeId,
    course: world.context.entry.name,
    term: world.context.term.round.label,
    message: kind === "second-place" ? "" : decision.message,
    bookingLink: outcome === "interview" ? decision.bookingLink : "",
    otherCourse: other?.name ?? "",
    wording: world.settings?.outcomeWording[kind] ?? null,
  });
  return {
    ok: true,
    value: { subject: drawn.lines.subject, first: drawn.lines.received, paragraphs: drawn.lines.paragraphs, button: drawn.lines.button, link: drawn.lines.linkLabel },
  };
}

// ---------------------------------------------------------------------------
// One application's decide panel
// ---------------------------------------------------------------------------

export type PanelView = {
  /** Decide, hold, clear and send: an admin or this intake's lead. Reversal and a second place's send: admins alone. */
  role: "admin" | "lead";
  state: "open" | "interview-sent" | "sent";
  /** What is chosen and waiting, or what was last sent when nothing waits. */
  outcome: DecideOutcome | null;
  waiting: boolean;
  hold: { reason: string; lookAgainOn: string | null } | null;
  message: string;
  bookingLink: string;
  suggestedIntakeId: string | null;
  interview: { invitedOn: string | null; metOn: string | null; notes: string };
  /** Accepting this person would be a second place this term. */
  secondPlace: boolean;
  /** The other intakes of the term, for "Suggest another course". */
  intakes: { id: string; name: string; invitationOnly: boolean }[];
  /** What was last sent, as the reversal asks about it. */
  sentLine: string | null;
  reversals: number;
  firstName: string;
  course: string;
  term: string;
  /** Pangram's check and Claude's read, and when and by whom each was last run. PRESENT FOR AN ADMIN ALONE: the key is absent from everybody else's payload. */
  assessment?: AssessmentBlock;
};

/** The decide panel of one application, for a decider. Everybody else, and the applicant themselves, is told "Not found". */
export async function readDecisionPanel(db: Firestore, user: SessionUser, termId: string, intakeId: string, uid: string): Promise<Answer<PanelView>> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(uid)) return notFound();
  const world = await loadWorld(db, termId, intakeId);
  if (!world) return notFound();
  const role = roleOnIntake(user, world.access);
  if ((role !== "admin" && role !== "lead") || !canDecide(user, world.access, { termId, intakeId, uid })) return notFound();
  const app = world.applications.find((each) => each.uid === uid);
  if (!app || app.stage !== "sent") return notFound();
  const decision = world.decisions.get(uid) ?? null;
  const held = await placeHolders(db, termId, intakeId);
  const waiting = decision && !decision.unreadable ? pendingOutcome(decision) : null;
  const last = decision && decision.sent.length > 0 ? decision.sent[decision.sent.length - 1] : null;
  const state: PanelView["state"] = !decision || !decision.wasSent ? "open" : finalWasSent(decision) ? "sent" : "interview-sent";
  // The admin-only block is built only for an admin: for anybody else the key is never there.
  let assessment: AssessmentBlock | undefined;
  if (canReadAssessment(user, world.access, { termId, intakeId, uid })) {
    const raw = (await db.collection(INTAKE_DECISIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, uid)).get()).data();
    const current = currentFingerprint({ app, entry: world.context.entry, term: world.context.term }, world.context.sets, intakeId);
    assessment = await assessmentBlockOf(db, intakeId, (raw as Record<string, unknown> | undefined)?.assessment, current);
  }
  const outcome = (waiting ?? (decision?.wasSent ? lastSentOutcome(decision) : decision?.outcome ?? null)) as DecideOutcome | null;
  return {
    ok: true,
    value: {
      role,
      state,
      outcome: outcome && (outcome as string) in OUTCOME_LABEL ? outcome : null,
      waiting: waiting !== null,
      hold: decision && !decision.wasSent ? decision.hold : null,
      message: decision?.message ?? "",
      bookingLink: decision?.bookingLink ?? "",
      suggestedIntakeId: decision?.suggestedIntake?.intakeId ?? null,
      interview: { invitedOn: day(decision?.interview.invitedAt ?? null), metOn: day(decision?.interview.metAt ?? null), notes: decision?.interview.notes ?? "" },
      secondPlace: held.has(uid),
      intakes: world.context.term.programmeIds
        .filter((id) => id !== intakeId)
        .flatMap((id) => {
          const entry = own(world.context.term.programmes, id);
          return entry ? [{ id, name: entry.name, invitationOnly: entry.joinMode === "invitation" }] : [];
        }),
      sentLine: last && last.outcome ? `${OUTCOME_LABEL[last.outcome as DecideOutcome] ?? "Sent"}${last.at ? `, ${day(last.at)}` : ""}` : null,
      reversals: decision?.reversals.length ?? 0,
      firstName: app.displayName.trim().split(/\s+/)[0] ?? "",
      course: world.context.entry.name,
      term: world.context.term.round.label,
      ...(assessment ? { assessment } : {}),
    },
  };
}
