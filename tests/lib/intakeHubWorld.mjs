/**
 * An intake's course run in its first weeks, for the suites about the course
 * hub's pages for an intake of a term whose courses each take their own
 * applications (the Messages tab, the Surveys tab's views).
 *
 * Built on the Weeks tab's world (`tests/lib/weeksTabWorld.mjs`: Autumn's AGI
 * Strategy programme names its run, Claudia leads it, the clock at Tue 17 Nov
 * 2026 noon) with Spring 2027 beside it (`termDoc` in
 * `tests/lib/perCourseTermWorld.mjs`): the AGI Strategy intake names the AGI
 * course's Spring run, Tess leads it and Lloyd reviews it, and the term's
 * other intake is Nadia's, on a course and run of its own. On the Spring run
 * there are two groups:
 *
 *  - Spring Tuesdays, which Fern facilitates: Mo and Gwen, told their group;
 *    Keira, placed and not told yet; Milo, who left the run; and Noor, whom
 *    staff took off it.
 *  - Spring Thursdays, which Kai facilitates: Paula and Lena, told.
 *
 * And Pia, accepted onto the intake and in no group. Nothing of Autumn's is
 * changed. Every address is `example.com`.
 */
import { session, userDoc } from "./applicationsSmallTerm.mjs";
import { groupDoc, runDoc } from "./handoverWorld.mjs";
import { account } from "./hubAttendanceWorld.mjs";
import { COURSE_TWO, INTAKE, INTAKE_TWO, RUN_TWO, TERM, termDoc } from "./perCourseTermWorld.mjs";
import { AGI, COURSE, NOW, PROGRAMME_PATH, ROUND, RUN, weeksTabSeed } from "./weeksTabWorld.mjs";

export { AGI, COURSE, COURSE_TWO, INTAKE, INTAKE_TWO, NOW, PROGRAMME_PATH, ROUND, RUN, RUN_TWO, TERM };

export const SPRING = RUN.agiSpring;
export const TUESDAYS = "agi-spring-2027-tuesdays__grp00009";
export const THURSDAYS = "agi-spring-2027-thursdays__grp00010";
export const INTAKE_PATH = `/admin/admissions/forms/${TERM}/programmes/${INTAKE}`;
/** When the Spring run's groups went out. */
export const TOLD_ON = new Date("2027-02-01T18:00:00Z");

/** Spring's people: account name, the group their place names, and how it stands. */
export const SPRING_PEOPLE = {
  mo: ["Mo Lindgren", TUESDAYS, { told: true }],
  gwen: ["Gwen Price", TUESDAYS, { told: true }],
  keira: ["Keira Doyle", TUESDAYS, { told: false }],
  milo: ["Milo Grant", TUESDAYS, { told: true, status: "withdrawn" }],
  noor: ["Noor Hassan", null, { told: false, status: "removed" }],
  paula: ["Paula Grant", THURSDAYS, { told: true }],
  lena: ["Lena Fischer", THURSDAYS, { told: true }],
};

/** Everybody a suite asks as, with what each is on Spring 2027. */
export const PERSONAS = [
  ["zach", "an admin"],
  ["tess", "the intake's lead"],
  ["nadia", "the lead of the term's other intake"],
  ["claudia", "the lead of an Autumn programme, on another run of the same course"],
  ["lloyd", "the intake's reviewer"],
  ["fern", "the facilitator of Spring Tuesdays"],
  ["kai", "the facilitator of Spring Thursdays"],
  ["mo", "a member of Spring Tuesdays, told"],
  ["keira", "a member of Spring Tuesdays, placed and not told yet"],
  ["milo", "a member of Spring Tuesdays who left"],
  ["noor", "a member taken off the intake's run by staff"],
  ["pia", "accepted onto the intake and in no group"],
  ["yusuf", "SU-recognised committee, named on nothing of Spring's"],
  ["nico", "committee the Students' Union does not recognise, named on nothing"],
  ["drew", "a course drafter"],
  ["nobody", "a member on nothing"],
  [null, "somebody signed out"],
];

/** A weekly session on the Spring run's groups: 6pm for two hours, on `weekday` (0 is Sunday). */
const springSession = (weekday) => ({ weekday, startTimeLocal: "18:00", durationMinutes: 120, location: "Room S1", meetingUrl: null, notes: "" });

/** Autumn's world as the Weeks tab's suites have it, and Spring 2027 beside it. */
export function intakeHubSeed() {
  const seed = weeksTabSeed();
  seed[`admissionRounds/${TERM}`] = termDoc();
  seed[`courses/${COURSE_TWO}`] = { title: "Alignment Research", status: "published", kind: "incubator", colour: "alignment" };
  seed[`courseRuns/${RUN_TWO}`] = runDoc({ courseId: COURSE_TWO, courseTitle: "Alignment Research", label: "Spring 2027", status: "draft", startDate: "2027-02-08" });
  seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], startDate: "2027-02-08" };
  seed["users/nadia"] = userDoc(session("nadia", "committee", true, "Nadia Hassan"));
  seed["users/fern"] = account("fern", "Fern Adler");
  seed["users/kai"] = account("kai", "Kai Robertson");
  seed["users/pia"] = account("pia", "Pia Lund");
  seed["users/nico"] = account("nico", "Nico Brennan", "committee", false);
  seed[`courseGroups/${TUESDAYS}`] = groupDoc({ runId: SPRING, name: "Spring Tuesdays", facilitatorUids: ["fern"], session: springSession(2) });
  seed[`courseGroups/${THURSDAYS}`] = groupDoc({ runId: SPRING, name: "Spring Thursdays", facilitatorUids: ["kai"], session: springSession(4) });
  for (const [uid, [name, groupId, place]] of Object.entries(SPRING_PEOPLE)) {
    seed[`users/${uid}`] = account(uid, name);
    seed[`courseEnrolments/${SPRING}__${uid}`] = {
      runId: SPRING,
      courseId: COURSE.agi,
      uid,
      groupId,
      status: place.status ?? "active",
      role: "learner",
      selfEnrolled: false,
      applicationId: null,
      joinedWeekNumber: 1,
      allocatedEmailAt: place.told ? TOLD_ON : null,
      attendance: {},
      createdAt: TOLD_ON,
      updatedAt: TOLD_ON,
    };
  }
  // Accepted onto the intake, in no group yet: a row on the run's list, no place in a group.
  seed[`courseApplications/${SPRING}__pia`] = { runId: SPRING, uid: "pia", status: "accepted" };
  return seed;
}

/** Every element below `element` whose component is called `name`. */
export function findElements(element, name, out = []) {
  if (!element || typeof element !== "object") return out;
  if (Array.isArray(element)) {
    for (const child of element) findElements(child, name, out);
    return out;
  }
  if (typeof element.type === "function" && element.type.name === name) out.push(element);
  for (const value of Object.values(element.props ?? {})) findElements(value, name, out);
  return out;
}
