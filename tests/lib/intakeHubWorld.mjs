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

/** A third group of the Spring run, Fridays, which Tomas facilitated: archived by `fourMoreStates`. */
export const FRIDAYS = "agi-spring-2027-fridays__grp00011";
/** Tue 9 Feb 2027, noon in London: the day of Spring Tuesdays' first session, before it starts. */
export const WEEK_ONE_DAY = new Date("2027-02-09T12:00:00Z");

/**
 * FOUR MORE STATES OF SOMEBODY ON THE SPRING RUN, laid on the world after a
 * reset, each through the product's own writer where one can make it here:
 *
 *  - KAI, who facilitates Spring Thursdays, also takes part in Spring
 *    Tuesdays, told their group. Written as Publish leaves a told seat
 *    (`allocatedEmailAt`): Publish's press is the older allocation page's
 *    whole flow (the board, its notes, a test to the presser) and emails
 *    everybody placed, which is more than one seat needs.
 *  - TOMAS facilitated Spring Fridays, which is archived. The group is
 *    written as the Groups tab's "Add a group" writes one (that route does not
 *    take an intake on this branch), and archived by the product's own
 *    writer, the group's archive route, pressed by an admin before the run's
 *    first session.
 *  - RHEA is a track lead of the run, appointed by the product's own writer,
 *    the run's roles route, pressed by an admin.
 *  - IRIS, committee, is given Spring Tuesdays' first session to cover, by
 *    the product's own writer, the register's cover route, pressed by the
 *    intake's lead on the session's day. It emails Iris, as it does on any
 *    run; that email is cleared here, so a suite counts only its own.
 *
 * `setTime(ms)` moves the suite's clock; the clock is left on the day of
 * the session.
 */
export async function fourMoreStates({ world, call, courseRoute }, setTime) {
  world.db.seed("users/tomas", account("tomas", "Tomas Rey"));
  world.db.seed("users/rhea", account("rhea", "Rhea Vance", "committee", true));
  world.db.seed("users/iris", account("iris", "Iris Walker", "committee", false));
  world.db.seed(`courseEnrolments/${SPRING}__kai`, {
    runId: SPRING,
    courseId: COURSE.agi,
    uid: "kai",
    groupId: TUESDAYS,
    status: "active",
    role: "learner",
    selfEnrolled: false,
    applicationId: null,
    joinedWeekNumber: 1,
    allocatedEmailAt: TOLD_ON,
    attendance: {},
    createdAt: TOLD_ON,
    updatedAt: TOLD_ON,
  });
  world.db.seed(`courseGroups/${FRIDAYS}`, groupDoc({ runId: SPRING, name: "Spring Fridays", facilitatorUids: ["tomas"], session: springSession(5) }));

  const course = (handler, params, body) => call("zach", handler, params, { body, course: true });
  setTime(new Date("2027-01-15T12:00:00Z").getTime());
  const archive = await courseRoute("groups", "[groupId]", "archive");
  const archived = await course(archive.PATCH, { groupId: FRIDAYS }, { archived: true });
  if (archived.status !== 200) throw new Error(`archiving Spring Fridays answered ${archived.status} ${JSON.stringify(archived.body)}`);

  const roles = await courseRoute("runs", "[runId]", "roles");
  const appointed = await course(roles.POST, { runId: SPRING }, { trackLeadUids: ["rhea"] });
  if (appointed.status !== 200) throw new Error(`appointing Rhea answered ${appointed.status} ${JSON.stringify(appointed.body)}`);

  setTime(WEEK_ONE_DAY.getTime());
  const cover = await courseRoute("groups", "[groupId]", "attendance", "cover");
  const given = await call("tess", cover.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, person: "iris" }, course: true });
  if (given.status !== 200) throw new Error(`giving Iris the session answered ${given.status} ${JSON.stringify(given.body)}`);
  world.mail.length = 0;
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
