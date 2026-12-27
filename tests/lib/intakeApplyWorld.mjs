/**
 * A per-course term that is taking applications, for the suites about
 * applying to an intake.
 *
 * Built on `tests/lib/perCourseTermWorld.mjs` (Spring 2027, with the AGI
 * Strategy intake and a second one). On top of it, here:
 *
 *  - dates RELATIVE TO THE REAL CLOCK, because the routes under test read
 *    `new Date()`: the intake opened yesterday and is apply-by in thirty days;
 *  - two shared sections (one with a required long answer held to a word
 *    range, one all-optional choices and the term's one availability grid),
 *    and the AGI intake's own sections (its writing, a link and its time
 *    question);
 *  - the intakes' side documents with their questions OPEN;
 *  - applicants: `bea` and `ines` (members), `wen` (pending, her university
 *    address unchecked) and `rex` (a rejected account). Bea, Ines and Wen
 *    have each said their main campus (kept with their week, and asked on
 *    every application's time step, which stops a send without it); a suite
 *    about a missing one takes it away.
 *
 * Nothing here names a real person. Every address is on a reserved domain.
 */
import { session, userDoc } from "./applicationsSmallTerm.mjs";
import { CAST } from "./handoverWorld.mjs";
import { INTAKE, INTAKE_TWO, TERM, intakeEntry, termSeed } from "./perCourseTermWorld.mjs";

export { INTAKE, INTAKE_TWO, TERM };

export const SHARED_A = "sh-background";
export const SHARED_B = "sh-choices";
export const OWN_A = "own-writing";
export const OWN_TIME = "own-time";
export const OWN_TWO = "own-two";

const DAY = 24 * 60 * 60 * 1000;
export const OPENED = new Date(Date.now() - DAY);
export const APPLY_BY = new Date(Date.now() + 30 * DAY);

CAST.wen = { ...session("wen", "pending", false, "Wen Zhao") };
CAST.rex = session("rex", "rejected", false, "Rex Lamb");

export const q = (id, text, over = {}) => ({
  id,
  text,
  help: "",
  type: "long",
  options: [],
  minWords: null,
  maxWords: null,
  required: true,
  scored: false,
  ...over,
});

const setDoc = (scope, label, questions, over = {}) => ({
  roundId: TERM,
  role: scope.type === "everybody" ? "everybody" : "stream",
  scope,
  label,
  intro: "",
  applicantLine: "",
  timeQuestion: false,
  questions,
  ...over,
});

/**
 * The day the intake's groups go out, as its run stores it: a place's email promises it, and a place is never sent
 * without one. Far ahead of every clock these suites read (their fixed days and the machine's own), so it never passes.
 */
export const GROUPS_OUT = "2099-01-28";
export const setPath = (id) => `admissionRounds/${TERM}/questionSets/${id}`;
export const settingsPath = (intakeId) => `intakeSettings/${TERM}__${intakeId}`;
export const appPath = (uid, intakeId = INTAKE) => `intakeApplications/${TERM}__${intakeId}__${uid}`;
export const rankingPath = (uid) => `termRankings/${TERM}__${uid}`;
export const accessPath = (uid) => `admissionApplicationPrivate/${TERM}__${uid}`;
export const availabilityPath = (uid) => `availability/${uid}`;

/** A long answer of this many words. */
export const words = (n) => Array.from({ length: n }, (_, at) => `word${at}`).join(" ");

/** The seed: Spring 2027 taking applications, with sections, settings and people. */
export function applySeed({ term = {}, intake = {}, over = {} } = {}) {
  const seed = termSeed({
    term: {
      questionSetIds: [SHARED_A, SHARED_B, OWN_A, OWN_TIME, OWN_TWO],
      programmes: {
        [INTAKE]: intakeEntry({ opensAt: OPENED, applyBy: APPLY_BY, ...intake }),
        [INTAKE_TWO]: intakeEntry({
          name: "Alignment Research",
          shortName: "Alignment Research",
          leadUid: "nadia",
          reviewerUids: [],
          runId: "alignment-research-spring-2027__run00005",
          courseId: "alignment-research__c0urse04",
          applications: "open",
          opensAt: OPENED,
          applyBy: APPLY_BY,
        }),
      },
      ...term,
    },
  });
  delete seed[setPath("agi-strategy-sp27-qs01")];
  seed[setPath(SHARED_A)] = setDoc({ type: "everybody" }, "AI and AI safety", [
    q("hope", "What do you hope to get out of this? Say why $x$ matters.", { minWords: 5, maxWords: 40 }),
    q("note", "Anything else?", { type: "short", required: false }),
  ]);
  seed[setPath(SHARED_B)] = setDoc({ type: "everybody" }, "Your week", [
    q("weekgrid", "When are you free?", { type: "grid", required: false }),
    q("how", "How much have you looked into it?", { type: "choice", options: ["Not at all", "A little", "A lot"], required: false }),
    q("done", "Which of these have you done?", { type: "multi", options: ["Python", "PyTorch", "None yet"], required: false }),
  ]);
  seed[setPath(OWN_A)] = setDoc({ type: "programme", programmeId: INTAKE }, "The reading", [
    q("explain", "Explain the reading.", { minWords: 3, maxWords: 30 }),
    q("link", "A link to your work.", { type: "link", required: false }),
  ]);
  seed[setPath(OWN_TIME)] = setDoc({ type: "programme", programmeId: INTAKE }, "Your times", [q("which", "Which evenings suit you best?", { type: "short", required: false })], { timeQuestion: true });
  seed[setPath(OWN_TWO)] = setDoc({ type: "programme", programmeId: INTAKE_TWO }, "The other course", [q("other", "Why this course?", { type: "short" })]);
  seed[settingsPath(INTAKE)] = { termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests: {}, outcomeWording: {}, questionsLockedAt: null };
  seed[settingsPath(INTAKE_TWO)] = { termId: TERM, intakeId: INTAKE_TWO, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests: {}, outcomeWording: {}, questionsLockedAt: null };
  for (const uid of ["bea", "ines", "wen", "rex"]) {
    seed[`users/${uid}`] = userDoc(CAST[uid]);
  }
  // A main campus and no week: the week stays theirs to paint.
  for (const [uid, campus] of [["bea", "jubilee"], ["ines", "university-park"], ["wen", "sutton-bonington"]]) {
    seed[availabilityPath(uid)] = { mainCampus: campus };
  }
  // Wen is waiting to be approved and has not yet checked her university address.
  seed["users/wen"].profile.uniEmailVerifiedAt = null;
  return { ...seed, ...over };
}

export { CAST };
