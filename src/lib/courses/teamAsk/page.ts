import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { firstNameOfUser, meetsLeadBar } from "@/lib/courses/programmeLead";
import { isAddressableId } from "@/lib/courses/registerAccess";
import type { SessionUser } from "@/lib/firebase/session";
import { COURSE_REQUESTS_COLLECTION } from "@/lib/firestore/courseRequests";
import {
  normalizeAccessNeeds,
  normalizeTeamMessage,
  type AccessNeedsDoc,
  type AccessNeedsEvent,
  type TeamMessageDoc,
  type TeamMessageEvent,
  type TeamTopic,
} from "@/lib/firestore/courseTeamAsks";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { leadReadsTeamMessage } from "./course";
import { placesThisTermOf } from "./places";
import { excerptOf } from "./words";

/**
 * A MESSAGE TO THE TEAM, AS ADMINS READ IT: its row on the Requests page and
 * its own page. ADMINS, and for one kind of message one more reader: a
 * message sent from an "asked again" card names its course (`aboutRunId`),
 * and a standing lead of that course is sent its row and its page too
 * (`leadReadsTeamMessage`, `./course.ts`), with the person's place on that
 * course alone. Anybody else, and that lead for every other message and
 * every access ask, is sent no row and answered `none`, as for a page that
 * is not there.
 *
 * NAMES ONLY, by the names rule for the reader: never an address. The row
 * carries the start of what they wrote; the page carries all of it, shown as
 * plain text. Neither is read by Home's count beyond the row's kind and
 * state, or by any email.
 *
 * AN ACCESS ASK (`access-needs`) has a row and a page here too, built from
 * `normalizeAccessNeeds`, which holds neither what was written nor the tick:
 * the row says "Access needs" and when, and the page offers "Open what Elena
 * wrote", a press that reads them through `./openAccessNeeds.ts` and records
 * the opening. Nothing in this file can show them.
 */

export type Loaded<T> = { status: "ok"; view: T } | { status: "none" };

type Named = { uid: string; name: string };

/** A message as a row of the Requests page (`loadRequestsPage`'s `RequestRow`). */
export type TeamMessageRow = {
  id: string;
  kind: "team-message";
  status: "waiting" | "replied";
  state: "waiting" | "handling" | "replied";
  askedBy: Named;
  askedAt: string | null;
  subject: Named;
  programme: { roundId: null; programmeId: null; name: string };
  runId: string;
  group: { id: string; name: string };
  weekNumber: number;
  occurrence: number;
  dateKey: string;
  from: string;
  to: string;
  handling: (Named & { at: string | null }) | null;
  mine: boolean;
  decidedBy: Named | null;
  decidedAt: string | null;
  /** The start of what they wrote, one line. */
  about: string;
  topic: TeamTopic;
};

async function namesFor(db: Firestore, viewer: SessionUser, uids: Iterable<string>): Promise<{ named: (uid: string) => Named; firstNames: Map<string, string> }> {
  const wanted = [...new Set(uids)].filter(isAddressableId);
  const snaps = wanted.length ? await db.getAll(...wanted.map((uid) => db.collection("users").doc(uid))) : [];
  const names = new Map<string, string>();
  const firstNames = new Map<string, string>();
  for (const snap of snaps) {
    if (!snap.exists) continue;
    const data = snap.data() ?? {};
    names.set(snap.id, nameForViewer(viewer, accountNamesOf(data), "NAISI member"));
    firstNames.set(snap.id, firstNameOfUser(data));
  }
  return { named: (uid: string) => ({ uid, name: names.get(uid) ?? "NAISI member" }), firstNames };
}

/**
 * The rows of these messages: those waiting, and those replied to since
 * `since`. For an admin, every one handed in. For anybody else, only a
 * message sent from an "asked again" card about a course in `ledRunIds`,
 * the runs the caller worked out the reader stands as lead of
 * (`programmeLedBy`, read once a run) and that are there and not being
 * destroyed (`coursesTheirLeadReads`), and none otherwise.
 */
export async function teamMessageRows(
  db: Firestore,
  messages: readonly TeamMessageDoc[],
  viewer: SessionUser,
  since: Date,
  ledRunIds: readonly string[] = [],
): Promise<TeamMessageRow[]> {
  const admitted = viewer.role === "admin" ? messages : messages.filter((each) => each.aboutRunId !== "" && ledRunIds.includes(each.aboutRunId));
  if (admitted.length === 0) return [];
  const shown = admitted.filter(
    (each) => each.status === "waiting" || (each.status === "replied" && each.decidedAt !== null && each.decidedAt.getTime() >= since.getTime()),
  );
  const uids = new Set<string>();
  for (const each of shown) for (const uid of [each.subjectUid, each.handlingUid ?? "", each.decidedByUid ?? ""]) if (uid) uids.add(uid);
  const { named } = await namesFor(db, viewer, uids);
  return shown.map((message) => ({
    id: message.id,
    kind: "team-message" as const,
    status: message.status,
    state: message.status === "replied" ? "replied" : message.handlingUid ? "handling" : "waiting",
    askedBy: named(message.askedByUid),
    askedAt: message.askedAt ? message.askedAt.toISOString() : null,
    subject: named(message.subjectUid),
    programme: { roundId: null, programmeId: null, name: "" },
    runId: "",
    group: { id: "", name: "" },
    weekNumber: 0,
    occurrence: 1,
    dateKey: "",
    from: "",
    to: "",
    handling: message.handlingUid ? { ...named(message.handlingUid), at: message.handlingAt ? message.handlingAt.toISOString() : null } : null,
    mine: message.handlingUid === viewer.uid,
    decidedBy: message.decidedByUid ? named(message.decidedByUid) : null,
    decidedAt: message.decidedAt ? message.decidedAt.toISOString() : null,
    about: excerptOf(message.words),
    topic: message.topic,
  }));
}

// ---------------------------------------------------------------------------
// One message's page
// ---------------------------------------------------------------------------

export type TeamMessagePageView = {
  id: string;
  kind: "team-message";
  topic: TeamTopic;
  status: "waiting" | "replied";
  askedAt: string | null;
  subject: Named;
  /** Their first name, for "Reply to Marcus". */
  subjectFirstName: string;
  /** Each place they hold this term: "AGI Strategy · Group I with Lucy Turner", as parts. */
  places: { programmeName: string; groupName: string; facilitatorNames: string[] }[];
  /**
   * Whether no place is said in words ("Not on a programme this term."): on
   * an admin's page, which reads every place they hold this term. Never on a
   * lead's, which reads the place on their own course alone, so having none
   * there (a facilitator asked again about their own work) says nothing true
   * about the term: nothing is drawn in its place.
   */
  saysNoPlace: boolean;
  /** What they wrote, line breaks kept. */
  words: string;
  replies: { text: string; by: Named; at: string }[];
  decidedBy: Named | null;
  decidedAt: string | null;
  handling: (Named & { at: string | null }) | null;
  mine: boolean;
  history: { what: TeamMessageEvent; by: Named; at: string }[];
  /** It waits, and the reader did not send it. */
  canReply: boolean;
  canTake: boolean;
  yours: boolean;
};

/**
 * One message's page. An admin's, for every message. Anybody else is
 * answered `none` before anything is read unless they meet the bar a lead
 * stands behind, and then is read the message only when it was sent from an
 * "asked again" card about a course they stand as lead of
 * (`leadReadsTeamMessage`); that lead is shown the person's place on that
 * course alone, as a told place, never their places on any other.
 */
export async function loadTeamMessagePage(db: Firestore, actor: SessionUser, requestId: string): Promise<Loaded<TeamMessagePageView>> {
  const isAdmin = actor.role === "admin";
  if (!isAdmin && !meetsLeadBar(actor)) return { status: "none" };
  if (!isAddressableId(requestId) || requestId.length > 128) return { status: "none" };
  const snap = await db.collection(COURSE_REQUESTS_COLLECTION).doc(requestId).get();
  const message = snap.exists ? normalizeTeamMessage(snap.id, snap.data() ?? {}) : null;
  if (!message) return { status: "none" };
  if (!isAdmin && !(await leadReadsTeamMessage(db, actor, message))) return { status: "none" };
  const uids = new Set<string>([message.subjectUid]);
  for (const uid of [message.handlingUid, message.decidedByUid]) if (uid) uids.add(uid);
  for (const reply of message.replies) uids.add(reply.byUid);
  for (const entry of message.history) uids.add(entry.byUid);
  const [{ named, firstNames }, every] = await Promise.all([
    namesFor(db, actor, uids),
    placesThisTermOf(db, message.subjectUid, { isAdmin, role: actor.role }, { withFacilitators: true }),
  ]);
  // A lead reads the person's place on the course they lead, and nothing of any other course.
  const places = isAdmin ? every : every.filter((place) => place.runId === message.aboutRunId);
  const waiting = message.status === "waiting";
  const yours = message.askedByUid === actor.uid;
  return {
    status: "ok",
    view: {
      id: message.id,
      kind: "team-message",
      topic: message.topic,
      status: message.status,
      askedAt: message.askedAt ? message.askedAt.toISOString() : null,
      subject: named(message.subjectUid),
      subjectFirstName: firstNames.get(message.subjectUid) ?? "",
      places: places.map((place) => ({ programmeName: place.programmeName, groupName: place.groupName, facilitatorNames: place.facilitatorNames })),
      saysNoPlace: isAdmin,
      words: message.words,
      replies: message.replies.map((reply) => ({ text: reply.text, by: named(reply.byUid), at: reply.at.toISOString() })),
      decidedBy: message.decidedByUid ? named(message.decidedByUid) : null,
      decidedAt: message.decidedAt ? message.decidedAt.toISOString() : null,
      handling: message.handlingUid ? { ...named(message.handlingUid), at: message.handlingAt ? message.handlingAt.toISOString() : null } : null,
      mine: message.handlingUid === actor.uid,
      history: message.history.map((entry) => ({ what: entry.what, by: named(entry.byUid), at: entry.at.toISOString() })),
      canReply: waiting && !yours,
      canTake: waiting && !yours && message.handlingUid !== actor.uid,
      yours,
    },
  };
}

// ---------------------------------------------------------------------------
// Access needs: a row and a page, neither with what was written
// ---------------------------------------------------------------------------

/** An access ask as a row of the Requests page: who, and when, never what they wrote. */
export type AccessNeedsRow = Omit<TeamMessageRow, "kind" | "topic" | "about"> & { kind: "access-needs" };

/** The rows of these access asks, for an admin: those waiting, and those replied to since `since`. */
export async function accessNeedsRows(db: Firestore, asks: readonly AccessNeedsDoc[], viewer: SessionUser, since: Date): Promise<AccessNeedsRow[]> {
  if (viewer.role !== "admin" || asks.length === 0) return [];
  const shown = asks.filter(
    (each) => each.status === "waiting" || (each.status === "replied" && each.decidedAt !== null && each.decidedAt.getTime() >= since.getTime()),
  );
  const uids = new Set<string>();
  for (const each of shown) for (const uid of [each.subjectUid, each.handlingUid ?? "", each.decidedByUid ?? ""]) if (uid) uids.add(uid);
  const { named } = await namesFor(db, viewer, uids);
  return shown.map((ask) => ({
    id: ask.id,
    kind: "access-needs" as const,
    status: ask.status,
    state: ask.status === "replied" ? "replied" : ask.handlingUid ? "handling" : "waiting",
    askedBy: named(ask.askedByUid),
    askedAt: ask.askedAt ? ask.askedAt.toISOString() : null,
    subject: named(ask.subjectUid),
    programme: { roundId: null, programmeId: null, name: "" },
    runId: "",
    group: { id: "", name: "" },
    weekNumber: 0,
    occurrence: 1,
    dateKey: "",
    from: "",
    to: "",
    handling: ask.handlingUid ? { ...named(ask.handlingUid), at: ask.handlingAt ? ask.handlingAt.toISOString() : null } : null,
    mine: ask.handlingUid === viewer.uid,
    decidedBy: ask.decidedByUid ? named(ask.decidedByUid) : null,
    decidedAt: ask.decidedAt ? ask.decidedAt.toISOString() : null,
  }));
}

/**
 * One access ask's page, as its first render draws it: the person, their
 * places, Handling, the reply, the replies and the history, and whether the
 * reader may open it. NEVER what they wrote and never the tick: the page asks
 * for those by a press (`POST .../team/open`), which records the opening.
 */
export type AccessNeedsPageView = Omit<TeamMessagePageView, "kind" | "topic" | "words" | "history" | "saysNoPlace"> & {
  kind: "access-needs";
  history: { what: AccessNeedsEvent; by: Named; at: string }[];
  /** The reader may open what they wrote: an admin, and not the sender. */
  canOpen: boolean;
};

export async function loadAccessNeedsPage(db: Firestore, actor: SessionUser, requestId: string): Promise<Loaded<AccessNeedsPageView>> {
  if (actor.role !== "admin") return { status: "none" };
  if (!isAddressableId(requestId) || requestId.length > 128) return { status: "none" };
  const snap = await db.collection(COURSE_REQUESTS_COLLECTION).doc(requestId).get();
  const ask = snap.exists ? normalizeAccessNeeds(snap.id, snap.data() ?? {}) : null;
  if (!ask) return { status: "none" };
  const uids = new Set<string>([ask.subjectUid]);
  for (const uid of [ask.handlingUid, ask.decidedByUid]) if (uid) uids.add(uid);
  for (const reply of ask.replies) uids.add(reply.byUid);
  for (const entry of ask.history) uids.add(entry.byUid);
  const [{ named, firstNames }, places] = await Promise.all([
    namesFor(db, actor, uids),
    placesThisTermOf(db, ask.subjectUid, { isAdmin: true, role: actor.role }, { withFacilitators: true }),
  ]);
  const waiting = ask.status === "waiting";
  const yours = ask.askedByUid === actor.uid;
  return {
    status: "ok",
    view: {
      id: ask.id,
      kind: "access-needs",
      status: ask.status,
      askedAt: ask.askedAt ? ask.askedAt.toISOString() : null,
      subject: named(ask.subjectUid),
      subjectFirstName: firstNames.get(ask.subjectUid) ?? "",
      places: places.map((place) => ({ programmeName: place.programmeName, groupName: place.groupName, facilitatorNames: place.facilitatorNames })),
      replies: ask.replies.map((reply) => ({ text: reply.text, by: named(reply.byUid), at: reply.at.toISOString() })),
      decidedBy: ask.decidedByUid ? named(ask.decidedByUid) : null,
      decidedAt: ask.decidedAt ? ask.decidedAt.toISOString() : null,
      handling: ask.handlingUid ? { ...named(ask.handlingUid), at: ask.handlingAt ? ask.handlingAt.toISOString() : null } : null,
      mine: ask.handlingUid === actor.uid,
      history: ask.history.map((entry) => ({ what: entry.what, by: named(entry.byUid), at: entry.at.toISOString() })),
      canOpen: !yours,
      canReply: waiting && !yours,
      canTake: waiting && !yours && ask.handlingUid !== actor.uid,
      yours,
    },
  };
}
