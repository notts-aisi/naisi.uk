/**
 * WHAT EACH EMULATOR BROWSER SPEC DRIVES, as `src/app` keys: the same form a
 * fixture SPEC's `covers` takes (`{ routes, pages }`, a key being the path
 * under `src/app` with `/route.ts` or `/page.tsx` taken off, route groups
 * kept), so the end-to-end coverage map reads both suites the same way
 * (`tests/e2e-coverage-map.test.mjs`).
 *
 * The specs cannot export it themselves: importing one runs its tests. So the
 * list sits here, beside `steps.mjs`, and is held to the specs in both
 * directions: every spec file has an entry and every entry a spec; every key
 * is a real route (under `routes`) or page (under `pages`); and every key must
 * be a path the spec, or a helper it imports from this folder, really writes
 * down and passes on (`tests/lib/emulatorSpecRequests.mjs` reads them), so a
 * key claimed from memory fails. A key belongs here only when the spec gets a
 * real answer from it: a request the spec makes only to see it refused, or an
 * address only ever used as the start of a longer one, is not driving it.
 */
export const COVERS = {
  "admin.spec.mjs": {
    routes: [
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails/send",
    ],
    pages: [
      "/(app)/admin/courses/[courseId]",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/review",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]",
      "/(public)/courses/[courseId]",
    ],
  },
  "applicant.spec.mjs": {
    routes: [
      "/api/admissions/forms/[roundId]/intakes/[intakeId]/application",
      "/api/admissions/forms/[roundId]/intakes/[intakeId]/application/send",
    ],
    pages: ["/(app)/profile", "/(auth)/login", "/(auth)/register", "/(public)/applications/[roundId]/[intakeId]", "/(public)/apply/[roundId]/[intakeId]"],
  },
  "approvals.spec.mjs": {
    routes: [],
    pages: ["/(app)/admin/(admin-only)"],
  },
  "details.spec.mjs": {
    routes: [
      "/api/admissions/forms/[roundId]/intakes/[intakeId]/application",
      "/api/admissions/forms/[roundId]/intakes/[intakeId]/application/access-requirements",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/test",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/intake/confirmation-test",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/access-markers",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/access-requirements",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails/test",
    ],
    pages: [
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/review",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]",
      "/(public)/applications/[roundId]/[intakeId]",
    ],
  },
  "editor.spec.mjs": {
    routes: [
      "/api/courses/[courseId]/details",
      "/api/courses/[courseId]/public-page",
      "/api/courses/runs/[runId]/guide/[doc]/save",
      "/api/courses/runs/[runId]/weeks/[weekId]/bring-in",
      "/api/courses/runs/[runId]/start-from",
      "/api/courses/runs/[runId]/weeks/[weekId]/editor",
      "/api/courses/runs/[runId]/weeks/[weekId]/ready",
      "/api/courses/runs/[runId]/weeks/[weekId]/see-as",
    ],
    pages: [
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks",
      "/(app)/edit/[runId]/course/details",
      "/(app)/edit/[runId]/course/public-page",
      "/(app)/edit/[runId]/pages/[page]",
      "/(app)/edit/[runId]/weeks/[weekId]",
      "/(app)/see-as/[runId]/[role]/start-here",
      "/(app)/see-as/[runId]/[role]/weeks/[n]",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/history",
    ],
  },
  "lead.spec.mjs": {
    routes: [
      "/api/admissions/forms/[roundId]/intakes/[intakeId]/facilitate",
      "/api/admissions/forms/[roundId]/intakes/[intakeId]/facilitate/send",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/add",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/find",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/invite",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/invite/test",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/setup",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/setup/reviewers",
      "/api/courses/facilitating/invitations/[inviteId]",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/[uid]",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/[uid]/decide",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/test",
      "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/[uid]/resend",
    ],
    pages: [
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/facilitators",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/ready",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/review",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]",
      "/(app)/learn/facilitate/invited/[inviteId]",
      "/(public)/applications/[roundId]/[intakeId]",
      "/(public)/applications/[roundId]/[intakeId]/facilitate",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/people/facilitate/[uid]",
    ],
  },
  "negative.spec.mjs": {
    routes: ["/api/admissions/forms/[roundId]/intakes/[intakeId]/application/ranking"],
    pages: [
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/review",
      "/(public)/applications/[roundId]/[intakeId]",
      "/(public)/apply/[roundId]/[intakeId]",
    ],
  },
  "people.spec.mjs": {
    // The intake's own route answers the two role presses here, but the spec drives one of the many changes it takes
    // (who leads), so the route stays a written-down gap in the coverage map until the screens that configure an
    // intake are run.
    routes: [],
    pages: [
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/people",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]",
    ],
  },
  "reviewer.spec.mjs": {
    routes: [],
    pages: [
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/review",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]",
    ],
  },
  "smoke.spec.mjs": {
    routes: [],
    pages: ["/(app)/profile", "/(auth)/login"],
  },
  "waiting.spec.mjs": {
    routes: ["/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/let-through"],
    pages: [
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/ready",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/review",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]",
      "/(public)/applications/[roundId]/[intakeId]",
      "/(public)/apply/[roundId]/[intakeId]",
    ],
  },
  "waitingtwo.spec.mjs": {
    routes: [],
    pages: [
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/ready",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/review",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]",
      "/(public)/applications/[roundId]/[intakeId]",
    ],
  },
  "coursework.spec.mjs": {
    routes: [],
    pages: [
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/coursework",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/home",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/coursework/[uid]",
    ],
  },
  "session.spec.mjs": {
    routes: ["/api/courses/groups/[groupId]/session-report"],
    pages: [
      "/(app)/learn/[runId]/group/[groupId]/register",
      "/(app)/learn/[runId]/group/[groupId]/report",
      "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys/reports",
      "/(app)/learn/[runId]",
      "/(app)/learn/[runId]/weeks/[n]",
      "/(app)/learn/[runId]/progress",
    ],
  },
};
