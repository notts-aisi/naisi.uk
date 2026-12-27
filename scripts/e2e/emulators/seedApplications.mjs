/**
 * THE SECOND HALF OF THE SEED: applications, made through the site's own
 * routes, as the people who apply.
 *
 * A sent application carries a snapshot of the shared answers, a lock stamped
 * on the term and the intake, a confirmation email and more, and all of it is
 * the site's to write. So the seed does not write those documents by hand: it
 * signs each person in against the Auth emulator (the same password
 * exchange the login form makes), takes the session cookie the site hands
 * back, and presses Start, Save and Send through the routes the apply screen
 * uses. What it leaves is what a person's own press would leave.
 *
 * The mail those sends make goes to the catcher; the runner empties it before
 * the specs start.
 *
 * Who applies: Bea, Carl, Dara, Elio and Finn have SENT an application to the
 * Foundations Fellowship; Gus and Hal have STARTED one to the Policy Fellowship and
 * never sent it. The helpers below send one more on the spot, for a spec that
 * needs it made after the specs before it have run.
 */
import { AUTH_EMULATOR_HOST, EMULATOR_WEB_API_KEY, ORIGIN, SEEDED_PASSWORD } from "./config.mjs";
import { INTAKE, PEOPLE, SETS, TERM, WORDS } from "./people.mjs";
import { closeTheClosedIntake } from "./seed.mjs";

const api = (intake) => `${ORIGIN}/api/admissions/forms/${TERM}/intakes/${intake}/application`;

/** A session cookie for a seeded person: a password sign-in on the Auth emulator, then the site's own session route. */
export async function sessionCookieFor(who, origin = ORIGIN) {
  const signIn = await fetch(`http://${AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${EMULATOR_WEB_API_KEY}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: who.email, password: SEEDED_PASSWORD, returnSecureToken: true }),
  });
  const body = await signIn.json();
  if (!signIn.ok || !body.idToken) throw new Error(`the Auth emulator would not sign ${who.uid} in (${signIn.status})`);
  const session = await fetch(`${origin}/api/auth/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ idToken: body.idToken }),
  });
  if (!session.ok) throw new Error(`the site would not open a session for ${who.uid} (${session.status})`);
  const cookie = (session.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).find((c) => c.startsWith("__session="));
  if (!cookie) throw new Error(`no session cookie came back for ${who.uid}`);
  return cookie;
}

async function call(cookie, method, url, body) {
  const res = await fetch(url, { method, headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} answered ${res.status}: ${text.slice(0, 200)}`);
  return text;
}

/** Every application asks the person's main campus on its time step, and is not sent without it. */
const MAIN_CAMPUS = { kind: "campus", campus: "university-park" };

async function fillFoundations(cookie, saying, link = null) {
  const url = api(INTAKE.foundations);
  await call(cookie, "PUT", url, { kind: "start" });
  await call(cookie, "PUT", url, MAIN_CAMPUS);
  await call(cookie, "PUT", url, { kind: "answers", setId: SETS.sharedAbout, answers: { hope: `${saying} ${WORDS.long}` } });
  await call(cookie, "PUT", url, { kind: "answers", setId: SETS.foundationsOwn, answers: { explain: `${saying} ${WORDS.long}`, ...(link ? { link } : {}) } });
}

/** One person's whole application to an intake of the Foundations kind, sent through the site's routes. For a spec that needs one made on the spot. */
export async function sendAsSeeded(who, intake, saying) {
  const cookie = await sessionCookieFor(who);
  const url = api(intake);
  await call(cookie, "PUT", url, { kind: "start" });
  await call(cookie, "PUT", url, MAIN_CAMPUS);
  await call(cookie, "PUT", url, { kind: "answers", setId: SETS.sharedAbout, answers: { hope: `${saying} ${WORDS.long}` } });
  await call(cookie, "PUT", url, { kind: "answers", setId: SETS.foundationsOwn, answers: { explain: `${saying} ${WORDS.long}` } });
  await call(cookie, "POST", `${url}/send`, {});
}

/** One person's whole application to the Policy Fellowship (a shared answer and its own one question), sent through the site's routes. */
export async function sendAsSeededPolicy(who, saying) {
  const cookie = await sessionCookieFor(who);
  const url = api(INTAKE.policy);
  await call(cookie, "PUT", url, { kind: "start" });
  await call(cookie, "PUT", url, MAIN_CAMPUS);
  await call(cookie, "PUT", url, { kind: "answers", setId: SETS.sharedAbout, answers: { hope: `${saying} ${WORDS.long}` } });
  await call(cookie, "PUT", url, { kind: "answers", setId: SETS.policyOwn, answers: { why: saying } });
  await call(cookie, "POST", `${url}/send`, {});
}

/** One person's whole application to the late intake (a shared answer, its own one question and the main campus), sent through the site's routes. */
export async function sendAsSeededLate(who, saying) {
  const cookie = await sessionCookieFor(who);
  const url = api(INTAKE.late);
  await call(cookie, "PUT", url, { kind: "start" });
  await call(cookie, "PUT", url, MAIN_CAMPUS);
  await call(cookie, "PUT", url, { kind: "answers", setId: SETS.sharedAbout, answers: { hope: `${saying} ${WORDS.long}` } });
  await call(cookie, "PUT", url, { kind: "answers", setId: SETS.lateOwn, answers: { why: saying } });
  await call(cookie, "POST", `${url}/send`, {});
}

/** Sends the applications described above. Needs the site up and the people seeded. */
export async function seedApplications(origin = ORIGIN) {
  void origin;
  const senders = [
    [PEOPLE.bea, "Bea writes:"],
    [PEOPLE.carl, "Carl writes:"],
    [PEOPLE.dara, "Dara writes:"],
    [PEOPLE.elio, "Elio writes:"],
    [PEOPLE.finn, "Finn writes:"],
  ];
  for (const [who, saying] of senders) {
    const cookie = await sessionCookieFor(who);
    // Bea writes something in the access-requirements box before she sends (one box for the term), so an
    // admin is shown the marker on her application and none on the others.
    if (who === PEOPLE.bea) {
      await call(cookie, "PUT", api(INTAKE.foundations), { kind: "start" });
      await call(cookie, "PUT", `${api(INTAKE.foundations)}/access-requirements`, { accessRequirements: WORDS.access });
    }
    await fillFoundations(cookie, saying, who === PEOPLE.finn ? WORDS.link : null);
    await call(cookie, "POST", `${api(INTAKE.foundations)}/send`, {});
  }
  // Ivy sends to the closed intake while it is still open, and then it is switched closed.
  const ivy = await sessionCookieFor(PEOPLE.ivy);
  const closedUrl = api(INTAKE.closed);
  await call(ivy, "PUT", closedUrl, { kind: "start" });
  await call(ivy, "PUT", closedUrl, MAIN_CAMPUS);
  await call(ivy, "PUT", closedUrl, { kind: "answers", setId: SETS.sharedAbout, answers: { hope: `Ivy writes: ${WORDS.long}` } });
  await call(ivy, "PUT", closedUrl, { kind: "answers", setId: SETS.closedOwn, answers: { why: "Ivy wanted this course." } });
  await call(ivy, "POST", `${closedUrl}/send`, {});
  await closeTheClosedIntake();
  for (const who of [PEOPLE.gus, PEOPLE.hal]) {
    const cookie = await sessionCookieFor(who);
    await call(cookie, "PUT", api(INTAKE.policy), { kind: "start" });
    await call(cookie, "PUT", api(INTAKE.policy), { kind: "answers", setId: SETS.policyOwn, answers: { why: `${who.displayName} started this and has not sent it.` } });
  }
}

// Run directly by the runner once the site is up.
import { pathToFileURL } from "node:url";
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await seedApplications();
  console.log("[seed] applications sent through the site's routes.");
}
