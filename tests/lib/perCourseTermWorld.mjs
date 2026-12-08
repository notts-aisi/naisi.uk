/**
 * Autumn's combined form after decision day, and beside it a term whose
 * courses each take their own applications, for the suites about the second
 * kind of term.
 *
 * Built on `tests/lib/handoverWorld.mjs` (the real handlers, Autumn's form,
 * the course runs). Autumn is exactly `namedSeed()`: nothing of it is changed
 * here. On top of it:
 *
 *  - SPRING 2027 (`TERM`), a per-course term (`formVersion: 3`) with two
 *    intakes. `INTAKE` is the AGI Strategy course, whose run is the AGI
 *    course's draft Spring run (`RUN.agiSpring`); Tess leads it and Lloyd
 *    reviews it, and it takes applications now, until the end of January.
 *    `INTAKE_TWO` is another course with its own run (`RUN_TWO`), still a
 *    draft, led by Nadia.
 *  - One question set scoped to that intake, so a later term can start from
 *    its questions.
 *  - The two courses say what kind they are. The pre-course says nothing, as
 *    every course made before courses had a kind.
 *
 * The cast, by what each is on Spring 2027:
 *
 *  - `zach`, an admin;
 *  - `tess`, the intake's lead (SU-recognised committee), who leads
 *    Technical AI Safety and the incubator on Autumn too;
 *  - `lloyd`, the intake's reviewer, who reviews AGI Strategy on Autumn;
 *  - `claudia`, the lead of another programme: AGI Strategy on Autumn, whose
 *    run is the Autumn run, and nothing on Spring;
 *  - `nadia`, the lead of Spring's OTHER intake (Alignment Research, its own
 *    course and run): she has a role on the term, so the term's own check
 *    lets her in, and only her role on each intake decides what she reads;
 *  - `yusuf`, SU-recognised committee named on nothing here;
 *  - `nobody`, a member on nothing;
 *  - and a view-as session, which a suite asks for with `{ viewAs: true }`.
 */
import { session, userDoc } from "./applicationsSmallTerm.mjs";
import { AGI, COURSE, GRID, ROUND, RUN, namedSeed, runDoc } from "./handoverWorld.mjs";

export { AGI, COURSE, GRID, ROUND, RUN };

export const TERM = "spring-2027__t3rm0001";
export const INTAKE = "agi-strategy-fellowship-sp27";
export const INTAKE_SET = "agi-strategy-sp27-qs01";

/** Spring's second intake: another course, its own run, led by Nadia. */
export const INTAKE_TWO = "alignment-research-sp27";
export const COURSE_TWO = "alignment-research__c0urse04";
export const RUN_TWO = "alignment-research-spring-2027__run00005";

/** While Spring takes applications. */
export const WHILE_SPRING_OPEN = new Date("2027-01-10T12:00:00Z");
const OPENS = new Date("2027-01-04T09:00:00Z");
const APPLY_BY = new Date("2027-01-31T23:59:00Z");

/** One question, stored the way the editor stores one. */
export const question = (id, text, over = {}) => ({
  id,
  text,
  help: "",
  type: "long",
  options: [],
  optionsFromRanking: false,
  wordLimit: null,
  required: true,
  scored: true,
  ...over,
});

/** Spring's AGI Strategy intake, as the writer stores one, with `over` laid on top. */
export function intakeEntry(over = {}) {
  return {
    kind: "fellowship",
    name: "AGI Strategy Fellowship",
    shortName: "AGI Strategy",
    pitch: "",
    facts: "",
    starts: "",
    places: 24,
    groupCount: null,
    groupSize: "",
    leadUid: "tess",
    reviewerUids: ["lloyd"],
    useScores: true,
    closed: false,
    runId: RUN.agiSpring,
    courseId: COURSE.agi,
    crest: null,
    emailWording: {},
    opensAt: OPENS,
    applyBy: APPLY_BY,
    resultsBy: "2027-02-06",
    week1: "2027-02-08",
    joinMode: "form",
    applications: "open",
    ...over,
  };
}

/** A per-course term as the writer stores one, with `over` laid on top. */
export function termDoc(over = {}) {
  return {
    kind: "enrolment",
    label: "Spring 2027",
    slug: "spring-2027",
    blurb: "",
    academicYear: "2026/27",
    status: "draft",
    opensAt: null,
    closesAt: null,
    decisionsByDate: null,
    stageIds: [],
    availabilityGrid: GRID,
    applicationCounts: { draft: 0, submitted: 0 },
    // Who the term names, as a combined form keeps the union.
    reviewerUids: ["tess", "lloyd", "nadia"],
    finalDeciderUid: null,
    reminderOffsets: [],
    outcomeRunIds: [],
    archived: false,
    authorUid: "zach",
    createdAt: new Date("2026-11-20T10:00:00Z"),
    formVersion: 3,
    startsOn: "2027-01-25",
    endsOn: "2027-03-26",
    sharedLockedAt: null,
    programmeIds: [INTAKE, INTAKE_TWO],
    programmes: {
      [INTAKE]: intakeEntry(),
      [INTAKE_TWO]: intakeEntry({
        name: "Alignment Research",
        shortName: "Alignment Research",
        leadUid: "nadia",
        reviewerUids: [],
        runId: RUN_TWO,
        courseId: COURSE_TWO,
        applications: "draft",
      }),
    },
    questionSetIds: [INTAKE_SET],
    ...over,
  };
}

/**
 * The whole world: Autumn as `namedSeed()` leaves it, and Spring 2027 beside
 * it. `term` changes Spring's document and `over` adds or replaces whole
 * documents.
 */
export function termSeed({ term = {}, over = {} } = {}) {
  const seed = namedSeed();
  seed[`admissionRounds/${TERM}`] = termDoc(term);
  seed[`admissionRounds/${TERM}/questionSets/${INTAKE_SET}`] = {
    roundId: TERM,
    role: "stream",
    scope: { type: "programme", programmeId: INTAKE },
    label: "AGI Strategy",
    intro: "",
    applicantLine: "Two questions about strategy.",
    questions: [question("scenario", "Describe a scenario you think is under-discussed."), question("policy", "Pick a policy you would change.")],
  };
  seed[`courses/${COURSE.agi}`] = { ...seed[`courses/${COURSE.agi}`], kind: "fellowship", colour: "agi-strategy" };
  seed[`courses/${COURSE.tais}`] = { ...seed[`courses/${COURSE.tais}`], kind: "fellowship", colour: "technical-ai-safety" };
  seed[`courses/${COURSE_TWO}`] = { title: "Alignment Research", status: "published", kind: "incubator", colour: "alignment" };
  seed[`courseRuns/${RUN_TWO}`] = runDoc({
    courseId: COURSE_TWO,
    courseTitle: "Alignment Research",
    label: "Spring 2027",
    status: "draft",
    startDate: "2027-02-08",
  });
  seed["users/nadia"] = userDoc(session("nadia", "committee", true, "Nadia Hassan"));
  return { ...seed, ...over };
}
