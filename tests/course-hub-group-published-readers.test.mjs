/**
 * Every reader of placements in `src` says what it does about a placement
 * Publish has not told its owner about.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The rule this guards
 *
 * A placement is somebody's seat in a group: a `courseEnrolments` row. An
 * admin's placement on the allocation board makes the row at once, and the
 * row is the board's working copy until Publish emails its owner about a
 * group (`allocatedEmailAt`). Until then nothing may show it: not to its
 * owner, not to the group's facilitators or its other members, and no email
 * or notification about the group may reach them. Admins are shown
 * everything placed. ONCE TOLD, A SEAT STAYS TOLD: no move clears the stamp,
 * so its owner sees the group they are in now at once, and the seat keeps
 * the group they were told about (`toldGroupId`). Two functions in
 * `src/lib/firestore/courseEnrolments.ts` say it:
 *
 *  - `placementIsTold(enrolment)`, the fact: told about a group;
 *  - `placementIsShownTo(enrolment, { isAdmin })`, for a reader that shows
 *    one person's placement, or a name, to the session in front of it.
 *
 * And two more are made of the first, beside them, and counted here the same
 * way (`DERIVED`):
 *
 *  - `groupToldAbout(enrolment)`, the group a told seat's owner was told
 *    about;
 *  - `movedSinceTold(enrolment)`, a told seat in a group other than that one:
 *    what the next Publish owes them, "You’ve moved".
 *
 * The class of failure is "a reader shows a placement before the person was
 * told". A new route that reads enrolments and forgets the question would put
 * it back, on a page nobody thought to test.
 *
 * ## How it is held
 *
 * THE TREE. Every file under `src` that addresses the collection is listed
 * below with what it does about an untold placement, and each entry's claim
 * is read out of the source. A new reader fails this file until somebody
 * decides. A reader that shows placements has to ask the question as many
 * times as its entry says, and about the caller's own role. A file of the
 * board or a writer that asks whether a seat was told, to keep a told seat
 * told through a move or to decide what a press sends, says how many times
 * (`told`), and every file that asks one of the derived questions says how
 * many times it asks each (`derived`).
 *
 * THREE HELPERS carry the question for the files that call them, and are
 * held here too: `loadRegisterMembers` (the register, its notes) is handed the
 * caller's role by every caller, and `resolveCohortAudience` (the run email's
 * announcement) and `resolveNoticeAudience` (the run email's notice, an
 * update's email, "Week N is open" and the reminders before a session) each
 * ask `placementIsTold`.
 *
 * WHO IS NAMED (`NAMING` below). A told seat whose owner was asked to accept
 * their group and has not is named to staff of the intake alone (an admin, or
 * its lead): never to the group's facilitators, co-facilitators, somebody
 * given one of its sessions or its other members, by a page or by an email.
 * One function says it, `placementIsNamedTo` (and, for a group somebody has
 * left, `placementWasNamedIn`, made of it). Every reader that shows somebody
 * a placement says which way it goes: it asks the rule, as many times as its
 * entry says; it shows the caller their own seat alone; it is staff's alone,
 * with the gate; it reaches a group that never holds an asked seat; or it
 * names one person's own group beside their name on a screen that is not the
 * group's. A file that asks the rule and is not listed fails.
 *
 * WHAT THE READERS THEN DO is executed in
 * `tests/course-hub-group-published-{member,facilitator,mail}.test.mjs` and
 * `tests/course-notice-reach.test.mjs`.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const posix = (path) => path.split(sep).join("/");
const inSrc = (file) => posix(relative(SRC, file));

/** A file's code with its comments gone and its strings kept. */
const codeOf = (file) => stripSource(readFileSync(file, "utf8"), { keepStrings: true });

/**
 * A file ADDRESSES the collection when its code hands the name to a database
 * call, on the server (`.collection("courseEnrolments")`) or in a browser
 * (`doc(db, "courseEnrolments", …)`), or to one of the deletion sweeps'
 * helpers. A file that only says the word (the pause switch that shares it,
 * a standing check's label, a comment) addresses nothing.
 */
const ADDRESSES =
  /\.collection\(\s*["'`]courseEnrolments["'`]\s*\)|\b(?:collection|doc)\(\s*[^,()]+(?:\([^()]*\))?\s*,\s*["'`]courseEnrolments["'`]|\bbyRunId\(\s*["'`]courseEnrolments["'`]\s*\)|\[\s*["'`]courseEnrolments["'`]\s*,|\bdrainQuery\([^,]+,\s*["'`]courseEnrolments["'`]/;

/** The home of the rule. It defines the two functions and reads nothing. */
const RULE_HOME = "lib/firestore/courseEnrolments.ts";

/**
 * What each reader does about a placement Publish has not told.
 *
 *  - `shown`: it shows somebody's placement, or a name in a group, to the
 *    caller, or sends to the people it lists. It asks `placementIsShownTo`
 *    `asks` times, about the caller's own role.
 *  - `told`: it sends to a cohort, and leaves out every placement nobody has
 *    told, whoever sends. It asks `placementIsTold` `asks` times.
 *  - `board`: the allocation board and Publish. Their callers place people
 *    and tell them, so they read every placement, and they are this rule's
 *    source, not its readers. `proof` is the gate. One may ask
 *    `placementIsTold` (`told`): a move keeps a told seat told, and a press
 *    never sends a told seat its first email.
 *  - `staff`: a run's own staff tools that show no member a placement and
 *    name nobody to a facilitator. `proof` is the gate.
 *  - `writer`: it counts, rebuilds or deletes, and shows nobody anything.
 *    `proof` is what makes that true. One that changes a seat's group asks
 *    `placementIsTold` (`told`), so a told seat stays told.
 *
 * `derived` counts the calls of `groupToldAbout` and `movedSinceTold`, on an
 * entry of any kind.
 */
const READERS = {
  "lib/courses/certificateRule/read.ts": {
    kind: "writer",
    proof: ["return standing ? [{ uid: place.uid, standing }] : [];", "if (place.uid !== uid || !takesPart(place, runId)) return null;"],
    why:
      "where people stand against an intake's certificate rule: it counts each place's lines and pieces and hands back a uid " +
      "and the counts, never a group or a name; one person's own is their own seat, read by id. It shows nobody anything: " +
      "every caller is a page or route behind its own gate, which decides whom it lists by the register's own rule",
  },
  "lib/applications/intakes/byHand/add.ts": {
    kind: "writer",
    told: 1,
    proof: [
      'const seatRef = db.collection("courseEnrolments").doc(courseEnrolmentId(plan.runId, uid));',
      'if (seat?.role === "facilitator" && groupId) return refuse(409, W.facilitatesHere(first));',
      "seat.groupId !== tells.groupId || placementIsTold(seat)",
    ],
    why:
      "giving a place by hand reads the person's own seat on the intake's run by id, only to refuse somebody already on it, " +
      "whose place there ended or who facilitates there, and writes a first placement through the one writer; its answer " +
      "names no group of anybody's, and it shows nobody a placement. Once the email that named their group went, or its " +
      "mail call threw in a way that may have handed it over (never for a refusal or a throw known to hand nothing over, " +
      "which leave the seat for the next publish), it stamps that seat told, asking placementIsTold first so a seat told " +
      "already is left as it is",
  },
  "lib/applications/intakes/byHand/find.ts": {
    kind: "staff",
    proof: ["const seat = seatStanding(seatDoc && seatDoc.uid === hit.uid ? seatDoc : null);"],
    why:
      "finding an account for Add somebody, for an admin or the intake's lead alone (asked by the route first): each found " +
      "person's seat on the run, read by id only to say where they stand (\"Already on this course.\", that their place " +
      "there has ended, or, for a facilitator's own seat, the add's sentence that they facilitate a group on the course), " +
      "never which group, so no placement is shown",
  },
  "app/api/courses/groups/[groupId]/attendance/line/route.ts": {
    kind: "writer",
    proof: ['tx.get(db.collection("courseEnrolments").doc(courseEnrolmentId(runId, wanted.uid)))'],
    why:
      "one line of an intake's register saved as having come reads that person's own seat again inside the save, by id, only to " +
      "refuse the line when they are no longer due at this session (a visit arranged or called off meanwhile), answering the " +
      "line's own \"changed since you opened it\"; it shows nobody a placement and names no group (who is a row was already " +
      "decided by the register's lister, which asks the rule)",
  },
  "lib/courses/facilitating/add.ts": {
    kind: "staff",
    proof: ['if (seat.runId === runId && seat.uid === uids[at] && seat.role === "learner" && !enrolmentHasLeft(seat.status)) out.add(uids[at]);'],
    why:
      "finding an account for Add a facilitator, for an admin or the intake's lead alone (asked by the route first): each " +
      "found person's seat on the run, read by id only to say whether they take part in the course (\"Has an account.\" " +
      "in place of \"Not on this course yet.\"), never which group, so no placement is shown",
  },
  "lib/applications/intakes/decide/reverse.ts": {
    kind: "writer",
    proof: ['db.collection("courseEnrolments")'],
    why: "an admin's reversal of a sent decision reads whether the person has a seat on the run, to refuse while they are in a group, and writes no seat",
  },
  // ADDED (December 2026): an offer nobody answered, withdrawn.
  "lib/applications/intakes/decide/withdraw.ts": {
    kind: "writer",
    proof: ['db.collection("courseEnrolments")'],
    why: "a decider's withdrawal of an offer nobody answered reads whether the person has a seat on the run, to refuse while they are in a group, and writes no seat",
  },
  "app/api/courses/me/route.ts": {
    kind: "shown",
    asks: 1,
    why: "the member hub: a seat nobody has told is passed over, and the offer it replaced still reads as an offer",
  },
  "features/courses/runAccess.ts": {
    kind: "shown",
    asks: 1,
    why: "the gate of every page under /learn/[runId]: an untold seat opens nothing, as no seat opened nothing",
  },
  "app/api/courses/runs/[runId]/overview/route.ts": {
    kind: "shown",
    asks: 1,
    why: "the run home's one read: an untold seat is answered as no seat, and its group card is not drawn from it",
  },
  "app/api/courses/groups/[groupId]/roster/route.ts": {
    kind: "shown",
    asks: 2,
    why: "the group's names: an untold member cannot open it, and an untold name is listed to nobody but an admin",
  },
  "lib/courses/pitching/people.ts": {
    kind: "shown",
    asks: 2,
    why: "pitching week's people: an untold seat cannot pitch or pick, is offered as nobody's partner, is named to nobody and is not counted on the lead's list",
  },
  "lib/courses/coursework/load.ts": {
    kind: "shown",
    asks: 2,
    why:
      "the Coursework tab and a person's week on the programme's side, for the programme's lead and admins: a person sits in their group only where " +
      "their placement may be shown to the caller, so the lead sees an untold one as not in a group yet; asked a second time " +
      "about a caller who is no admin, to know whether the person was told and so reads the group's copy of a week",
  },
  "lib/courses/personPage/load.ts": {
    kind: "shown",
    asks: 1,
    derived: { groupToldAbout: 1, movedSinceTold: 1 },
    why:
      "a person's page on the programme and a facilitator's cut of it: the person's group comes from the Coursework tab's rows and the " +
      "one gate, which ask the question themselves; asked here once more about a caller who is no admin, so Activity and Place and group " +
      "say Publish told them their group only once it has. Place and group then asks whether the group shown is the one they were told " +
      "about (groupToldAbout) and whether they were moved since (movedSinceTold): a seat moved on the board after Publish, or told about " +
      "another group, reads Not told yet, so no day of an email about an earlier group is paired with the group they are in now",
  },
  "lib/courses/coursework/readingLoad.ts": {
    kind: "shown",
    asks: 3,
    why:
      "the reading view of one person's week from the group's side: whose weeks a reader may open in a group are the run's " +
      "placements this reader may be shown (an admin sees an untold one, a facilitator or the lead never), then the one gate; " +
      "asked a second time about a caller who is no admin, to know whether the person was told and so reads the group's copy of a week; " +
      "and once more of an archived group's fellows, listed to an admin alone on the page of one question, as its reflections with names listed them",
  },
  "lib/courses/updates/readers.ts": {
    kind: "shown",
    asks: 1,
    why: "who reads a run's updates: an untold seat reads nothing, as no seat read nothing, so no update to its group is shown to it",
  },
  "lib/audience/load.ts": {
    kind: "told",
    asks: 1,
    why:
      "who a message may be for: a group's tag holds the people Publish has told are in it, whoever is asking, an " +
      "admin included, and a facilitator runs only those, so a seat nobody has told is in no group's tag and no " +
      "message chosen by one reaches it; somebody who left after being told is listed as having left",
  },
  "lib/names/load.ts": {
    kind: "shown",
    asks: 1,
    why:
      "what tells two people with one full name apart on a staff screen: their programme and group, the group named only " +
      "where the placement may be shown to the screen's viewer, so an untold seat is named by its programme alone",
  },
  "lib/events/requestCard.ts": {
    kind: "shown",
    asks: 1,
    why:
      "the card under a request for a place at an event, for the people organising it: a place names its group only " +
      "where the placement may be shown to the person looking, so anybody but an admin reads a seat nobody has told as " +
      "not in a group yet",
  },
  "lib/messages/sent.ts": {
    kind: "told",
    asks: 1,
    why:
      "Messages' Sent, for a reader who is not staff of the course: the seats behind a message to a group are read at " +
      "their ids only to leave out of its names somebody asked to accept their group, told or not (taking somebody off " +
      "deletes the told stamp and keeps the day of somebody asked who never accepted, so such a seat is untold and still " +
      "unnamed); it asks whether a seat is told only to count somebody still asked, so an untold seat is never counted, " +
      "and nothing about any seat is shown but a count",
  },
  "lib/courses/termRoomsEmail/send.ts": {
    kind: "told",
    asks: 1,
    why:
      "a group's rooms for the rest of term, emailed by hand by an admin or the programme's lead: its people come from the " +
      "notice audience, which leaves out every seat Publish has not told, and the run's places are read again only to give " +
      "each of those people the lines of their own weeks, a seat nobody has told given none; nothing is shown to anybody",
  },
  "lib/applications/intakes/apply/ownOutcome.ts": {
    kind: "told",
    asks: 1,
    why:
      "a place's card on the person's own application page: their own seat only, read by their uid and never shown. A " +
      "seat in a group Publish has told them about stops the card promising their group by email; a seat nobody has told " +
      "is as no seat, so the card still promises the email Publish will send",
  },
  "lib/applications/intakes/apply/freePage.ts": {
    kind: "told",
    asks: 1,
    why:
      "the page that asks a person with a place whether their week is still right: their own seat only, read by their " +
      "uid and never shown. A seat they left, were taken off or finished opens nothing; a seat in a group Publish has " +
      "told them about stops the page naming a day they will be placed by; a seat nobody has told stops no day line " +
      "and names no group to the person, though it still holds a place, as on the Everybody list",
  },
  // ADDED (December 2026): the course's apply page asks the caller's own seat whether it still holds their place.
  "lib/applications/intakes/apply/view.ts": {
    kind: "writer",
    proof: [
      'const snap = await reader.doc(db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)));',
      "return { status: found.status, groupId: null };",
    ],
    why:
      "the course's apply page for a signed-in person: their own learner's seat on the intake's run, read by their uid " +
      "and never shown, keeping its status alone and no group. A seat they left, were taken off or finished, told or " +
      "not, ends the place their record holds, so the page stops saying they have one; it writes nothing and shows " +
      "nobody a placement or a group",
  },
  // ADDED (December 2026): a course's own survey's card asks the person's own seat whether they still hold a place.
  "lib/applications/intakes/apply/ownPlace.ts": {
    kind: "writer",
    proof: [
      'db.collection("courseEnrolments").doc(courseEnrolmentId(course.runId, uid))',
      'if (ownSeat && (ownSeat.status === "withdrawn" || ownSeat.status === "removed")) return false;',
    ],
    why:
      "whether a person holds a place on a course of a per-course term, for a survey's card on their own pages: their " +
      "own learner's seat on the intake's run, read by their uid and never shown. A seat they left or were taken off " +
      "ends the place; a seat, told or not, holds one only where nothing was sent on their own application; it writes " +
      "nothing and shows nobody a placement or a group",
  },
  "lib/courses/placeNoGroup/door.ts": {
    kind: "told",
    asks: 1,
    why: "the door for a place with no group yet on an intake's run: the caller's own seat only, never shown. A seat Publish has told them about is the run gate's; an untold seat in a live group holds an accepted place, by the intake's own rule, and opens the course with nothing of its group",
  },
  "lib/courses/weekOne/door.ts": {
    kind: "told",
    asks: 1,
    why: "week 1's door before groups go out: the caller's own seat only, never shown. A seat Publish has told them about is the run gate's, a seat that has left shuts the door, and an untold seat opens week 1 alone, by the place on the form, with nothing of its group",
  },
  "lib/courses/timeAnswer/someWeeks.ts": {
    kind: "told",
    asks: 1,
    why:
      "They meant some weeks, behind its route's gate (an admin or the lead of the programme that names the run): one " +
      "person's seat by its address, to read their answer of No, I need a different time as most weeks. A seat Publish " +
      "has not told them about holds no answer and is refused as no seat, so nothing acts on a placement before Publish " +
      "has, and nothing is shown to anybody but the staff who asked",
  },
  "lib/courses/cantMakeIt/seat.ts": {
    kind: "told",
    asks: 1,
    why:
      "Can't make it on a session's ticket: the caller's own seat only, read by their uid and shown to nobody else; " +
      "a seat Publish has not told them about takes no part, so its ticket offers nothing and its press is refused",
  },
  "lib/courses/excused/ask.ts": {
    kind: "told",
    asks: 1,
    why:
      "Asking to be excused from a week: the caller's own seat only, read by their uid; a seat Publish has not told " +
      "them about takes no part, so its ask is refused as a group they are not in",
  },
  "lib/courses/joiningOnline/seat.ts": {
    kind: "told",
    asks: 1,
    why:
      "Joining online on a session's ticket: the caller's own seat only, read by their uid and shown to nobody else; " +
      "a seat Publish has not told them about takes no part, so its ticket offers nothing and its press is refused",
  },
  "lib/courses/getReady/remind.ts": {
    kind: "told",
    asks: 1,
    why:
      "Remind on the Overview's card of who has not said when they are free: each person's own seat, by its id, " +
      "never shown. A seat Publish has told is left out, because its week is the group's now",
  },
  "lib/courses/weekEdit/counts.ts": {
    kind: "told",
    asks: 1,
    why: "how many people a save of a run's week reaches, beside the in-place editor and in the week's history: an untold seat is nobody the week is open to yet, so it is not counted",
  },
  "lib/courses/updates/audience.ts": {
    kind: "told",
    asks: 1,
    why: "who an update is to and who its email reaches: an untold seat counts as nobody, and the email goes through the notice audience, which leaves it out",
  },
  "lib/courses/sharedNotes/readers.ts": {
    kind: "told",
    asks: 1,
    why: "who reads and writes a group's shared notes: the caller's own place counts only once Publish has told them, whoever asks, an admin's own untold place included, so an untold seat neither reads nor writes its group's notes",
  },
  "lib/courses/groupTimes/told.ts": {
    kind: "told",
    asks: 1,
    derived: { groupToldAbout: 1 },
    why:
      "whether Publish has told anybody when a group meets, for the Times view and the two routes that change a group's " +
      "time: a seat counts only once Publish has told it about that group, so a told seat moved in since (emailed another " +
      "group's time, and this one's by the next Publish) does not, and the answer is a group's id, never a seat or a name",
  },
  "lib/courses/registerAccess.ts": {
    kind: "shown",
    asks: 1,
    why: "the register's rows for the register and its notes: an untold member is no row, so is neither named nor markable",
  },
  "lib/courses/programmeAttendance.ts": {
    kind: "shown",
    asks: 1,
    why:
      "a programme's attendance for its lead and admins (the Attendance grid, its CSV, the Overview and the line " +
      "under the programme's name): an untold placement is no row and no count for anybody but an admin, as on the " +
      "register; somebody who has left is listed only where a register marked them",
  },
  "app/api/courses/groups/[groupId]/exercises/route.ts": {
    kind: "shown",
    asks: 1,
    why: "the facilitator's review queue: an untold member's name and work are not a row for anybody but an admin",
  },
  "app/api/courses/exercise-responses/[responseId]/review/route.ts": {
    kind: "shown",
    asks: 1,
    why: "a facilitator acts on the work of somebody in their group; an untold owner is answered as an unplaced one",
  },
  "app/api/courses/groups/[groupId]/email/route.ts": {
    kind: "shown",
    asks: 1,
    why: "a group email reaches the sender's roster: a facilitator's reaches the people told, an admin's everybody placed",
  },
  "app/api/courses/groups/[groupId]/notice/route.ts": {
    kind: "shown",
    asks: 1,
    why: "a room notice reaches the sender's roster, for the group email's reason",
  },
  "app/api/courses/runs/[runId]/comments/route.ts": {
    kind: "shown",
    asks: 1,
    why: "the run's comments open to a member of the run: an untold seat does not make one",
  },
  "app/api/courses/runs/[runId]/my-exercises/route.ts": {
    kind: "shown",
    asks: 1,
    why: "a member's own answers on the run: an untold seat does not open the run",
  },
  "app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route.ts": {
    kind: "shown",
    asks: 1,
    why: "a member answers an exercise on the run: an untold seat does not open the run",
  },
  "app/api/courses/runs/[runId]/packs-and-cases/[blockId]/route.ts": {
    kind: "shown",
    asks: 1,
    why: "a member picks a pack or marks their talk ready on the run: an untold seat does not open the run (a group's facilitator acts as its facilitator, which is no seat)",
  },
  "app/api/courses/runs/[runId]/ticks/[itemId]/route.ts": {
    kind: "told",
    asks: 1,
    why: "a person ticks their own week through the tick route: an untold seat does not open the run, as the browser's tick never did",
  },
  "lib/courses/weekWork/own.ts": {
    kind: "shown",
    asks: 2,
    why:
      "who takes part in their own week, for Submit: an untold seat does not open the run (a group's facilitator takes part as its facilitator, which is no seat); " +
      "and, on the way to refusing only, whether the caller's own told seat takes part in a week shut to them, so the refusal says the week is not up yet",
  },
  "lib/scheduler/jobs/weekReminders.ts": {
    kind: "told",
    asks: 1,
    why: "the reminders before a session read the run's places for the certificate sentence of each person they email, keeping only a place Publish has told its owner, as the notice audience they go to does",
  },
  "lib/courses/weekWork/readers.ts": {
    kind: "told",
    asks: 1,
    why: "whose session a person is due at in a week: their placement's group only once Publish has told them it, the session being the person's own, whoever asks",
  },
  "lib/courses/feedback/access.ts": {
    kind: "staff",
    proof: ['if (!run || !owner || !role?.mayReview) return { ok: false, status: 403, error: "Forbidden" };'],
    why:
      "feedback reads the person's seat by its address, after the one gate, only to know whose sessions lock their week and so " +
      "whether their work may be read, and sends back no seat",
  },
  "lib/courses/feedback/send.ts": {
    kind: "told",
    asks: 1,
    why:
      "the \"you have feedback\" batch: feedback is owed only to somebody taking part whose placement Publish has told (or who " +
      "facilitates a live group), so nobody is emailed about a group they have not been told, whoever presses",
  },
  "app/api/courses/runs/[runId]/reflections/[promptId]/route.ts": {
    kind: "shown",
    asks: 1,
    why: "a member writes in their own reflection box on the run: an untold seat does not open the run (a group's facilitator writes as its facilitator, which is no seat)",
  },
  "app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts": {
    kind: "shown",
    asks: 1,
    why: "a member writes in their own fill-in box on the run: an untold seat does not open the run (a group's facilitator writes as its facilitator, which is no seat)",
  },
  "lib/courses/fillInBoxes/access.ts": {
    kind: "shown",
    asks: 1,
    why: "who reads a fellow's fill-in boxes: the group's facilitators read them only once Publish has told the fellow their seat, so an untold seat's boxes are the lead's and admins' alone",
  },
  "lib/courses/predictions/taker.ts": {
    kind: "shown",
    asks: 1,
    why: "who has a sealed predictions card on a run: the caller's own seat, which an untold seat does not open (a group's facilitator has a card as its facilitator, which is no seat)",
  },
  "app/api/courses/runs/[runId]/written-answers/[answerId]/route.ts": {
    kind: "shown",
    asks: 1,
    why: "a member writes and sends their own written answer: an untold seat does not open the run (a group's facilitator writes as its facilitator, which is no seat)",
  },
  "lib/courses/writtenAnswers/access.ts": {
    kind: "shown",
    asks: 1,
    why: "whose written answer a reviewer may read and give feedback on: an untold seat's answer is nobody's to review but an admin's",
  },
  "lib/courses/writtenAnswers/queue.ts": {
    kind: "shown",
    asks: 1,
    why: "the review queue's written answers half: an untold seat's answer waits in nobody's queue but an admin's",
  },
  "lib/courses/writtenAnswers/reviewPage.ts": {
    kind: "shown",
    asks: 1,
    why: "the written answer's review page's loader, kept as the reader behind This week's work's Written answer column (its own page is retired): its people, where an untold seat is not a row for anybody but an admin",
  },
  "app/api/courses/runs/[runId]/sync-tasks/route.ts": {
    kind: "shown",
    asks: 1,
    why: "the weekly cards in a member's tasks name the run: an untold seat puts none there",
  },
  "app/api/courses/runs/[runId]/enrol/route.ts": {
    kind: "shown",
    asks: 1,
    why:
      "the caller's own row comes back on GET: an untold seat is reported as no row. Joining and changing session " +
      "refuse a run that is not open before they read a seat, and leaving is the one leave's (lib/courses/leaveRun.ts)",
  },
  "lib/courses/leaveRun.ts": {
    kind: "shown",
    asks: 1,
    why:
      "the one leave, for both doors (Leave the programme, and I can’t make it from somebody in a group): it asks of " +
      "the caller's own seat inside its transaction, so an untold seat is reported as no seat and cannot be left, and " +
      "it names and shows nobody",
  },
  "lib/applications/intakes/apply/replyStore.ts": {
    kind: "told",
    asks: 1,
    why:
      "a person's answer to what they were sent, for an intake of a per-course term: it reads the caller's own seat only " +
      "to refuse somebody already in a group, and asks whether Publish has told them, so a seat nobody has told them " +
      "about is answered in words that say nothing of a group, and no placement is shown to anybody. A told seat asked " +
      "to accept its group and not yet answered is ended by their own decline, which emails nobody, and whom the group's facilitators were never named (placementIsNamedTo), so nobody left to them",
  },
  "lib/applications/intakes/apply/groupAnswerStore.ts": {
    kind: "told",
    asks: 1,
    why:
      "a person accepting their group: it reads the caller's own seat only, by their uid, and asks whether Send groups " +
      "has told them, so a seat nobody has told is answered as nothing to answer yet, and it shows nobody a placement",
  },
  "lib/applications/intakes/decide/groupAsks.ts": {
    kind: "staff",
    proof: ["if (!groupAskIsOpen(ask, askSeatOf(facts.place))) return refuse(409, A.DECIDE_REFUSAL.notOpen);"],
    why:
      "deciding an ask for a different group, for an admin or the intake's lead alone (asked first): the person's seat is " +
      "read through the staff move's own reader, which refuses a seat nobody has told, and a move is made only while the " +
      "ask is open, so a seat Send groups has not told is never moved here",
  },
  "lib/applications/intakes/apply/groupAskStore.ts": {
    kind: "told",
    asks: 2,
    derived: { groupAnswerAsked: 1 },
    why:
      "asking for a different group: it reads the caller's own seat only, by their uid, and asks whether Send groups has " +
      "told them (through the one rule of who is asked about their group), so a seat nobody has told can ask nothing; it " +
      "shows nobody a placement; whether an ask is open asks whether the seat is still asked about its group " +
      "(groupAnswerAsked, once, in askSeatOf), which every other reader of an ask borrows",
  },
  "lib/courses/placeOnRun.ts": {
    kind: "told",
    asks: 1,
    why:
      "where a place on the form stands on the run its programme names, for the reply and for the person's own " +
      "application page: a seat Publish has not told its owner about reads as no group, to them and whoever they are, " +
      "so neither says anything of a placement before Publish has; a seat staff took off reads as taken off, and " +
      "when, which names no group either",
  },
  "lib/courses/timeAnswer/seat.ts": {
    kind: "told",
    asks: 1,
    why:
      "\"can you make this time?\": the caller's own seat only, for the card on their programme page and the one " +
      "write of their answer. A seat Publish has not told them about is no question, whoever they are, an admin's " +
      "own untold seat included, so neither the card nor the refusal says anything of a group before Publish has",
  },
  "lib/email/courseFacilitatorEmails.ts": {
    kind: "told",
    asks: 2,
    why:
      "the cohort audience behind the run email's announcement, and the notice audience behind the run email's " +
      "notice, an update's email, \"Week N is open\" and the reminders before a session, each leave out untold seats",
  },
  "lib/courses/pushEmail.ts": {
    kind: "told",
    asks: 1,
    why: "what pressing a register emails, said before the press: the people its count is out of are the group's placements Publish has told, the email itself goes through the notice audience, which leaves an untold seat out, and it names nobody",
  },
  "lib/courses/calendarFeed.ts": {
    kind: "told",
    asks: 1,
    why:
      "a person's calendar link holds their own seats' sessions: a seat Publish has not told them about adds " +
      "nothing of its run to it, whoever they are, an admin included, and it names nobody",
  },
  "lib/surveys/personFacts.ts": {
    kind: "told",
    asks: 1,
    why:
      "a survey's confidential box names the facilitators of the person's own group, and whether that group has " +
      "met dates their answers: a seat Publish has not told them about is no group of theirs, so the box names " +
      "nobody's facilitators and the answers count as before their first session",
  },
  // Moved out of `lib/surveys/waiting.ts` with the seat test it asks, which a
  // check-in's reminder the morning after asks too, the same way.
  "lib/surveys/seat.ts": {
    kind: "told",
    asks: 1,
    why:
      "whether a leaving survey or a check-in is still a person's to answer, for their card and for a check-in's " +
      "reminder the morning after: the person's own seat only, and nothing of it is shown. A seat Publish has not " +
      "told them about is no seat they left or are on, so it keeps no card and is sent no reminder",
  },
  "lib/surveys/resultsFilters.ts": {
    kind: "told",
    asks: 1,
    why:
      "a programme's survey results by group, for admins: the Who filter, the people behind its bars and the Answers " +
      "tab's Group column read each person's group as Publish told it, so a seat Publish has not told them about is " +
      "in no group, and no answer is counted under a group its person has not been told",
  },
  "lib/applications/handover/run.ts": {
    kind: "staff",
    proof: ['return seat.uid === uid && seat.runId === runId && seat.role === "learner" && seat.status === "active";'],
    why:
      "whether one person holds an active learner's seat on a run, a yes or no for the second place " +
      "(lib/applications/intake/secondPlace.ts), which is an admin's alone and asks canRunTerm first: it names no group " +
      "and shows nobody a placement",
  },
  "lib/applications/intakes/decide/groupRemind.ts": {
    kind: "told",
    asks: 2,
    derived: { movedSinceTold: 2 },
    why:
      "chasing a group answer, for an intake's deciders alone (an admin or its lead, asked first): it reads the seats of " +
      "people who said yes to their offer, by id, and asks whether Send groups has told each, since only a told seat asked " +
      "by a day and not answered waits, and whether each was moved since (movedSinceTold: such a seat is not reminded about a " +
      "group nobody has told them of); it emails the person their own group email again, or its test to the presser, and shows " +
      "nobody else a placement",
  },
  "lib/applications/intakes/decide/offers.ts": {
    kind: "told",
    asks: 1,
    derived: { groupAnswerAsked: 1 },
    why:
      "the Offers view's Group pill, for an intake's deciders alone (an admin or its lead, a view-as session refused " +
      "first): the seat of each person holding a place, read by id, names their group only once Publish has told them " +
      "it, with whether they were asked to accept it and have not; an untold seat names no group",
  },
  "lib/applications/intakes/placing/load.ts": {
    kind: "staff",
    proof: ['if (seat.runId !== other.runId || seat.uid !== uid || seat.role !== "learner" || enrolmentHasLeft(seat.status) || !seat.groupId) continue;'],
    why:
      "an intake's placing board, for an admin or the intake's lead alone (the placing reader's gate, asked first): each " +
      "person's seat on the term's OTHER courses, read by id only to say whether a group here would meet at the same time; " +
      "the board is handed that course's name and which groups here clash, never the other seat or its group, and nobody " +
      "is shown or sent a placement",
  },
  "lib/applications/intakes/placing/warningsAgain.ts": {
    kind: "staff",
    proof: ['if (board.status !== "ok" || board.view.runId !== runId) return { kind: "not-asked" };'],
    why:
      "the placing board's warnings asked again on a press to the allocate route, which has already passed its own gate: " +
      "the one person's seat on the run, read by id only to be compared with what the write's own transaction reads; the " +
      "board's own reader and gate (an admin or the intake's lead) decide whether anything is asked, and the answer is the " +
      "warnings' kinds and words, never the seat",
  },
  "lib/applications/programmes/list.ts": {
    kind: "staff",
    proof: ['if (programme.closed || !decided || !opensProgrammeGroups(role) || !read || read === "gone") continue;'],
    why:
      "the Programmes page's 'holding a place', for an admin or the programme's lead alone: two aggregate counts of the " +
      "run's seats, which name nobody and say nothing of any group, so no placement is shown or sent",
  },
  "lib/applications/intakes/write.ts": {
    kind: "staff",
    proof: ['(doc) => !["withdrawn", "removed"].includes(String((doc.data() ?? {}).status)),'],
    why:
      "taking a course off its term, an admin's alone inside the intake's writer: the run's seats are counted only to refuse " +
      "while anybody holds one, and the refusal says how many; no seat or group is shown or sent",
  },
  "lib/courses/weekPlanEdit/facts.ts": {
    kind: "staff",
    proof: ["const told = places.docs.some((doc) => (doc.data() ?? {}).allocatedEmailAt != null);"],
    why:
      "the week plan's check, for an admin or the programme's lead alone after the route's gate: the run's places are read " +
      "only to ask whether Publish has told anybody (the plan is then read only) and whether any holds a visit, a move or a " +
      "time answer; no seat or group is shown or sent",
  },
  "lib/courses/weekRooms/load.ts": {
    kind: "staff",
    proof: ['if (!visible) return { status: "none" };'],
    why:
      "the week's rooms, for an admin or the programme's lead alone: the run's places are read only to ask which group each " +
      "line on a session's register belonged to that week, so a moved person's old line is not counted; no seat is shown or sent",
  },
  "lib/courses/excused/page.ts": {
    kind: "staff",
    proof: ['if (actor.role !== "admin") return { status: "none" };'],
    why:
      "One request to be excused, for admins alone: the person's seat is read by its address only for the week they " +
      "joined and their answer to the time question, to count how often they were excused; it shows no member a " +
      "placement and names nobody to a facilitator",
  },
  "lib/courses/excused/decide.ts": {
    kind: "staff",
    proof: ['if (actor.role !== "admin") return fail(403, "Forbidden");'],
    why:
      "Approving a week of a request to be excused, for admins alone: the person's seat is read by its address only " +
      "to check they still hold an active learner's place in the request's group before a line is written; it shows " +
      "no member a placement, and its email to the group's facilitators names the person only where the one rule " +
      "names them to those facilitators (`placementIsNamedTo`)",
  },
  "lib/courses/visitRequest/page.ts": {
    kind: "staff",
    proof: ['if (actor.role !== "admin") return { status: "none" };', 'if (viewer.role !== "admin" || requests.length === 0) return [];'],
    why:
      "A request to go to another session, for admins alone (its page, its row, and the counts Home and a programme's " +
      "head ask only for an admin): the person's seat is read by its address only to say whether the request still " +
      "waits (an active learner's place in the group they asked from that week); it shows no member a placement and " +
      "names nobody to a facilitator",
  },
  "lib/courses/moveRequest/facts.ts": {
    kind: "told",
    asks: 1,
    why:
      "Asking to change group for good: the caller's own seat only, read by their uid and shown to nobody else; a seat " +
      "Publish has not told them about takes no part, so the card offers no button, the form nothing, and the ask is " +
      "refused as nothing to ask (the staff move's own placeTakesMove asks the same again)",
  },
  "lib/courses/moveRequest/page.ts": {
    kind: "staff",
    proof: [
      'if (!couldDecideMoveRequests(actor)) return { status: "none" };',
      'if (!(await decidesMoveRequestsOn(db, actor, request.runId))) return { status: "none" };',
      "if (!couldDecideMoveRequests(viewer) || requests.length === 0) return [];",
    ],
    why:
      "A request to change group for good, for whoever decides it (decidesMoveRequestsOn: an admin, or on a run an " +
      "intake names its lead, who reads that run's placements on its placing board already): its page, its row, and " +
      "the counts Home and a programme's head ask for them alone. The person's seat is read by its address only to " +
      "say whether the request still waits (an active learner's place in the group they asked from, told by Publish, " +
      "unmoved since); it shows no member a placement and names nobody to a facilitator",
  },
  "lib/courses/moveRequest/decide.ts": {
    kind: "staff",
    proof: ["const found = await forDecider(db, actor, requestId);"],
    why:
      "Deciding, replying to or taking a request to change group for good, for whoever decides it (forDecider refuses " +
      "anybody else first: an admin, or on a run an intake names its lead), and its asker withdrawing it: the " +
      "person's seat is read by its address only to say whether the " +
      "request still waits; approving moves them through the staff move's own writer, behind its own refusals (a seat " +
      "Publish has not told never reaches a write); it shows no member a placement and names nobody to a facilitator",
  },
  "lib/courses/visitRequest/decide.ts": {
    kind: "staff",
    proof: ['if (actor.role !== "admin") return fail(403, "Forbidden");'],
    why:
      "Deciding, replying to or taking a request to go to another session, for admins alone, and its asker withdrawing " +
      "it: the person's seat is read by its address only to say whether the request still waits; approving arranges " +
      "the visit through the staff visit's own writer, behind its own refusals (a seat Publish has not told never " +
      "reaches a write); it shows no member a placement and names nobody to a facilitator",
  },
  "lib/applications/intakes/everybody/load.ts": {
    kind: "staff",
    proof: ['if (!opensProgrammeGroups(role)) return { ok: false, status: "not-yours" };'],
    told: 1,
    derived: { groupAnswerAsked: 1 },
    why:
      "everybody on a course in a term, for its lead and admins alone, who place people: each place's group comes from " +
      "every seat on the run the course names, as the People tab and the allocation board show them, with whether " +
      "Publish has told the seat so a screen can say so; it shows no member a placement and names nobody to a facilitator. " +
      "It asks once whether a seat was asked to accept its group and has not (groupAnswerAsked), so the People list puts " +
      "nobody in a group they have not accepted and says the day to answer by",
  },
  "lib/applications/people/load.ts": {
    kind: "staff",
    proof: ['if (!opensProgrammeGroups(role)) return { status: "not-yours" };'],
    told: 1,
    why:
      "a programme's People tab, for its lead and admins, who place people: each person's group and whether they " +
      "left come from every seat on the run the programme names, as the allocation board shows them, and it shows " +
      "no member a placement and names nobody to a facilitator. It asks whether Publish has told a seat only to offer " +
      "the way to move somebody for good, which a seat nobody has told is not offered",
  },
  "app/api/courses/runs/[runId]/allocation/route.ts": {
    kind: "board",
    proof: ["if (!doesTrackLeadWork(staffing)) {"],
    told: 1,
    derived: { groupToldAbout: 1, movedSinceTold: 1 },
    why:
      "the allocation board itself, for an admin, the run's track leads or the lead of the programme that names the " +
      "run, who place people and see every seat; each row says which group a told seat was told about, and whether " +
      "it moved since, so the board says what a move did and what the next Publish sends",
  },
  "app/api/courses/runs/[runId]/allocate/route.ts": {
    kind: "board",
    proof: [
      "if (!doesTrackLeadWork(staffing)) {",
      'enrolment.role === "learner" && !enrolmentHasLeft(enrolment.status) && placementIsTold(enrolment);',
      "patch.toldGroupId = enrolment.groupId;",
    ],
    told: 1,
    why:
      "the board's placements, the writer of every seat: a move of a told seat keeps Publish's stamp, to another group, " +
      "to no group or back, and writes the group it was told about the first time a seat told before that was kept moves",
  },
  "app/api/courses/runs/[runId]/allocation/publish/route.ts": {
    kind: "board",
    proof: ["if (!doesTrackLeadWork(staffing)) {", "allocatedEmailAt: FieldValue.serverTimestamp()", "toldGroupId: who.groupId,"],
    why:
      "Publish: it emails each untold seat its group, and each seat moved since it was told that it has moved, and then " +
      "stamps it told with the group it was about, which is the fact this rule reads",
  },
  "lib/courses/allocationPublish.ts": {
    kind: "board",
    proof: [
      // A run an intake names whose placing board the caller cannot read is answered as a row the caller is not served.
      "if (input.adminOnly || input.intake === \"unreadable\") return { ...empty, adminOnly: true };",
      "return group && !told(row.uid) ? [{ row, group }] : [];",
      // On a run an intake names, nobody seated before they answered their offer is written either, until they say yes.
      "if (!group || !seat || !movedSinceTold(seat) || gaveBack(row.uid) || waitsForTheirYes(row.uid)) return [];",
      "const size = toldBefore + (writesIn.get(group.id) ?? 0);",
    ],
    told: 1,
    derived: { groupToldAbout: 1, movedSinceTold: 1, groupAnswerAsked: 2 },
    why:
      "Publish's plan, read behind the board's gate by the board's count, \"Send a test to me\" and Publish, and an admin's " +
      "alone on a run the form fills: it reads each seat Publish has not told to write its owner's first email, and never " +
      "writes that email to a told seat; a told seat moved since it was told is written \"You’ve moved\" instead, a press " +
      "sending them to them and a test, the first of each only, to the presser alone; its facilitators' email counts only " +
      "the people in the group told by the end of the press, never an untold seat; on a run an intake names it writes " +
      "nothing to a seat whose owner has not answered their offer yet; and its answers name only the people it cannot write to",
  },
  "lib/courses/coursework/gather.ts": {
    kind: "staff",
    proof: ["if (uid && groupId && facilitatorsOf.has(groupId)) groupOf.set(uid, groupId);"],
    why:
      "Claude and Pangram on coursework (privacy v13), behind the Coursework tab's door (an admin or the programme's " +
      "lead) or an admin's notes: a seat's group only chooses which group's copy of a week a person's questions come " +
      "from. No group, and nothing of a seat, is shown or sent to anybody",
  },
  "lib/courses/coursework/door.ts": {
    kind: "staff",
    proof: ['.map((doc) => (doc.data() ?? {}).uid)', "const outcome = await loadHubProgrammeRun(db, user, roundId, programmeId);"],
    why:
      "the coursework door's scrub list, for Claude's best answers and a week's review, each an admin's alone, on a " +
      "programme of a combined form or an intake of a per-course term: the " +
      "run's seats are read for WHO is on it, so their names can be swapped out of what is sent. No group or seat is " +
      "shown or sent",
  },
  "lib/memberNotes/draft.ts": {
    kind: "staff",
    proof: ['.map((doc) => (doc.data() ?? {}).uid)', "const refused = gateNotes(user, subjectUid);"],
    why:
      "Claude's draft of a note, an admin's alone: the run's seats are read for WHO is on it, so their names can be " +
      "swapped out of what is sent. No group or seat is shown or sent",
  },
  "lib/memberNotes/store.ts": {
    kind: "staff",
    proof: ["const runId = (doc.data() ?? {}).runId;", 'if (user.role !== "admin") return refuse(403, NOTES_WORDS.onlyAdmins);'],
    why:
      "the notes admins keep, an admin's alone: a person's seats are read only for the runs they are on, to offer the " +
      "programme a note is written from. No group or placement is shown",
  },
  "lib/search/load.ts": {
    kind: "staff",
    proof: ['if (searcher.kind === "admin") {', 'const snap = await db.collection("courseEnrolments").where("uid", "in", uids).get();'],
    why:
      "search, for an admin alone: the seats of the six people at most in an admin's answer are read for the programme " +
      "and group to say beside each name, which an admin is shown for everybody placed. A lead's and a facilitator's " +
      "people are the People tab's and the group page's own rows, read by those pages' own readers",
  },
  "lib/courses/allGroups/load.ts": {
    kind: "staff",
    proof: ['db.collection("courseEnrolments").where("runId", "==", run.id).get()', "const inGroup = (group: CourseGroupDoc) => placesInGroup({ group, places }).length;"],
    why:
      "the Groups tab's All groups, for admins and the programme's lead (the page is behind `loadProgrammeRun`): every " +
      "place on the run, told or not, counted per group as the Groups tab counts them (\"8 of 8\") and for whether an " +
      "archived group still has anybody in it. Answers counts alone: no placement and no name of anybody placed is shown",
  },
  "lib/courses/groupPage/load.ts": {
    kind: "staff",
    proof: [
      'const staff = viewer !== "facilitator";',
      ".filter((seat) => staff || placementIsTold(seat)),",
      "told: placementIsTold(seat),",
      // Somebody from another group at one of its sessions for one week: only a told place, for everybody.
      'seat.groupId !== group.id && placementIsTold(seat) && (seat.visits ?? []).some((visit) => visit.groupId === group.id)',
    ],
    told: 3,
    why:
      "a group's page: admins and the programme's lead are shown every place in the group, told or not, as the " +
      "Groups tab shows them (the page is behind `loadProgrammeRun`); the facilitator's cut on their own group page " +
      "counts only the places Publish has told, and names nobody. The second ask hands the week's card whether each " +
      "place was told, so a place not told has no Remind of its own and is never counted on Remind's button",
  },
  "app/api/courses/groups/[groupId]/remind/route.ts": {
    kind: "staff",
    proof: ["const seatUids = seats.docs.map(", "readRemindAudience(db, {"],
    why:
      "Remind reads the group's places only to read where each one's week stands; who it previews by name and " +
      "emails is the group's notice audience, which holds only places Publish has told, so a place not told is " +
      "never named or emailed",
  },
  "lib/courses/groupChange/facts.ts": {
    kind: "staff",
    proof: [
      '.filter((seat) => seat.role === "learner" && placementIsTold(seat))',
      "people: uids.length,",
    ],
    told: 1,
    why:
      "what a change to a group's sessions would do, for the preview of the people who may change it (the routes " +
      "admit a group's live facilitators, the programme's lead, the run's track leads and admins first): the group's " +
      "told places are read only to count whose reminders before a session have gone, and the preview answers with " +
      "counts. A placement nobody has told is no reminder and is not counted; nobody's group is shown",
  },
  "lib/courses/groupArchive/read.ts": {
    kind: "writer",
    proof: ['list(db.collection("courseEnrolments").where("runId", "==", runId))'],
    why:
      "what archiving or restoring a group reads: every place on the run, told or not, because an untold seat still " +
      "holds a place in the group (the Groups tab counts it too). It answers a count and group names to whoever may " +
      "archive the group, and shows nobody a placement",
  },
  "lib/courses/placesAndName/set.ts": {
    kind: "writer",
    proof: ['const placesQuery = db.collection("courseEnrolments").where("runId", "==", runId);', "inGroup: groupCountOf({ holders: placesInGroup({ group, places: enrolments }).map((place) => place.uid) }),"],
    why:
      "what changing a group's places reads: every place on the run, told or not, because an untold seat still " +
      "holds a place in the group (the Groups tab and the archive check count it too), so the places can't go below " +
      "it. It answers a count to the programme's lead or an admin, who are shown every place, and shows nobody a placement",
  },
  "lib/courses/moveFromWeek.ts": {
    kind: "writer",
    proof: ["if (!placementIsTold(place)) return { ok: false, refusal: \"not-told\" };", "patch.toldGroupId = fromGroupId;"],
    told: 1,
    why:
      "moving somebody to another group from a week, called by the staff move and by a move made mid-term on the board: " +
      "it moves only a seat Publish has told (a seat nobody has told is the board's to move), keeps it told, and writes " +
      "the group it was told about the first time a seat told before that was kept moves, or, for the staff move, the " +
      "group they join, whose own email tells them. It shows nobody anything and emails nobody",
  },
  "lib/courses/staffMove/board.ts": {
    kind: "writer",
    proof: [
      'return place.role === "learner" && place.status === "active" && place.groupId !== null && placementIsTold(place);',
      "toldAtPublish: true,",
    ],
    told: 1,
    why:
      "a move made mid-term on the board, behind the allocate route's gate: only a seat Publish has told is moved from a " +
      "week (a seat nobody has told is the board's plain move, as always), through the writer above, told at the next " +
      "Publish as every move on the board is. Its question before the press goes to the staff who may place the person, " +
      "and it emails nobody",
  },
  "lib/courses/nextWeekEmail.ts": {
    kind: "told",
    asks: 1,
    why:
      "\"Week N is open\" reads, by address, the places of the people its told audience already holds, only to pick the " +
      "copy of the week each works in (a visitor's own group's): a place Publish has not told is skipped, and nobody is " +
      "added to the email by it",
  },
  "lib/courses/facilitatorWeek/readers.ts": {
    kind: "shown",
    asks: 1,
    why:
      "the facilitator's detailed This week's work reads, by address, the places of the visitors the group's own model " +
      "already lists, to judge each on their own copy: a place shown to nobody but an admin until Publish has told it " +
      "(placementIsShownTo, about the viewer) gives no row",
  },
  "lib/courses/visit/reading.ts": {
    kind: "shown",
    asks: 1,
    why:
      "who reads a visitor's work for the week of a one-week visit: a facilitator of the host group, never the visitor and " +
      "never an admin by this answer, and only of a place that may be shown to somebody who is not an admin " +
      "(placementIsShownTo), as the fill-in boxes' gate asks it, so nobody reads the work of somebody Publish has not told",
  },
  "lib/courses/visit/plan.ts": {
    kind: "told",
    asks: 1,
    why:
      "what arranging a one-week visit to another group's session would do, for an admin or the programme's lead (the page " +
      "and the route ask the gate first): a seat Publish has not told is refused in a sentence, so nobody is emailed about a " +
      "group they were never told, and the visitor's name reaches no facilitator. The ways in ask the same of a seat " +
      "(placeTakesMove) before they offer a visit",
  },
  "lib/courses/visit/hostOff.ts": {
    kind: "told",
    asks: 1,
    why:
      "a session called off ends the visits to it of people whose own session that week is still to come, and emails them " +
      "and their own group's facilitators: only a seat Publish has told is one, as only such a seat can hold a visit",
  },
  "lib/courses/joinedWeek.ts": {
    kind: "writer",
    proof: ["tx.update(seatRef, { joinedWeekNumber: weekNumber, updatedAt: FieldValue.serverTimestamp() });"],
    why:
      "setting the week somebody has been in their group since, an admin's alone: it reads the one place, told or not, " +
      "because an admin is shown every placement, writes its joined week and one history row, and answers the week " +
      "and a sentence. It changes nobody's group and shows nobody a placement",
  },
  "lib/courses/visit/save.ts": {
    kind: "writer",
    proof: ["visits: storedVisits(visits),", "tx.set(write.ref, { attendance: write.rollup }, { merge: true });"],
    why:
      "arranging or calling off a one-week visit, behind the plan's refusals (a seat Publish has not told never reaches " +
      "it): it writes the visit on the place, rebuilds the person's own figures and writes history rows, and changes " +
      "nobody's group; the emails go to the people the plan counted. It shows nobody anything",
  },
  "lib/courses/teamAsk/places.ts": {
    kind: "shown",
    asks: 1,
    why:
      "one person's places this term for Ask the team: for the person themselves only a place Publish has told them " +
      "(the way to another session and to their programme page), and for an admin every place, on a message's page, " +
      "as the allocation board shows them",
  },
  "lib/courses/staffMove/plan.ts": {
    kind: "told",
    asks: 2,
    why:
      "what moving somebody to another group for good would do, for an admin or the programme's lead (the page and the route " +
      "ask the gate first): a seat Publish has not told is refused in a sentence, since a group that has not gone out is " +
      "changed in Arrange and told at Publish; nobody is emailed about a group they were never told. The ways in ask the " +
      "same of a seat (placeTakesMove) before they offer a move",
  },
  "app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/page.tsx": {
    kind: "staff",
    // The refusal now carries whether the programme is an intake, so its reviewer is sent to Review.
    proof: ['if (outcome.status === "not-yours") return <NotYours roundId={roundId} programmeId={programmeId} tab="Groups" perCourse={outcome.perCourse} />;'],
    why:
      "a group's page under the programme, for its lead and admins: it reads the group's active places only to say whose " +
      "names get the way to move them to another group for good, asking placeTakesMove (a seat Publish has told, of somebody " +
      "who facilitates no group), and shows no member a placement",
  },
  "lib/courses/regularTime/apply.ts": {
    kind: "writer",
    proof: [
      'if (seat.role !== "learner" || seat.groupId !== group.id || !placementIsTold(seat)) continue;',
      "if (writeTakenBack(tx, { session, ref, data, state }, seat.uid)) takenBack += 1;",
    ],
    told: 1,
    why:
      "a new regular time from a week onwards, behind the route's gate (admins, the programme's lead and the run's " +
      "track leads): each told fellow's \"Most weeks, not all\" ticks on the old time are taken back on the registers " +
      "(never a line an admin's approval of a request to be excused wrote, which the one take-back write leaves alone), " +
      "and a seat Publish has not told is left as it is, since it was never asked. It shows nobody anything",
  },
  "lib/courses/groupFacilitators.ts": {
    kind: "writer",
    proof: [
      'role: "facilitator"',
      'if (existing.role === "facilitator") {',
      'role: "learner"',
      "allocatedEmailAt: FieldValue.delete()",
      'const told = seat !== null && seat.role === "learner" && placementIsTold(seat);',
    ],
    told: 1,
    why:
      "the one place a group's facilitators change, by hand or by an answer to an ask: it writes and " +
      "retires facilitator rows, places a facilitator who holds a place and sits in no group in the group " +
      "they facilitate (a seat nobody has told stays untold, so the next Publish tells them; a told seat taken " +
      "out of its group stays told, and the next Publish tells them they moved), never moves anybody between " +
      "groups, and shows nobody anything. Its callers name where somebody sits only to the people who place " +
      "people (the group facilitators route, and an ask by the programme's lead or an admin); the person asked " +
      "is told only about the group they were asked about",
  },
  "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts": {
    kind: "staff",
    told: 2,
    proof: ["if (!doesTrackLeadWork(staffing)) {"],
    why:
      "takes somebody off a run, for an admin, the run's track leads or the lead of the programme that names the run, " +
      "and answers its question to them alone; it asks whether the seat was told, in the question and in the press, " +
      "because only then are the facilitators of the person's group emailed and the person's email names the group",
  },
  "lib/applications/arrange/load.ts": {
    kind: "staff",
    proof: ['if (!canRunTerm(user)) return refuse(403, "Only an admin can ask for an arrangement.");'],
    derived: { groupToldAbout: 1, movedSinceTold: 1 },
    why:
      "an admin's arrangement into groups, and Circles' picture of the run's groups as they are: it reads each seat " +
      "on the run for the group somebody sits in now, whether Publish has told them it, the group they were told " +
      "about and whether they moved since. Every placement stays where it is in a suggestion; one Publish has not " +
      "told may be moved by the admin, or by a suggestion only when the admin starts again, and Circles marks it not " +
      "told yet, or moved since it was told. It shows the admin alone and writes nothing",
  },
  "lib/applications/nextTerm/load.ts": {
    kind: "staff",
    proof: ['if (!canRunTerm(viewer)) return { status: "admins-only" };', "courseEnrolmentId(runId, uid)"],
    why:
      "a term's Next term page, an admin's alone: the seat of each person a note suggests on each of the term's " +
      "runs, read by id, for their programme and group, which an admin is shown placed or not. No member, " +
      "facilitator or lead is shown a placement, and nobody is emailed",
  },
  "lib/applications/handover/load.ts": {
    kind: "staff",
    proof: ['if (!canRunTerm(actor)) return { status: "not-admin" };'],
    why:
      "the Course run panel on a programme's Settings tab, an admin's alone: of the people on the run's list who no " +
      "longer hold a place it reads each one's seat, by id, only for whether they left or were taken off, and shows " +
      "nobody a placement",
  },
  "app/api/courses/runs/[runId]/enrolments/[uid]/reinstate/route.ts": {
    kind: "staff",
    proof: ["if (!doesTrackLeadWork(staffing)) {", "if (!row.selfEnrolled) {"],
    why: "puts back somebody who left an open run, which is a seat they chose; an allocated seat is refused",
  },
  "app/api/courses/runs/[runId]/enrol-mode/route.ts": {
    kind: "writer",
    proof: ['if (actor.role !== "admin") {', ".count().get()"],
    why: "an admin's switch between open and allocated places counts the run's rows and names nobody",
  },
  "app/api/courses/runs/[runId]/retrospective/route.ts": {
    kind: "writer",
    proof: [".count()"],
    why: "a run's retrospective, for its authors and leads, counts the run's active rows and names nobody",
  },
  "app/api/courses/[courseId]/templates/route.ts": {
    kind: "writer",
    proof: ['if (actor.role !== "admin") {', ".count()"],
    why: "saving a run as a template counts its active rows into the snapshot and names nobody",
  },
  "app/api/courses/groups/[groupId]/weeks/[weekId]/blocks/route.ts": {
    kind: "writer",
    proof: ["if (enrolment.groupId === group.id) uids.add(enrolment.uid);", "if (!isAdmin && !facilitates && !leads) return"],
    why:
      "a week for one group reads the group's seats only to count the answers on what a paste would take out, for " +
      "that group's people and its facilitators, and answers with numbers, naming nobody",
  },
  "app/api/courses/groups/[groupId]/pace/route.ts": {
    kind: "writer",
    proof: ["if (!isAdmin && !facilitatesLiveGroup) {", "lastTaskSyncedWeek"],
    why: "a group's own pacing resets each member's task mark, and sends back no member's name or row",
  },
  "lib/courses/attendanceMirror.ts": {
    kind: "writer",
    proof: ["db.collection(\"courseEnrolments\").doc(courseEnrolmentId(runId, m.uid))"],
    why: "a register push rebuilds each member's own attendance figures on their own row, and shows them to nobody",
  },
  "lib/firestore/accountDeletion.ts": {
    kind: "writer",
    proof: ['db.collection("courseEnrolments").where("uid", "==", uid)'],
    why: "deleting an account deletes its rows, wherever they came from",
  },
  "lib/firestore/courseDeletion.ts": {
    kind: "writer",
    proof: ['byRunId("courseEnrolments")'],
    why: "destroying a run counts and deletes its rows, wherever they came from",
  },
  "lib/applications/intakes/placing/openOfferSeats.ts": {
    kind: "writer",
    proof: [
      'db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid))',
      'if (seat.role === "learner" && seat.status === "active" && seat.groupId) out.set(seat.uid, seat.groupId);',
    ],
    why:
      "the seats of the people holding an open offer that names a group, read at their ids only to count such an offer " +
      "nowhere once staff have seated its person in another group (the placing board's own rule), told or not, since an " +
      "untold seat still holds its place; it answers group ids by uid to the counters of places and shows nobody anything",
  },
  "lib/courses/fourChoices/intake.ts": {
    kind: "told",
    asks: 1,
    why:
      "whether the caller's own place is on an intake's course, for the two request forms' one sentence: only a place " +
      "Publish has told (placementIsTold), so somebody placed and not told is answered as they always were",
  },
  "lib/courses/fourChoices/swap.ts": {
    kind: "writer",
    proof: ['tx.update(db.collection("courseEnrolments").doc(courseEnrolmentId(input.runId, input.uid)), {'],
    why:
      "the person's own swap writes a one-week visit on their own place, after the visit's facts refuse a seat Publish has " +
      "not told (readVisitFacts), and sends back no row",
  },
  "lib/courses/toldWeek.ts": {
    kind: "writer",
    proof: ['db.collection("courseEnrolments").doc(courseEnrolmentId(run.id, uid))'],
    told: 1,
    why:
      "the seat Send groups is about to stamp told, read at its id to work out the week it starts at, which the stamp's own " +
      "write stores; and a seat the board's own move places in a group, whose week is raised only when it is told (an " +
      "untold one is raised at its first telling instead); it shows nobody anything and sends nothing",
  },
  "lib/scheduler/jobs/askedAgainReminders.ts": {
    kind: "told",
    asks: 1,
    why: "the one reminder of a piece asked for again goes only while the person's seat is live and Publish has told its owner, as the reminders before a session do",
  },
  // ADDED: the admins' list of people suggested for the committee.
  "lib/courses/facilitatorNotes/committee.ts": {
    kind: "staff",
    proof: [
      "heldReader(reader);",
      'db.getAll(...seatIds.map((id) => db.collection("courseEnrolments").doc(id)))',
      "sessions: sessionsWords(seat?.attendance ?? null),",
      "const own = ownGroupOf(seat, row.weekNumber);",
    ],
    why:
      "the admins' list of people suggested for the committee, behind a reader forAdmin mints (an admin alone): each " +
      "listed person's seat on the suggestion's run is read by id for its stored attendance, the sessions they came to, " +
      "and, for a note about a session they came to on a one-week visit, the group they belong to that week, named to the " +
      "admin as \"Visiting from\" it; the group the row is under is the report's, and it is shown to an admin alone, so " +
      "nobody is named to a facilitator or shown a placement as a member",
  },
  "lib/courses/teamAsk/course.ts": {
    kind: "told",
    asks: 1,
    why:
      "a message to the team sent from an asked-again card keeps its course, so that course's lead reads it, only for a sender " +
      "whose own seat on it is live and told (or who facilitates a live group of it), whoever sends: an untold seat names no " +
      "course, and the message goes to the admins alone, as from anywhere else. It shows nobody a placement",
  },
  // ADDED: the offer to co-facilitate, its answer and putting a co-facilitator back.
  "lib/courses/facilitating/applicationDecide.ts": {
    kind: "staff",
    proof: ['tx.get(db.collection("courseEnrolments").doc(courseEnrolmentId(gate.runId, uid))),'],
    why:
      "an offer to co-facilitate, for an admin or the intake's lead alone (asked from the term first): the person's seat on " +
      "the run, read by id only to say where they stand on the course (a place held, or one ended), never which group, so no " +
      "placement is shown",
  },
  "lib/courses/facilitating/coFacilitatorAnswer.ts": {
    kind: "writer",
    proof: ['tx.get(db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid))),'],
    why:
      "the person's own answer to an offer to co-facilitate reads their own seat on the run only to say whether they hold a " +
      "place there already (or one that ended), and writes no seat: no group is read or shown",
  },
  "lib/courses/facilitating/applyPage.ts": {
    kind: "writer",
    proof: ['db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)).get(),'],
    why:
      "the person's own page of their application to facilitate reads their own seat on the run, by the session's uid, only " +
      "to say whether an open offer to co-facilitate can still be answered (a seat that ended refuses it): nothing of the " +
      "seat leaves the file, and no group is read, shown or named",
  },
  "lib/courses/facilitating/coFacilitatorPutBack.ts": {
    kind: "told",
    asks: 1,
    why:
      "putting a co-facilitator back names their group in the email only once they have been told it (placementIsTold, on an " +
      "active seat); a placement Publish has not told is never named, and the email names the course instead",
  },
  "lib/courses/facilitating/applicationRead.ts": {
    kind: "staff",
    proof: ['.filter((seat) => seat.uid === uid && seat.role === "learner" && seat.runId !== run.id && isAddressableId(seat.runId));'],
    why:
      "one application to facilitate, for an intake's admin, lead or reviewer (asked from the term first): the applicant's " +
      "learner's places on OTHER runs of the same course, read only to ask the finished record whether they finished one " +
      "(\"Done this course\"), never which group, so no placement is shown",
  },
};

/**
 * WHO IS NAMED: what each reader does about a seat asked to accept its group
 * that has not (`placementIsNamedTo`). Every `shown` entry above is here, and
 * every file that asks the rule.
 *
 *  - `asks`: how many times it asks `placementIsNamedTo` (and `was`, how many
 *    times `placementWasNamedIn`), each about whether the reader is staff.
 *  - `own`: it shows the caller their own seat alone.
 *  - `staff`: it names people to an admin or the programme's lead alone;
 *    `proof` is the gate.
 *  - `never`: the people it names are never asked to accept a group.
 *  - `beside`: it names one person's own group beside their name on a screen
 *    that is not the group's (an event's organisers, the intake's deciders),
 *    never the group's people to anybody.
 */
const NAMING = {
  "app/api/courses/me/route.ts": { own: "the member hub: the caller's own seats" },
  "features/courses/runAccess.ts": { own: "the gate of the caller's own run pages: their own seat opens them" },
  "app/api/courses/runs/[runId]/overview/route.ts": { own: "the run home: the caller's own seat and their group's card, which names its facilitators, never its members" },
  "app/api/courses/groups/[groupId]/roster/route.ts": {
    asks: 1,
    why: "the group's names, to its members and facilitators: never somebody who has not accepted the group, but to themselves; its facilitators are told how many (`notAnsweredYet`), which the group email's and room notice's buttons count",
  },
  "lib/courses/pitching/people.ts": { never: "pitching week is an incubator's, whose people Send groups never asks to accept a group (`groupEmailFor`)" },
  "lib/courses/coursework/load.ts": { staff: ["const outcome = await loadHubProgrammeRun(db, actor, roundId, programmeId);"], why: "the Coursework tab, behind the programme's own door: the lead and admins" },
  "lib/courses/personPage/load.ts": {
    via: ["ownerFactsFromSeat(uid, seat, liveGroups, facts)", "attendanceFacts(records, uid, { isAdmin: false, role: \"member\" }, now, groupId)"],
    why: "a facilitator's cut of one person's page refuses somebody whose work the one gate keeps from them (writtenAnswers/access.ts) and reads their row of the grid (programmeAttendance.ts), both of which ask the rule; the team's page is the lead's and admins'",
  },
  "lib/courses/coursework/readingLoad.ts": { asks: 1, why: "whose weeks a reader may open in a group: never somebody who has not accepted it, but for the lead and admins" },
  "lib/courses/updates/readers.ts": { own: "who reads a run's updates: the caller's own seat" },
  "lib/names/load.ts": { beside: "a committee screen's tell-apart line: one person's own programme and group, beside their name, for an event's organisers and the intake's deciders" },
  "lib/events/requestCard.ts": { beside: "the card under one person's own request for an event: their own group, for the event's organisers" },
  "lib/courses/registerAccess.ts": {
    asks: 1,
    was: 1,
    why: "the register's rows, its notes and what a write may mark: never somebody who has not accepted the group, for anybody but the lead and admins, and a row for the weeks somebody was in it only where they were named in it, an acceptance of another group read against when they left this one (`leftGroupAt`: the week their record says, dated by the run)",
  },
  "lib/courses/programmeAttendance.ts": {
    asks: 1,
    why: "the one lister behind the facilitators' group page and Home, the register's leavers, the group's attendance, the draw and search: never somebody who has not accepted the group, counted instead (`notAnsweredYet`), for anybody the caller does not say is staff",
  },
  "app/api/courses/groups/[groupId]/exercises/route.ts": { asks: 1, why: "the facilitator's review queue: never somebody who has not accepted the group, but for an admin, counted instead (`notAnsweredYet`), a number naming nobody" },
  "app/api/courses/exercise-responses/[responseId]/review/route.ts": { asks: 1, why: "a facilitator acts on the work of somebody in their group: never somebody who has not accepted it" },
  "app/api/courses/groups/[groupId]/email/route.ts": { reaches: "the group email reaches everybody told, asked or not, and its answer counts, naming nobody: the composer's button counts them through the roster's `sendsTo`, so it says how many it emails" },
  "app/api/courses/groups/[groupId]/notice/route.ts": { reaches: "a room notice reaches everybody told, asked or not, and its answer counts, naming nobody, so somebody who may still come hears of the room; its button counts them as the group email's does" },
  "app/api/courses/runs/[runId]/comments/route.ts": { own: "the run's comments: the caller's own seat opens them" },
  "app/api/courses/runs/[runId]/my-exercises/route.ts": { own: "the caller's own answers" },
  "app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route.ts": { own: "the caller answers an exercise" },
  "app/api/courses/runs/[runId]/packs-and-cases/[blockId]/route.ts": { own: "the caller picks a pack or marks their talk ready" },
  "lib/courses/weekWork/own.ts": { own: "who takes part in their own week" },
  "app/api/courses/runs/[runId]/reflections/[promptId]/route.ts": { own: "the caller's own reflection box" },
  "app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts": { own: "the caller's own fill-in box" },
  "lib/courses/fillInBoxes/access.ts": { asks: 1, why: "who reads a fellow's fill-in boxes: the group's facilitators never read somebody who has not accepted it" },
  "lib/courses/predictions/taker.ts": { own: "the caller's own predictions card" },
  "app/api/courses/runs/[runId]/written-answers/[answerId]/route.ts": { own: "the caller's own written answer" },
  "lib/courses/writtenAnswers/access.ts": { asks: 1, why: "whose work a reviewer may read: somebody who has not accepted their group is the lead's and admins' alone" },
  "lib/courses/writtenAnswers/queue.ts": { asks: 1, why: "the review queue's written answers: never somebody who has not accepted their group, but for the lead and admins" },
  "lib/courses/writtenAnswers/reviewPage.ts": { asks: 1, why: "This week's work's written answer column: as the queue" },
  "app/api/courses/runs/[runId]/sync-tasks/route.ts": { own: "the caller's own weekly cards" },
  "app/api/courses/runs/[runId]/enrol/route.ts": { own: "the caller's own row" },
  "lib/courses/leaveRun.ts": { own: "the caller's own leave, whose email goes to them alone" },
  "lib/courses/facilitatorWeek/readers.ts": { asks: 1, why: "the facilitator's This week's work: no visitor who has not accepted their group" },
  "lib/courses/visit/reading.ts": { asks: 1, why: "a host group's facilitator reads a visitor's week: never one who has not accepted their group" },
  "lib/courses/teamAsk/places.ts": { own: "the caller's own places, and every place for an admin" },
  "lib/messages/sent.ts": {
    asks: 1,
    was: 1,
    why: "Messages' Sent names nobody who has not accepted the group a message was for to anybody but an admin or the course's lead, counted instead in the group's own line (`notAnsweredYetLine`), and nobody who accepted another group only after leaving it or by the move out of it to the group they asked for",
  },
  "lib/audience/load.ts": { asks: 1, why: "a group's tag in the message picker reaches and counts somebody who has not accepted the group and names them only to the lead and admins (`asked`: See who says how many, never who)" },
  "lib/courses/pushEmail.ts": { asks: 1, why: "the register's count of the people its push emails about the next week says how many of them are not its rows, for anybody but the lead and admins, and names nobody" },
  "lib/courses/groupPage/load.ts": { asks: 1, why: "the facilitator's cut of a group's page counts nobody who has not accepted the group" },
  "app/api/courses/groups/[groupId]/remind/route.ts": { asks: 1, why: "Remind previews, counts and reaches nobody who has not accepted the group, but for the lead and admins" },
  "lib/courses/allocationPublish.ts": { asks: 0, was: 1, why: "Send groups' \"no longer in your group\" email names nobody to a group they were never named in: never accepted, accepted by the move out of it, told from its ask, or accepted another group only after they left it; decided once, on the press that tells them they moved, and a retry of a failed email never asks again; \"Who has joined\" waits for their yes (`groupAnswerAsked`)" },
  "lib/courses/staffMove/plan.ts": { asks: 1, why: "a staff move's emails: both groups are told only of somebody named to them, asked of the seat before the move, which a staff move gives no acceptance" },
  "lib/courses/visit/plan.ts": { asks: 1, why: "a visit's emails, and the visits Remove and a session called off end: no group's facilitators are told of somebody who has not accepted their group" },
  "lib/courses/joiningOnline/seat.ts": { asks: 1, why: "joining online tells the group's facilitators of nobody who has not accepted the group" },
  "lib/courses/excused/decide.ts": { asks: 1, why: "approving a week excused tells the group's facilitators of nobody who has not accepted the group" },
  "lib/courses/excused/page.ts": { asks: 1, why: "the page says the approval tells the facilitators only where it does" },
  "lib/courses/cantMakeIt/seat.ts": { asks: 2, why: "Can't make it on an intake's course: somebody asked to accept their group says it only once accepted, and its email names to the group's facilitators nobody who has not accepted" },
  "lib/courses/fourChoices/swap.ts": { asks: 1, why: "the person's own swap: somebody asked to accept their group who has not is told to answer first, so no swap's email names them" },
  "lib/courses/fourChoices/intake.ts": { asks: 1, why: "who has the four choices on an intake's course: nobody asked to accept their group who has not, so nothing of theirs names them to a facilitator" },
};
const NAMED = /\bplacementIsNamedTo\s*\(/g;
const WAS_NAMED = /\bplacementWasNamedIn\s*\(/g;

const KINDS = ["shown", "told", "board", "staff", "writer"];
const SHOWN = /\bplacementIsShownTo\s*\(/g;
const TOLD = /\bplacementIsTold\s*\(/g;

/**
 * The questions made of `placementIsTold`, beside it in the rule's home:
 * every call of one outside it is counted on its file's entry (`derived`).
 * `groupAnswerAsked` (a told seat asked to accept its group and not yet
 * answered) joined with the group email that takes an answer.
 */
const DERIVED = ["groupToldAbout", "movedSinceTold", "groupAnswerAsked"];
const callsOf = (code, name) => [...code.matchAll(new RegExp(`\\b${name}\\s*\\(`, "g"))].length;
const importsFromRule = (code, name) =>
  new RegExp(`import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*"@/lib/firestore/courseEnrolments"`).test(code);

describe("every reader of placements says what it does about a placement Publish has not told", () => {
  const files = [...walkSource(SRC)];
  const readers = files.filter((file) => ADDRESSES.test(codeOf(file))).map(inSrc).sort();

  test("the scan is reading: it finds the readers this file knows by name", () => {
    assert.ok(readers.length >= 25, `only ${readers.length} readers were found`);
    for (const known of [
      "app/api/courses/me/route.ts",
      "features/courses/runAccess.ts",
      "lib/courses/registerAccess.ts",
      "lib/firestore/courseDeletion.ts",
    ]) {
      assert.ok(readers.includes(known), `${known} addresses the collection and the scan did not see it`);
    }
    assert.ok(!readers.includes(RULE_HOME), "the rule's own module reads a placement");
  });

  test("each one is listed, and every entry is a file that still reads placements", () => {
    assert.deepEqual(
      readers.filter((file) => !Object.hasOwn(READERS, file)),
      [],
      "These read placements and are not in READERS. A placement an admin made is shown to " +
        "nobody but an admin until Publish has told its owner: decide what each does about one, " +
        "ask placementIsShownTo or placementIsTold where it shows or sends, and list it.",
    );
    assert.deepEqual(Object.keys(READERS).filter((file) => !readers.includes(file)), []);
  });

  for (const [file, entry] of Object.entries(READERS)) {
    test(`${file} does what its entry says`, () => {
      assert.ok(KINDS.includes(entry.kind), `\`${entry.kind}\` is not a kind`);
      assert.ok(typeof entry.why === "string" && entry.why.length >= 40, "a reason is missing or too short to be one");
      const code = codeOf(join(SRC, ...file.split("/")));
      const shown = [...code.matchAll(SHOWN)].length;
      const told = [...code.matchAll(TOLD)].length;
      if (entry.kind === "shown" || entry.kind === "told") {
        const question = entry.kind === "shown" ? "placementIsShownTo" : "placementIsTold";
        assert.ok(Number.isInteger(entry.asks) && entry.asks > 0, "says how many times it asks");
        assert.equal(
          entry.kind === "shown" ? shown : told,
          entry.asks,
          `It does not ask ${question} the number of times its entry says. A reader that shows a ` +
            "placement without asking shows it before its owner was told.",
        );
        assert.equal(entry.kind === "shown" ? told : shown, 0, "it asks the other question as well");
        assert.match(
          code,
          new RegExp(`import\\s*\\{[^}]*\\b${question}\\b[^}]*\\}\\s*from\\s*"@/lib/firestore/courseEnrolments"`),
          "it asks a question of its own instead of the collection's",
        );
        if (entry.kind === "shown") {
          // Who is asking is the session's own role, worked out in the file.
          assert.equal(
            [...code.matchAll(/\bplacementIsShownTo\s*\(\s*[\w.]+\s*,\s*(?:\{\s*isAdmin(?:\s*:\s*[^}]+)?\s*\}|viewer)\s*\)/g)].length,
            entry.asks,
            "each time it asks, it has to ask about the caller's own role",
          );
        }
      } else {
        // The board and a writer show nobody a placement. One may ask whether
        // a seat was told, to keep a told seat told through a move or to
        // decide what a press sends, as many times as its entry says.
        assert.equal(shown, 0, "it is not listed as a reader that shows, and it asks the question");
        assert.ok(entry.told === undefined || (Number.isInteger(entry.told) && entry.told > 0), "`told` is a count");
        assert.equal(
          told,
          entry.told ?? 0,
          "It asks placementIsTold a number of times its entry does not say. A file of the board or a writer that " +
            "asks whether a seat was told says how many times, and why.",
        );
        if (told > 0) assert.ok(importsFromRule(code, "placementIsTold"), "it asks a question of its own instead of the collection's");
        assert.ok(Array.isArray(entry.proof) && entry.proof.length > 0, "names what the file has to contain");
        for (const literal of entry.proof) {
          assert.ok(code.includes(literal), `its reason is about \`${literal}\`, which the file no longer contains`);
        }
      }
      // The two questions made of the rule, counted on any kind of entry.
      for (const name of Object.keys(entry.derived ?? {})) {
        assert.ok(DERIVED.includes(name), `\`${name}\` is not one of the questions made of the rule`);
      }
      for (const name of DERIVED) {
        const asked = callsOf(code, name);
        assert.equal(asked, entry.derived?.[name] ?? 0, `It asks ${name} a number of times its entry does not say.`);
        if (asked > 0) assert.ok(importsFromRule(code, name), `it asks a ${name} of its own instead of the collection's`);
      }
    });
  }

  test("nothing asks the question without being a listed reader, or a caller of a helper that is one", () => {
    const asking = files
      .filter((file) => [...codeOf(file).matchAll(SHOWN)].length + [...codeOf(file).matchAll(TOLD)].length > 0)
      .map(inSrc)
      .filter((file) => file !== RULE_HOME)
      .sort();
    assert.deepEqual(
      asking,
      Object.entries(READERS)
        .filter(([, entry]) => entry.kind === "shown" || entry.kind === "told" || (entry.told ?? 0) > 0)
        .map(([file]) => file)
        .sort(),
    );
  });

  test("nothing asks a question made of the rule without being a listed reader that counts it", () => {
    const asking = files
      .filter((file) => DERIVED.some((name) => callsOf(codeOf(file), name) > 0))
      .map(inSrc)
      .filter((file) => file !== RULE_HOME)
      .sort();
    assert.ok(asking.length >= 3, `only ${asking.length} files ask a question made of the rule`);
    assert.deepEqual(
      asking,
      Object.entries(READERS)
        .filter(([, entry]) => Object.values(entry.derived ?? {}).some((count) => count > 0))
        .map(([file]) => file)
        .sort(),
      "These ask groupToldAbout or movedSinceTold and are not readers that say how many times: list them.",
    );
  });

  test("every caller of the register's loader hands it the caller's own role", () => {
    const callers = files
      .map((file) => [inSrc(file), codeOf(file)])
      .filter(([file, code]) => file !== "lib/courses/registerAccess.ts" && /\bloadRegisterMembers\s*\(/.test(code));
    assert.ok(callers.length >= 2, `only ${callers.length} callers of loadRegisterMembers were found`);
    for (const [file, code] of callers) {
      const calls = [...code.matchAll(/\bloadRegisterMembers\s*\(([^)]*)\)/g)];
      for (const [, args] of calls) {
        // Whether the caller is an admin, from the gate; and, where the rows
        // are named for the caller, the session's own role (the names rule).
        // A caller about one session may hand its week after it, for the rows
        // of that week (`forWeek`).
        assert.match(
          args,
          /,\s*\{\s*isAdmin\s*:\s*gated\.isAdmin\s*,\s*staff\s*:\s*gated\.isAdmin(?:\s*\|\|\s*gated\.leadsProgramme)?\s*(?:,\s*role\s*:\s*(?:actor|gated)\.role\s*)?\}\s*(?:,\s*(?:session\.)?weekNumber\s*)?$/,
          `${file} calls it without the caller's role, or without saying whether they are staff of the intake (\`placementIsNamedTo\`)`,
        );
      }
    }
  });

  test("every reader that shows a placement says who it names, and every file that asks who is named is one", () => {
    const shownFiles = Object.entries(READERS).filter(([, entry]) => entry.kind === "shown").map(([file]) => file);
    assert.deepEqual(shownFiles.filter((file) => !Object.hasOwn(NAMING, file)), [], "These show a placement and do not say who they name.");
    assert.deepEqual(Object.keys(NAMING).filter((file) => !Object.hasOwn(READERS, file)), [], "NAMING lists a file that reads no placement.");
    const asking = files
      .filter((file) => [...codeOf(file).matchAll(NAMED)].length + [...codeOf(file).matchAll(WAS_NAMED)].length > 0)
      .map(inSrc)
      .filter((file) => file !== RULE_HOME)
      .sort();
    assert.deepEqual(asking, Object.entries(NAMING).filter(([, entry]) => entry.asks !== undefined).map(([file]) => file).sort());
    for (const [file, entry] of Object.entries(NAMING)) {
      const ways = ["asks", "own", "staff", "never", "beside", "reaches", "via"].filter((way) => entry[way] !== undefined);
      assert.equal(ways.length, 1, `${file} says one way it goes`);
      const code = codeOf(join(SRC, ...file.split("/")));
      if (entry.asks !== undefined) {
        assert.ok(typeof entry.why === "string" && entry.why.length >= 40, `${file}: a reason`);
        assert.equal([...code.matchAll(NAMED)].length, entry.asks, `${file} asks placementIsNamedTo a number of times its entry does not say`);
        assert.equal([...code.matchAll(WAS_NAMED)].length, entry.was ?? 0, `${file} asks placementWasNamedIn a number of times its entry does not say`);
        // Each time, about whether the reader is staff of the intake.
        assert.equal(
          [...code.matchAll(/\bplacementIsNamedTo\s*\(\s*[\w.]+\s*,\s*\{\s*staff(?:\s*:\s*[^}]+)?\s*\}\s*\)/g)].length,
          entry.asks,
          `${file} asks placementIsNamedTo without saying whether the reader is staff`,
        );
        if (entry.asks + (entry.was ?? 0) > 0) {
          assert.match(code, /import\s*\{[^}]*\bplacement(?:IsNamedTo|WasNamedIn)\b[^}]*\}\s*from\s*"@\/lib\/firestore\/courseEnrolments"/, `${file} asks a rule of its own`);
        }
      } else if (entry.staff !== undefined || entry.via !== undefined) {
        for (const literal of entry.staff ?? entry.via) assert.ok(code.includes(literal), `${file}: its reason is about \`${literal}\`, which it no longer contains`);
      } else {
        const why = entry[ways[0]];
        assert.ok(typeof why === "string" && why.length >= 20, `${file}: a reason`);
      }
    }
  });

  test("who is named is one rule: an asked seat that has not accepted is named to staff alone, and a group left unless accepted by the move out of it", () => {
    const code = codeOf(join(SRC, ...RULE_HOME.split("/")));
    assert.match(
      code,
      /export function placementIsNamedTo\([\s\S]*?\{\s*return viewer\.staff \|\| enrolment\.groupReplyBy === undefined \|\| enrolment\.groupAcceptedAt !== undefined;\s*\}/,
    );
    assert.match(
      code,
      // CHANGED ON PURPOSE (twice): an acceptance of another group names them in a group they left only if made before
      // they left it, and when they left it is worked out here (`leftGroupAt`), never by a caller: the week their
      // record says, else the told moment while the group told about is that group; when the seat cannot say, never.
      /export function placementWasNamedIn\([\s\S]*?\{\s*if \(!placementIsNamedTo\(enrolment, \{ staff: false \}\)\) return false;\s*if \(enrolment\.groupId === fromGroupId\) return true;\s*if \(settledOutOf === fromGroupId\) return false;\s*const accepted = enrolment\.groupAcceptedGroupId;\s*if \(enrolment\.groupReplyBy === undefined \|\| accepted === undefined \|\| accepted === fromGroupId\) return true;\s*const leftAt = leftGroupAt\(enrolment, fromGroupId, run\);\s*return leftAt !== null && enrolment\.groupAcceptedAt !== undefined && enrolment\.groupAcceptedAt\.getTime\(\) < leftAt\.getTime\(\);\s*\}/,
    );
    // When they left: the record of weeks first, dated by the run; else the told moment, while told about that group.
    const left = /export function leftGroupAt\([\s\S]*?\n\}/.exec(code)?.[0] ?? "";
    for (const clause of [
      "groupForWeek(enrolment, week) === groupId",
      "weekOpensOn(run, lastIn + 1)",
      "placementIsTold(enrolment) && enrolment.allocatedEmailAt instanceof Date && groupToldAbout(enrolment) === groupId",
    ]) {
      assert.ok(left.includes(clause), `leftGroupAt no longer asks ${clause}`);
    }
  });

  test("the rule is two functions, and an admin is the only viewer shown an untold placement", () => {
    const code = codeOf(join(SRC, ...RULE_HOME.split("/")));
    assert.match(code, /export function placementIsTold\(/);
    assert.match(code, /export function placementIsShownTo\(/);
    assert.match(code, /if \(enrolment\.role !== "learner"\) return true;/);
    assert.match(code, /if \(enrolment\.selfEnrolled\) return true;/);
    assert.match(code, /return enrolment\.allocatedEmailAt instanceof Date;/);
    assert.match(code, /return viewer\.isAdmin \|\| placementIsTold\(enrolment\);/);
  });

  test("the two questions made of the rule are made of it: the group a told seat was told about, and a move since", () => {
    const code = codeOf(join(SRC, ...RULE_HOME.split("/")));
    // Told before the group was kept: told about the group it is in.
    assert.match(code, /export function groupToldAbout\([^)]*\)[^{]*\{\s*return enrolment\.toldGroupId \?\? enrolment\.groupId;\s*\}/);
    const moved = /export function movedSinceTold\([\s\S]*?\n\}/.exec(code)?.[0] ?? "";
    for (const clause of [
      'enrolment.role === "learner"',
      'enrolment.status === "active"',
      "enrolment.groupId !== null",
      "placementIsTold(enrolment)",
      "enrolment.groupId !== groupToldAbout(enrolment)",
    ]) {
      assert.ok(moved.includes(clause), `movedSinceTold no longer asks ${clause}`);
    }
  });
});
