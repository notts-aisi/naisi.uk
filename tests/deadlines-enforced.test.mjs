/**
 * A DEADLINE SOMEBODY IS TOLD ABOUT IS ENFORCED BY THE WRITE IT BOUNDS.
 *
 * WHY. A deadline that is stored and shown to a person, and that no write
 * refuses past, is a promise the product does not keep. An admission stage's
 * own `closesAt` is the case in point: a stage submit is bounded by the
 * stage's own deadline as well as by the ROUND's window, and the ordinary form
 * asks the same question the routes do. That is the same fairness property the
 * release boundary exists to protect, at the other end of the stage.
 *
 * The shape to avoid is a function that computes a deadline and is only ever
 * read by something that TELLS a person about it. So the guard asks two
 * questions of the tree, and executes the boundary:
 *
 *  1. EVERY STORED DEADLINE is registered. The scan reads the property
 *     declarations under `src/lib` and `src/app/api` for a field whose name
 *     says it is a time limit. Each one says who it binds, where they are
 *     told, and either where it is enforced or, in writing, why nothing
 *     refuses past it. Both directions, per-field counts. A new deadline field
 *     fails here until the question is answered.
 *  2. EVERY FUNCTION THAT COMPUTES ONE has each of its call sites classified as
 *     telling somebody, enforcing a write, or deriving another predicate. Both
 *     directions against the tree, and the sentence that closes the class: a
 *     function with a `tells` site and no `enforces` site FAILS.
 *  3. THE DEADLINE, EXECUTED: `isStageOpenForAnswers` over the boundary, the
 *     stage submit route one millisecond either side of the deadline, the draft
 *     save refusing a change to a closed stage, and the applicant's own view of
 *     the stage carrying the same instant the routes refuse past.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";
import { assertReadable, stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Code only: comments gone, string bodies emptied. See tests/lib/stripSource.mjs. */
function codeOf(file) {
  return stripSource(readFileSync(file, "utf8"));
}

function* walkTs(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walkTs(full);
    else if (/\.tsx?$/.test(entry)) yield full;
  }
}

const rel = (file) => relative(REPO_ROOT, file).split("\\").join("/");

// ---------------------------------------------------------------------------
// 1. Every stored deadline
// ---------------------------------------------------------------------------

/** A name that says "this is a moment something stops being allowed". */
const DEADLINE_NAME = /(clos|due|deadline|expir|lock)/i;
const TIME_SUFFIX = /(At|Date|Until)$/;
/** A property declaration or a type member, which is where a field is named. */
const PROPERTY = /^\s*([A-Za-z_$][\w$]*)\s*\??\s*:/;

/**
 * The one file the scan does not read, and why.
 *
 * `src/lib/devBypass/fixtures.ts` is local-only: it is not committed, so it
 * can exist in a checkout and never exists in CI. A scan that read it would
 * produce a different answer in the two places, which is the one thing a
 * both-directions registry cannot survive.
 */
const NOT_SCANNED = "src/lib/devBypass/";

/**
 * Every deadline-shaped field NAME under `src/lib` and `src/app/api`, with the
 * files that name it.
 *
 * It reads property declarations across both trees rather than only the
 * normalisers in `src/lib/firestore`: `emailVerifications` has no normaliser
 * at all, so its `expiresAt` (told to a person in as many words, and enforced)
 * would not be seen there, and a name can end in `Until`
 * (`universityEmailLockUntil`) as well as `At` or `Date`.
 */
function scanDeadlineNames(assert) {
  const found = new Map();
  for (const root of ["src/lib", "src/app/api"]) {
    for (const file of walkTs(join(REPO_ROOT, root))) {
      const path = relative(REPO_ROOT, file).split("\\").join("/");
      if (path.startsWith(NOT_SCANNED)) continue;
      const raw = readFileSync(file, "utf8");
      const source = codeOf(file);
      assertReadable(raw, source, path, assert);
      for (const line of source.split("\n")) {
        const declared = PROPERTY.exec(line);
        if (!declared) continue;
        const name = declared[1];
        if (!DEADLINE_NAME.test(name) || !TIME_SUFFIX.test(name)) continue;
        found.set(name, (found.get(name) ?? new Set()).add(path));
      }
    }
  }
  return found;
}

/**
 * One entry per deadline-shaped NAME, and one PROMISE per distinct thing that
 * name means. `closesAt` is two promises (a round's and a stage's) and
 * `expiresAt` is three, and they get different answers, which is exactly why
 * the census is not keyed on the name alone.
 *
 * Each promise says:
 *  - `binds`       who is bounded by it, or `null` when it bounds nobody (an
 *                  internal lease, a record of when something happened).
 *  - `told`        the files that put it in front of the person it binds.
 *  - `enforced`    the files that refuse a write past it, with `predicate`,
 *                  the literal each of them must contain.
 *  - `notEnforced` instead of `enforced`, in writing, when nothing refuses. A
 *                  recorded decision rather than an omission, the shape
 *                  `KNOWN_MISSING_INDEXES` uses in the index guard.
 */
const DEADLINE_NAMES = new Map([
  [
    "sharedLockedAt",
    {
      files: [
        "src/lib/applications/intakes/model.ts",
        "src/lib/applications/intakes/normalise.ts",
        "src/lib/applications/intakes/write.ts",
      ],
      promises: [
        {
          of: "when a per-course term's shared sections stopped taking changes",
          binds: null,
          why:
            "A record of a moment that has happened: stamped the first time somebody sends an application " +
            "that answers the term's shared sections. A new term is made with none, and nothing writes one yet.",
          told: [],
          notEnforced:
            "It names a moment already past and bounds no person's write: what it records is that the shared " +
            "questions have been answered, and the editor that will refuse a change after it is not built yet.",
        },
      ],
    },
  ],
  [
    "questionsLockedAt",
    {
      files: [
        "src/lib/applications/intakes/model.ts",
        "src/lib/applications/intakes/normalise.ts",
        "src/lib/applications/intakes/review/settingsWrite.ts",
        "src/lib/applications/intakes/write.ts",
      ],
      promises: [
        {
          of: "when an intake's own questions stopped taking changes",
          binds: null,
          why:
            "A record of a moment that has happened, on the intake's side document: stamped the first time " +
            "somebody sends an application to the intake. A new intake is made with none, and nothing writes one yet.",
          told: [],
          notEnforced:
            "It names a moment already past and bounds no person's write: what it records is that the intake's " +
            "questions have been answered, and the editor that will refuse a change after it is not built yet.",
        },
      ],
    },
  ],
  [
    "locksAt",
    {
      files: ["src/lib/courses/weekWork/model.ts"],
      promises: [
        {
          of: "the week stays open: the programme's close, on the old wire field a page open since before reads",
          binds: "somebody taking part in a programme's week",
          why:
            "Not stored: the week wire's old `locksAt` field now carries the programme's close (`closesAt`, " +
            "`workClosesAt` in `src/lib/courses/weekWork/closes.ts`), the one moment after which a week takes no " +
            "work, so a page drawn before the week stayed open reads a true moment there.",
          told: ["src/lib/courses/weekWork/words.ts"],
          enforced: [
            "src/app/api/courses/runs/[runId]/ticks/[itemId]/route.ts",
            "src/app/api/courses/runs/[runId]/reflections/[promptId]/route.ts",
            "src/app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts",
            "src/app/api/courses/runs/[runId]/written-answers/[answerId]/route.ts",
            "src/app/api/courses/runs/[runId]/written-answers/[answerId]/send/route.ts",
            "src/app/api/courses/runs/[runId]/packs-and-cases/[blockId]/route.ts",
            "src/app/api/courses/runs/[runId]/weeks/[weekId]/submit/route.ts",
            "src/app/api/courses/runs/[runId]/tasks/[taskId]/route.ts",
            "src/app/api/courses/runs/[runId]/tasks/[taskId]/finish/route.ts",
            "src/app/api/courses/runs/[runId]/link-boxes/[boxId]/route.ts",
          ],
          predicate: "assertWeekTakesWork(",
        },
      ],
    },
  ],
  [
    "lockedAt",
    {
      files: ["src/lib/courses/weekWork/model.ts", "src/lib/courses/facilitating/form.ts", "src/lib/courses/facilitating/formStore.ts"],
      promises: [
        {
          of: "when an intake's questions for facilitators stopped taking changes",
          binds: null,
          why:
            "A record of a moment that has happened, on the intake's settings: stamped by the first application to facilitate " +
            "sent. A form is made with none. It is not a deadline for anybody: the form's own closing day is `closesOn`, a civil date.",
          told: [],
          notEnforced:
            "It names a moment already past and bounds no person's write: what it records is that somebody has answered the " +
            "questions, and the form's writer refuses a change to them after it (saveFacilitatorForm).",
        },
        {
          of: "the week stays open: when the programme closed, on the old wire field a page open since before reads",
          binds: null,
          why:
            "A record of a close that has happened, carried to the person's own page as it was drawn before " +
            "the week stayed open; the close itself is `closesAt`'s promise, refused past by every write to the week.",
          told: ["src/features/courses/weekBlocks/BlockWeek.tsx"],
          notEnforced:
            "It names a moment already past: what refuses a write after it is the programme's close, asked by every write route through `assertWeekTakesWork`.",
        },
      ],
    },
  ],
  [
    "closesAt",
    {
      files: [
        // The AI at Nottingham survey's close: a value of its definition.
        "src/lib/aiSurvey/types.ts",
        "src/app/api/admissions/rounds/route.ts",
        "src/lib/admissions/applyRoutes.ts",
        "src/lib/admissions/applyTypes.ts",
        "src/lib/admissions/readiness.ts",
        "src/lib/admissions/reminderSchedule.ts",
        "src/lib/admissions/roundRoutes.ts",
        "src/lib/admissions/stageRelease.ts",
        "src/lib/admissions/window.ts",
        // The application form's editor. `parse.ts` declares the close on the
        // change an admin sends and `write.ts` stores it (null on a new form).
        // Neither tells an applicant the close nor refuses a write past it, so
        // `told` and `enforced` below are as they were.
        "src/lib/applications/editor/parse.ts",
        "src/lib/applications/editor/write.ts",
        // A per-course term is made with the round's own fields, its close
        // null: an intake's deadline is its own `applyBy`, which nothing
        // tells an applicant or enforces until applications are built.
        "src/lib/applications/intakes/write.ts",
        "src/lib/courses/enrolWindow.ts",
        "src/lib/courses/window.ts",
        "src/lib/events/checkIns.ts",
        "src/lib/firestore/admissionRounds.ts",
        "src/lib/firestore/surveys.ts",
        "src/lib/scheduler/jobs/admissionsReminders.ts",
        "src/lib/surveys/create.ts",
        "src/lib/surveys/emails.ts",
        // A survey after an event's: `events/create.ts` writes its close when it
        // is made, and `events/words.ts` names it in its two emails. One its
        // event set up: `events/setUp.ts` writes it (a week after the event,
        // following the event until the survey opens) and `events/after.ts`
        // works it out for the step's preview of the email; the survey's own
        // `isOpen` refuses an answer past it, as for every survey.
        "src/lib/surveys/events/create.ts",
        "src/lib/surveys/events/words.ts",
        "src/lib/surveys/events/setUp.ts",
        "src/lib/surveys/events/after.ts",
        "src/lib/surveys/words.ts",
        // A course's own leaving survey (`courseLeaving.ts`), made by the site
        // with its close null, as every leaving survey is: it has no closing
        // day, and takes answers until an admin closes it by hand.
        "src/lib/surveys/courseLeaving.ts",
        // The anonymous form's (src/lib/anonymousFeedback/): `model.ts` declares
        // its close and `forms.ts` stores it, copied from the survey at the
        // programme's end, which `sending.ts` hands over at its first send.
        "src/lib/anonymousFeedback/forms.ts",
        "src/lib/anonymousFeedback/model.ts",
        "src/lib/surveys/sending.ts",
        // The questions somebody left blank: `blanksStore.ts` hands the survey's
        // close to the email of blanks and refuses a send past it.
        "src/lib/surveys/blanksStore.ts",
        // A facilitator's session report: `model.ts` works out when a
        // session's report closes, which the report route refuses past.
        "src/lib/courses/sessionReports/model.ts",
        // A check-in at the end of a session: `checkIns/open.ts` writes its close
        // (11pm the day after the session, or for one an admin opens late, 11pm
        // the day after it opens) when it is opened, `checkIns/words.ts` names
        // it in its email, and `checkIns/remind.ts` hands it to the reminder the
        // morning after, which names it too.
        "src/lib/surveys/checkIns/open.ts",
        "src/lib/surveys/checkIns/remind.ts",
        "src/lib/surveys/checkIns/words.ts",
        // The programme's close for its weeks' work (the week stays open):
        // `weekWork/model.ts` declares it on where a week stands and on the
        // wire, `own.ts` hands it to every route that writes a week,
        // `readers.ts` to the pages that list people, and the overview and the
        // old Submit hand it on to the person's own page.
        "src/lib/courses/weekWork/model.ts",
        "src/lib/courses/weekWork/own.ts",
        "src/lib/courses/weekWork/readers.ts",
        // The same close, for asking to be excused from a week: `excused/own.ts`
        // hands it to the person's own view, and the ask route
        // (`excused/ask.ts`) refuses an ask past it through `runClosesAt`.
        "src/lib/courses/excused/own.ts",
        "src/app/api/courses/runs/[runId]/overview/route.ts",
        "src/app/api/courses/runs/[runId]/weeks/[weekId]/submit/route.ts",
      ],
      promises: [
        {
          of: "the AI at Nottingham survey's close",
          binds: "a student answering the survey",
          why:
            "The moment after which nobody new may ask for a code and, thirty minutes later, nobody under way " +
            "may save. A value of the survey's definition, not a stored field, so only a scan of declarations " +
            "finds it. An open survey closes itself at this moment whether or not anybody presses anything.",
          told: ["src/app/ai-survey/privacy/page.tsx"],
          enforced: ["src/lib/aiSurvey/store.ts"],
          predicate: "now < closesAt",
        },
        {
          of: "a programme's weeks of work: the week stays open until the programme closes",
          binds: "somebody taking part in a programme's week",
          why:
            "Not stored: worked out from every live group's calendar (`workClosesAt`, the end of the London day N " +
            "days after the run's last session, 14 unless the run's own `workClosesAfterDays` says otherwise) each " +
            "time it is asked, so the line the week page prints and the moment every write is refused past are one reading.",
          told: ["src/lib/courses/weekWork/words.ts", "src/features/courses/weekBlocks/BlockWeek.tsx"],
          enforced: [
            "src/app/api/courses/runs/[runId]/ticks/[itemId]/route.ts",
            "src/app/api/courses/runs/[runId]/reflections/[promptId]/route.ts",
            "src/app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts",
            "src/app/api/courses/runs/[runId]/written-answers/[answerId]/route.ts",
            "src/app/api/courses/runs/[runId]/written-answers/[answerId]/send/route.ts",
            "src/app/api/courses/runs/[runId]/packs-and-cases/[blockId]/route.ts",
            "src/app/api/courses/runs/[runId]/weeks/[weekId]/submit/route.ts",
            "src/app/api/courses/runs/[runId]/tasks/[taskId]/route.ts",
            "src/app/api/courses/runs/[runId]/tasks/[taskId]/finish/route.ts",
            "src/app/api/courses/runs/[runId]/link-boxes/[boxId]/route.ts",
          ],
          predicate: "assertWeekTakesWork(",
        },
        {
          // ADDED with the rule of a course of a per-course term; the entry above is unchanged for every other course.
          of: "a course of a per-course term: its weeks have no close for work, and the week page says so",
          binds: null,
          why:
            "On a run an intake of a per-course term names, the programme's close is dropped (`workCloseOf` in " +
            "`src/lib/courses/weekWork/closes.ts`, read by `workCloseFor`): the close is null and the state says the " +
            "week stays open, so `assertWeekTakesWork` refuses nothing by the clock there, and work after the session " +
            "is told late as everywhere. Every other refusal stays: a pack after the session, a pack the facilitators " +
            "give out, a case already given, a place that has ended, a view-as session.",
          told: ["src/lib/courses/weekWork/words.ts"],
          notEnforced:
            "There is no moment to refuse past: the close is dropped on these courses, so the page " +
            "says the week has no closing day (`NO_CLOSING_DAY`) rather than naming one. A course on the combined " +
            "form keeps the promise above, enforced by every write.",
        },
        {
          of: "an event's door list",
          binds: "the people who run check-in, and anybody checking themselves in with the door code",
          why:
            "An hour after the event ends: until then the door list and the door code take " +
            "check-ins; after it, people who came are added from the event's page, until a " +
            "week after the event.",
          told: [
            "src/lib/events/checkInView.ts",
            "src/app/(app)/events/manage/[id]/check-in/page.tsx",
          ],
          enforced: ["src/app/api/events/[id]/check-ins/route.ts", "src/lib/events/selfCheckIn.ts"],
          predicate: "checkInPhase(",
        },
        {
          of: "an admission round",
          binds: "an applicant",
          why: "The last instant a round accepts a submission of any kind.",
          // The last file in each list is the application form's: its screen
          // prints the close, and its draft save and its send are refused
          // past it through `formWindowRefusal`.
          told: [
            "src/lib/admissions/applyRoutes.ts",
            "src/features/admissions/ApplyFlow.tsx",
            "src/features/applications/apply/ApplicationForm.tsx",
          ],
          enforced: ["src/lib/admissions/applyContext.ts", "src/lib/applications/applicant/window.ts"],
          predicate: "roundWindowState(",
        },
        {
          of: "one stage of an admission round",
          binds: "an applicant",
          why:
            "A stage may close before the round does, which is the weekly-question shape: " +
            "each part is due before the next opens. This is the promise the stage routes " +
            "refuse past, through `isStageOpenForAnswers`.",
          told: [
            "src/lib/scheduler/jobs/admissionsStageRelease.ts",
            "src/features/admissions/ApplyFlow.tsx",
          ],
          enforced: [
            "src/app/api/admissions/rounds/[roundId]/apply/stage/[stageId]/route.ts",
            "src/lib/admissions/applyRoutes.ts",
            "src/app/api/admissions/rounds/[roundId]/apply/submit/route.ts",
          ],
          predicate: "isStageOpenForAnswers(",
        },
        {
          of: "a survey",
          binds: "a person a survey was sent to",
          why:
            "The last instant a survey takes answers: 23:59 in London on the day an admin picked, or earlier when " +
            "an admin closes it by hand. The email and the answer page both name the day.",
          told: [
            "src/lib/surveys/answerView.ts",
            "src/lib/surveys/sending.ts",
            "src/lib/surveys/events/answerView.ts",
            "src/lib/surveys/events/words.ts",
            "src/lib/surveys/blanksView.ts",
            "src/lib/surveys/blanksStore.ts",
            // A check-in's page, its email and its reminder the morning after.
            "src/lib/surveys/checkIns/answerView.ts",
            "src/lib/surveys/checkIns/words.ts",
            "src/lib/surveys/checkIns/remind.ts",
          ],
          enforced: ["src/lib/surveys/answer.ts", "src/lib/surveys/events/store.ts", "src/lib/surveys/blanksStore.ts"],
          predicate: "isOpen(",
        },
        {
          of: "a programme's anonymous form",
          binds: "anybody holding the programme's link to it",
          why:
            "The anonymous keep, change and drop form takes answers until the survey at the programme's end closes: " +
            "that survey's closing time, copied when it is first sent, which fixes it. The form's page names the day.",
          told: ["src/lib/anonymousFeedback/view.ts", "src/lib/anonymousFeedback/readers.ts"],
          enforced: ["src/app/api/feedback/route.ts"],
          predicate: "isFormOpen(",
        },
      ],
    },
  ],
  [
    "checkInClosesAt",
    {
      // An admin's reminder to a group's facilitators from the programme's
      // Check-ins view: `facilitatorReminder.ts` carries the session's window into the email
      // and `words.ts` names it there.
      files: ["src/lib/surveys/checkIns/facilitatorReminder.ts", "src/lib/surveys/checkIns/words.ts"],
      promises: [
        {
          of: "a session's check-in window, as an admin's reminder tells its facilitators",
          binds: "a group's facilitators, opening the session's check-in from the register",
          why:
            "Not stored: the session's own window (`checkInWindow`, until 11pm the day after it) carried into the " +
            "reminder, so the time the email names and the time the open route refuses a facilitator past are one " +
            "reading of the same session.",
          told: ["src/lib/surveys/checkIns/words.ts"],
          enforced: ["src/lib/surveys/checkIns/open.ts"],
          predicate: "openingAt(",
        },
      ],
    },
  ],
  [
    "answersDueAt",
    {
      files: ["src/lib/admissions/applyRoutes.ts", "src/lib/admissions/applyTypes.ts"],
      promises: [
        {
          of: "the applicant's own view of a stage deadline",
          binds: "an applicant",
          why:
            "Not a stored field: `effectiveStageClose` projected onto the applicant's copy of " +
            "the stage, so what the page prints and what the routes refuse past are the same " +
            "value rather than two readings of one document.",
          told: ["src/features/admissions/ApplyFlow.tsx"],
          enforced: [
            "src/app/api/admissions/rounds/[roundId]/apply/stage/[stageId]/route.ts",
            "src/lib/admissions/applyRoutes.ts",
          ],
          predicate: "effectiveStageClose(",
        },
      ],
    },
  ],
  [
    "applicationsCloseAt",
    {
      files: [
        "src/lib/applications/handover/run.ts",
        "src/lib/courses/enrolWindow.ts",
        "src/lib/courses/window.ts",
        "src/lib/firestore/courses.ts",
      ],
      promises: [
        {
          of: "an open-enrol course run",
          binds: "an applicant",
          why: "When a run stops accepting applications from the catalogue.",
          told: ["src/features/courses/fetchCourses.ts"],
          enforced: ["src/app/api/courses/runs/[runId]/apply/route.ts"],
          predicate: "applicationWindow(",
        },
      ],
    },
  ],
  [
    "closingDate",
    {
      files: ["src/lib/aiSurvey/types.ts"],
      promises: [
        {
          of: "the AI at Nottingham survey's close, as a student reads it",
          binds: "a student answering the survey",
          why:
            "The closing day in words (`closesAt` is the same moment as a clock time, and the two are kept in " +
            "step in the survey's definition). It is a value of the definition, not a stored field, so only a " +
            "scan of declarations finds it.",
          told: ["src/app/ai-survey/privacy/page.tsx"],
          enforced: ["src/lib/aiSurvey/store.ts"],
          predicate: "now < closesAt",
        },
      ],
    },
  ],
  [
    "expiresAt",
    {
      files: [
        // The pass a browser holds for the AI at Nottingham survey.
        "src/lib/aiSurvey/pass.ts",
        "src/app/api/admin/site-notice/route.ts",
        "src/app/api/register/resend/route.ts",
        "src/app/api/scheduler/tick/route.ts",
        "src/app/api/verify-email/send/route.ts",
        "src/lib/email/confirmUniEmailVerification.ts",
        "src/lib/firestore/schedulerMarkers.ts",
        "src/lib/firestore/schedulerRuns.ts",
        "src/lib/scheduler/markers.ts",
        "src/lib/siteNotice.ts",
      ],
      promises: [
        {
          of: "the pass a browser holds while it answers the AI at Nottingham survey",
          binds: "a student part way through the survey",
          why:
            "A pass works for 24 hours after its last save, and each save hands back a fresh one. The time " +
            "travels inside the signed pass, in the browser, so that the server stores no time against " +
            "anybody. NOBODY IS TOLD the 24 hours: the page says only to finish on this device.",
          told: [],
          enforced: ["src/lib/aiSurvey/pass.ts"],
          predicate: "x <= now",
        },
        {
          of: "a magic-link token in `emailVerifications`",
          binds: "the person holding the link",
          why:
            "The life of a link in somebody's inbox, and the email says it in words. It has " +
            "no normaliser in `src/lib/firestore`, so only a scan of declarations can " +
            "find it.",
          told: ["src/app/api/verify-email/send/route.ts"],
          enforced: ["src/lib/email/confirmUniEmailVerification.ts"],
          predicate: "expiresAt.toMillis() <= Date.now()",
        },
        {
          of: "a scheduler marker or run-log lease",
          binds: null,
          why:
            "A lease the scheduler claims so two ticks cannot do one job twice, and the " +
            "retention window on its log rows. Both bind a background process.",
          told: [],
          notEnforced:
            "There is nobody to tell and no write of a person's to bound. The lease is read " +
            "by the marker claim itself, which is the enforcement rather than a promise made " +
            "to somebody and then broken.",
        },
        {
          of: "the site notice banner",
          binds: null,
          why:
            "When an admin-scheduled outage banner stops showing. It bounds a piece of " +
            "chrome, not a person's write.",
          told: ["src/app/api/admin/site-notice/route.ts"],
          notEnforced:
            "It IS enforced, in the only sense it has: `normaliseSiteNotice` returns the " +
            "default notice past this instant, so an expired banner stops rendering. There " +
            "is no write of anybody's for it to refuse.",
        },
      ],
    },
  ],
  [
    "dueDate",
    {
      files: [
        "src/app/api/worksheets/circulations/route.ts",
        "src/lib/courses/heldEmailTask.ts",
        "src/lib/courses/unmarkedRegisters.ts",
        // An explainer's task, due when its session starts.
        "src/lib/courses/explainers/task.ts",
        // A week review's follow-up task, due at the group's next session.
        "src/lib/courses/weekReview/followUp.ts",
        "src/lib/courses/weekReview/followUpTask.ts",
        "src/lib/email/worksheetReminderEmails.ts",
        "src/lib/firestore/circulations.ts",
        "src/lib/firestore/courseTasks.ts",
        "src/lib/firestore/tasks.ts",
        "src/lib/scheduler/jobs/nextWeekEmail.ts",
        "src/lib/scheduler/jobs/unmarkedRegisters.ts",
        "src/lib/scheduler/jobs/worksheetDueReminders.ts",
        "src/lib/worksheets/mint.ts",
      ],
      promises: [
        {
          of: "a task or a subtask",
          binds: "an assignee",
          why: "When a committee task is wanted done, shown on the board and in the calendar.",
          told: ["src/features/tasks/components/TaskCard.tsx", "src/lib/email/taskMembership.ts"],
          notEnforced:
            "A task due date is a nudge between colleagues. The board shows an overdue task " +
            "in red and the calendar puts it in the past, and a completer may still tick it: " +
            "refusing the tick would leave the work done and the board saying otherwise. " +
            "There is no fairness property here, because nobody is competing for anything.",
        },
        {
          of: "a circulated worksheet",
          binds: "a recipient",
          why:
            "When a circulated worksheet is wanted back. It is the anchor the due-soon " +
            "reminder slots count back from.",
          told: ["src/lib/email/worksheetReminderEmails.ts"],
          notEnforced:
            "A worksheet due date is a nudge, not a bound, and the product says so: the " +
            "reminder job counts its slots back from this instant and stops, and nothing " +
            "refuses a late answer. What CLOSES a circulation is `status`, an explicit act " +
            "by its staff, and the submit route does refuse a closed one. Enforcing this " +
            "date instead would turn a missed reminder into lost work on a learning exercise.",
        },
      ],
    },
  ],
  [
    "dueAt",
    {
      files: [
        "src/lib/admissions/reminderSchedule.ts",
        "src/lib/firestore/schedulerMarkers.ts",
        "src/lib/reminders/schedule.ts",
        "src/lib/scheduler/jobs/admissionsReminders.ts",
        "src/lib/scheduler/jobs/unmarkedRegisters.ts",
        "src/lib/scheduler/jobs/worksheetDueReminders.ts",
        // The session a person is due at in a week (the week stays open):
        // `weekWork/model.ts` carries it on the week's wire, `own.ts` and
        // `versions.ts` take it in, to keep the version as it stood then.
        "src/lib/courses/weekWork/model.ts",
        "src/lib/courses/weekWork/own.ts",
        "src/lib/courses/weekWork/versions.ts",
        // The same session, handed in to the one function for where a
        // piece of somebody's week stands, which tells late against it.
        "src/lib/courses/coursework/pieceState.ts",
        // The one builder of a piece's facts carries the session as the state reads it, and the
        // person's one door to the team's marks hands it on.
        "src/lib/courses/coursework/pieceFacts.ts",
        "src/lib/courses/coursework/newVersionRead.ts",
        // An intake's Coursework grid hands each person's session to that builder, week by week.
        "src/lib/courses/coursework/gridLoad.ts",
        // Where people stand against an intake's certificate rule hands it to that builder too; a piece handed in
        // late still counts, so it refuses nothing.
        "src/lib/courses/certificateRule/read.ts",
      ],
      promises: [
        {
          of: "the session a person is due at in a week, which late is told against (the week stays open)",
          binds: null,
          why:
            "Not stored: worked out from the group's own calendar (`weekDueOf`, `src/lib/courses/weekWork/sessionDue.ts`). " +
            "It closes nothing: what is added after it is labelled late, with how late, and from it an unsent " +
            "written answer may be read and earlier versions are kept.",
          told: ["src/lib/courses/weekWork/words.ts"],
          notEnforced:
            "On purpose: the owner decided nothing closes at the session (the week stays open until the programme " +
            "closes, which is `closesAt`'s promise and refused past by every write). This moment labels late work and " +
            "opens an unsent answer to its readers; it refuses no write.",
        },
        {
          of: "one slot of a reminder schedule",
          binds: null,
          why:
            "When a reminder slot is owed, computed back from the deadline it is about. It " +
            "bounds a job's own scan, not a person.",
          told: [],
          notEnforced:
            "Nobody is told about a slot: they are told about the deadline it counts back " +
            "from, which is registered under its own name. There is no write of anybody's " +
            "for this to refuse.",
        },
      ],
    },
  ],
  [
    "surveyClosesAt",
    {
      files: ["src/lib/events/checkIns.ts"],
      promises: [
        {
          of: "an event's survey, as check-in reads it",
          binds: "the people who run check-in, adding somebody who came after the door, and a walk-in who left an email",
          why:
            "Not a stored field: the event's survey's close (closed by hand, else its closing time), " +
            "handed to check-in when it is sooner than a week after the event. Nobody more is added as " +
            "having come from then, and a walk-in's email, kept for that survey alone, goes then.",
          told: [
            "src/app/(app)/events/manage/[id]/check-in/page.tsx",
            "src/app/(app)/events/manage/[id]/door/page.tsx",
          ],
          enforced: ["src/app/api/events/[id]/check-ins/route.ts"],
          predicate: "checkInPhase(",
        },
        {
          of: "a facilitator's session report",
          binds: "a group's facilitators, each writing their own report on a session",
          why:
            "A report on a session can be sent and changed from the session's start until the group's next held " +
            "session starts, or for a week after the group's last one, so it is settled before the group meets again.",
          told: ["src/lib/courses/sessionReports/page.ts"],
          enforced: ["src/app/api/courses/groups/[groupId]/session-report/route.ts"],
          predicate: 'session.state === "closed"',
        },
      ],
    },
  ],
  [
    "closedAt",
    {
      files: [
        "src/app/api/worksheets/circulations/[circulationId]/close/route.ts",
        "src/app/api/worksheets/circulations/route.ts",
        "src/lib/firestore/circulations.ts",
        // A survey's: `surveys.ts` declares it and `create.ts` writes it as null
        // on a new survey, as `courseLeaving.ts` does on a course's own leaving
        // survey, and reads it there to leave alone one an admin closed by hand.
        "src/lib/firestore/surveys.ts",
        "src/lib/surveys/create.ts",
        "src/lib/surveys/courseLeaving.ts",
        // A survey after an event's, written as null when it is made, by an
        // admin or by publishing its event (`events/setUp.ts`, which also
        // reads it to know whether the job still has work for the survey).
        "src/lib/surveys/events/create.ts",
        "src/lib/surveys/events/setUp.ts",
        // A check-in's, written as null when it is opened.
        "src/lib/surveys/checkIns/open.ts",
        // An intake's Feedback tab's: `feedbackTab/source.ts` keeps, beside each
        // fixed week, when its last check-in closed (read off each check-in by
        // `closedOn`), for the day the week's heading says. It closes nothing
        // and refuses nothing.
        "src/lib/surveys/feedbackTab/source.ts",
        // The anonymous form's: `model.ts` declares it and `forms.ts` writes it
        // as null when the survey at the end opens the form.
        "src/lib/anonymousFeedback/forms.ts",
        "src/lib/anonymousFeedback/model.ts",
      ],
      promises: [
        {
          of: "a circulation that has been closed",
          binds: null,
          why:
            "A record of WHEN the circulation was closed, written after the fact. The limit " +
            "it looks like is `status`, which the submit route reads.",
          told: ["src/features/worksheets/circulation/SettingsPanel.tsx"],
          notEnforced:
            "It is a record of a past act, not a limit on a future one. The neighbouring " +
            "`status` is what refuses a late submission, and this field only timestamps it.",
        },
        {
          of: "a survey an admin has closed by hand",
          binds: "a person a survey was sent to",
          why:
            "Unlike a circulation's, a survey's is the limit itself: once an admin presses Close (or, on a " +
            "check-in, the group's facilitator presses Close it now) it takes no answer, whatever its closing " +
            "day says, and the answer page says on which day it closed.",
          told: ["src/lib/surveys/answerView.ts", "src/lib/surveys/events/answerView.ts"],
          enforced: ["src/lib/surveys/answer.ts", "src/lib/surveys/events/store.ts"],
          predicate: "isOpen(",
        },
        {
          of: "a programme's anonymous form closed with its survey",
          binds: "anybody holding the programme's link to it",
          why:
            "Closing the survey at a programme's end by hand closes its anonymous form too, and from then it takes no " +
            "answer, whatever its closing day says; the form's page says on which day it closed.",
          told: ["src/lib/anonymousFeedback/view.ts"],
          enforced: ["src/app/api/feedback/route.ts"],
          predicate: "isFormOpen(",
        },
      ],
    },
  ],
  [
    "universityEmailLockUntil",
    {
      files: ["src/lib/firestore/users.ts"],
      promises: [
        {
          of: "a member who has just changed their university address",
          binds: "a member",
          why:
            "The cooling-off period before the same account may claim another university " +
            "address, which is the abuse-cycle break. Its name ends in `Until` rather than " +
            "`At`, so the suffix check has to accept both.",
          told: ["src/features/profile/ProfileForm.tsx"],
          enforced: ["firestore.rules"],
          predicate: "universityEmailLockUntil",
        },
      ],
    },
  ],
]);

describe("every deadline-shaped field is registered", () => {
  const found = scanDeadlineNames(assert);

  test("both directions on the names, and on the files that use each one", () => {
    const missing = [...found.keys()].filter((name) => !DEADLINE_NAMES.has(name)).sort();
    assert.deepEqual(
      missing,
      [],
      "A deadline-shaped field is declared with no entry saying who it binds and what refuses " +
        "past it. Add it to DEADLINE_NAMES, one promise per distinct thing the name means.",
    );
    const stale = [...DEADLINE_NAMES.keys()].filter((name) => !found.has(name)).sort();
    assert.deepEqual(stale, [], "DEADLINE_NAMES names a field that is no longer declared.");
    for (const [name, entry] of DEADLINE_NAMES) {
      assert.deepEqual(
        [...found.get(name)].sort(),
        [...entry.files].sort(),
        `${name} is declared in a different set of files than the registry lists. A new file ` +
          "reading a deadline is a new place it could be told or enforced.",
      );
    }
  });

  test("each promise answers the question in writing", () => {
    for (const [name, entry] of DEADLINE_NAMES) {
      assert.ok(entry.promises.length > 0, `${name} needs at least one promise.`);
      for (const promise of entry.promises) {
        const label = `${name} (${promise.of})`;
        assert.ok(
          typeof promise.of === "string" && promise.of.length > 0,
          `${name} has a promise with no subject.`,
        );
        assert.ok(
          typeof promise.why === "string" && promise.why.trim().length >= 40,
          `${label} needs a real reason.`,
        );
        const enforced = Array.isArray(promise.enforced) && promise.enforced.length > 0;
        const excused =
          typeof promise.notEnforced === "string" && promise.notEnforced.trim().length >= 40;
        assert.ok(
          enforced !== excused,
          `${label} must say EITHER where it is enforced OR, in writing, why nothing refuses ` +
            "past it. Not both, and not neither.",
        );
        assert.ok(Array.isArray(promise.told), `${label} must list where the person is told.`);
      }
    }
  });

  test("a deadline that binds somebody and is told to them is enforced", () => {
    for (const [name, entry] of DEADLINE_NAMES) {
      for (const promise of entry.promises) {
        if (promise.binds === null) continue;
        if (promise.told.length === 0) continue;
        if (Array.isArray(promise.enforced) && promise.enforced.length > 0) continue;
        assert.ok(
          typeof promise.notEnforced === "string" && promise.notEnforced.trim().length >= 120,
          `${name} (${promise.of}) binds ${promise.binds}, is told to them, and refuses ` +
            "nothing. That is a deadline announced and not kept. If it is " +
            "deliberate, the reason has to be written out at length here, " +
            "because the next reader will assume the enforcement exists.",
        );
      }
    }
  });

  test("every file named as telling or enforcing exists, and enforcers carry the predicate", () => {
    for (const [name, entry] of DEADLINE_NAMES) {
      for (const promise of entry.promises) {
        for (const file of [...promise.told, ...(promise.enforced ?? [])]) {
          assert.doesNotThrow(
            () => statSync(join(REPO_ROOT, file)),
            `${name} (${promise.of}) names ${file}, which is not a file.`,
          );
        }
        if (!promise.enforced) continue;
        assert.ok(
          typeof promise.predicate === "string",
          `${name} (${promise.of}) declares enforcers and needs a predicate.`,
        );
        for (const file of promise.enforced) {
          assert.ok(
            readFileSync(join(REPO_ROOT, file), "utf8").includes(promise.predicate),
            `${name} (${promise.of}) says ${file} enforces it with ${promise.predicate}, ` +
              "which is not in that file.",
          );
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 2. Every function that computes a deadline, and what its callers do with it
// ---------------------------------------------------------------------------

/**
 * The predicates that turn a stored instant into "is this still allowed", and
 * every call site in `src` with what that site does:
 *
 *  - `tells`    renders it, emails it, or serialises it to a person.
 *  - `enforces` refuses a write past it.
 *  - `derives`  builds another predicate out of it.
 *
 * The rule the whole file exists for is on the last test: a predicate with a
 * `tells` site and no `enforces` site is a deadline that is announced and not
 * kept.
 */
const DEADLINE_PREDICATES = new Map([
  [
    "effectiveStageClose",
    {
      computes: "when answers to one admission stage are due",
      sites: new Map([
        [
          "src/lib/admissions/stageRelease.ts",
          {
            role: "derives",
            why: "`isStageOpenForAnswers` is built on it, which is the predicate the writes ask",
          },
        ],
        [
          "src/lib/scheduler/jobs/admissionsStageRelease.ts",
          { role: "tells", why: "the deadline printed in the stage-released announcement" },
        ],
        [
          "src/app/api/admissions/rounds/[roundId]/apply/stage/[stageId]/route.ts",
          { role: "enforces", why: "the refusal message names the instant the submit was refused past" },
        ],
        [
          "src/lib/admissions/applyRoutes.ts",
          {
            role: "enforces",
            why: "the draft save refuses a change to a stage whose deadline has passed, and the applicant projection carries the same instant",
          },
        ],
      ]),
    },
  ],
  [
    "isStageOpenForAnswers",
    {
      computes: "whether an answer to an admission stage may still be stored",
      sites: new Map([
        [
          "src/app/api/admissions/rounds/[roundId]/apply/stage/[stageId]/route.ts",
          { role: "enforces", why: "the later-stage submit, which is the only writer of a later stage" },
        ],
        [
          "src/lib/admissions/applyRoutes.ts",
          {
            role: "enforces",
            why: "`serialiseStageForApplicant` renders the form against it, and the draft save drops a closed stage's answers past the same instant",
          },
        ],
        [
          "src/app/api/admissions/rounds/[roundId]/apply/submit/route.ts",
          {
            role: "enforces",
            why: "the first submission holds a part still open to its required questions and a closed one to what was stored at the deadline",
          },
        ],
      ]),
    },
  ],
  [
    "roundWindowState",
    {
      computes: "whether an admission round is open",
      sites: new Map([
        [
          "src/lib/admissions/window.ts",
          { role: "derives", why: "`isRoundOpen`, the sugar every other caller of this module uses" },
        ],
        [
          "src/lib/admissions/stageRelease.ts",
          { role: "derives", why: "a stage of a round that is not open is never released" },
        ],
        [
          "src/lib/admissions/applyContext.ts",
          { role: "enforces", why: "`windowRefusal`, which every apply write path calls first" },
        ],
        [
          "src/lib/admissions/applyRoutes.ts",
          { role: "tells", why: "the window state serialised onto the applicant's view of the round" },
        ],
        [
          "src/lib/admissions/liveRound.ts",
          { role: "derives", why: "picks which round a public page should show" },
        ],
        [
          "src/app/api/admissions/rounds/[roundId]/stages/[stageId]/release/route.ts",
          { role: "enforces", why: "refuses a manual release into a round nobody can answer" },
        ],
        [
          "src/lib/applications/applicant/window.ts",
          {
            role: "enforces",
            why: "`formWindowRefusal`, which the application form's draft save and its send both call before they write",
          },
        ],
        [
          "src/lib/applications/decisionDay/plan.ts",
          { role: "enforces", why: "`sendBlockers`: decision day is refused while the form is still taking applications, in the sentence the send route answers with" },
        ],
        [
          "src/lib/applications/editor/views.ts",
          {
            role: "tells",
            why: "`formStateFor`, the one chip on the committee's screens that says where a form is in its term: opens on a day, open, or closed",
          },
        ],
        [
          "src/lib/applications/lifecycle/status.ts",
          {
            role: "enforces",
            why: "`planFormMove` refuses to settle a form that is still taking applications, in the sentence the status route answers with; `termStageFor` reads the same window to say where the form is",
          },
        ],
        [
          "src/lib/applications/lifecycle/openForm.ts",
          {
            role: "tells",
            why: "`findOpenForm`: which application form a public page's Apply button leads to, and the close it prints; the form's own routes refuse on the same predicate",
          },
        ],
      ]),
    },
  ],
  [
    "applicationWindow",
    {
      computes: "whether an open-enrol course run is accepting applications",
      sites: new Map([
        [
          "src/lib/courses/enrolWindow.ts",
          {
            role: "derives",
            why: "`courseRunWindow` picks between this and the enrol variant for one run",
          },
        ],
        [
          "src/app/api/courses/runs/[runId]/apply/route.ts",
          { role: "enforces", why: "refuses an application outside the run's own window" },
        ],
      ]),
    },
  ],
  [
    "courseRunWindow",
    {
      computes: "which window a course run is currently in, applications or enrolment",
      // It tells and never refuses, and that is correct here rather than the
      // defect: it is a projection built ON `applicationWindow`, which the
      // apply route enforces. `enforcedVia` names that predicate and the test
      // below checks it is registered and does enforce, so the chain is
      // asserted rather than assumed.
      enforcedVia: "applicationWindow",
      sites: new Map([
        [
          "src/features/courses/fetchCourses.ts",
          { role: "tells", why: "the catalogue card's open or closed state, which is what a visitor reads" },
        ],
      ]),
    },
  ],
]);

/** Every file under `src` that calls `name`, excluding its own export line. */
function callSitesOf(name) {
  const call = new RegExp(`\\b${name}\\s*\\(`);
  const declaration = new RegExp(`\\b(?:function|const)\\s+${name}\\b`);
  const out = new Set();
  for (const file of walkTs(join(REPO_ROOT, "src"))) {
    const source = codeOf(file);
    if (!call.test(source)) continue;
    // A file that only DECLARES it and never calls it is not a site. Every
    // definition in this registry is also used inside its own module, so this
    // subtracts nothing today; it is here so a future pure declaration does
    // not read as a caller.
    const usesIt = source
      .split("\n")
      .some((line) => call.test(line) && !declaration.test(line));
    if (usesIt) out.add(rel(file));
  }
  return out;
}

describe("a deadline predicate is enforced somewhere, not only announced", () => {
  for (const [name, entry] of DEADLINE_PREDICATES) {
    test(`${name}: every call site is classified, both directions`, () => {
      const actual = callSitesOf(name);
      const registered = new Set(entry.sites.keys());
      const missing = [...actual].filter((file) => !registered.has(file)).sort();
      assert.deepEqual(
        missing,
        [],
        `${name} is called in a file with no entry. Say whether that site TELLS somebody the ` +
          "deadline, ENFORCES it, or DERIVES another predicate from it.",
      );
      const stale = [...registered].filter((file) => !actual.has(file)).sort();
      assert.deepEqual(stale, [], `${name} is registered as called in a file that no longer calls it.`);
    });

    test(`${name}: a deadline that is announced is also refused past`, () => {
      const roles = [...entry.sites.values()].map((site) => site.role);
      for (const role of roles) {
        assert.ok(
          ["tells", "enforces", "derives"].includes(role),
          `${name} has a site with role ${role}, which is not one of the three.`,
        );
      }
      for (const [file, site] of entry.sites) {
        assert.ok(
          typeof site.why === "string" && site.why.trim().length >= 20,
          `${name} at ${file} needs a written reason for its role.`,
        );
      }
      if (!roles.includes("tells")) return;
      if (entry.enforcedVia) {
        const via = DEADLINE_PREDICATES.get(entry.enforcedVia);
        assert.ok(via, `${name} says it is enforced via ${entry.enforcedVia}, which is not registered.`);
        assert.ok(
          [...via.sites.values()].some((site) => site.role === "enforces"),
          `${name} says it is enforced via ${entry.enforcedVia}, which enforces nothing either.`,
        );
        return;
      }
      assert.ok(
        roles.includes("enforces"),
        `${name} computes ${entry.computes} and every call site only tells somebody about it. ` +
          "That is a promise the product does not keep: a deadline that is announced and " +
          "not refused past.",
      );
    });
  }
});

// ---------------------------------------------------------------------------
// 3. The deadline, executed
// ---------------------------------------------------------------------------

const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const stageRelease = await loadTs("lib/admissions/stageRelease.ts");
const applyRoutes = await loadTs("lib/admissions/applyRoutes.ts");

const OPENS = new Date("2026-10-01T00:00:00Z");
const STAGE_CLOSE = new Date("2026-10-10T16:00:00Z");
const ROUND_CLOSE = new Date("2026-10-18T22:59:00Z");

const round = {
  id: "autumn",
  status: "open",
  archived: false,
  opensAt: OPENS,
  closesAt: ROUND_CLOSE,
  availabilityGrid: null,
};

const stage = {
  id: "s1",
  roundId: "autumn",
  label: "Part 2",
  intro: "",
  questions: [{ id: "q1", type: "shortText", label: "Why?", required: false }],
  releaseAt: null,
  releaseTimeLocal: "09:00",
  manualReleasedAt: null,
  closesAt: STAGE_CLOSE,
  locksOnSubmit: false,
  order: 1,
  createdAt: null,
  updatedAt: null,
};

describe("isStageOpenForAnswers", () => {
  const at = (date) => stageRelease.isStageOpenForAnswers(stage, round, date);

  test("open between release and the stage's own close, inclusive at both ends", () => {
    assert.equal(at(OPENS), true, "at the opening instant the stage takes answers");
    assert.equal(at(new Date(STAGE_CLOSE.getTime() - 1)), true);
    assert.equal(at(STAGE_CLOSE), true, "the close instant is inclusive, like every other bound");
  });

  test("closed one millisecond later, while the round is still open", () => {
    const justAfter = new Date(STAGE_CLOSE.getTime() + 1);
    assert.equal(at(justAfter), false);
    assert.equal(
      stageRelease.isStageReleased(stage, round, justAfter),
      true,
      "the questions stay readable: reviewers read them all through review week",
    );
  });

  test("a stage with no deadline of its own inherits the round's", () => {
    const inherits = { ...stage, closesAt: null };
    const afterRound = new Date(ROUND_CLOSE.getTime() + 1);
    assert.equal(stageRelease.isStageOpenForAnswers(inherits, round, ROUND_CLOSE), true);
    assert.equal(stageRelease.isStageOpenForAnswers(inherits, round, afterRound), false);
  });

  test("an unreleased stage is never open, whatever its deadline says", () => {
    const later = { ...stage, releaseAt: "2026-10-05", closesAt: null };
    assert.equal(stageRelease.isStageOpenForAnswers(later, round, OPENS), false);
  });
});

describe("the draft save keeps a closed stage's stored answers", () => {
  const stages = [stage];
  const save = (now) =>
    applyRoutes.readStageAnswers(
      { s1: { q1: "an answer" } },
      stages,
      round,
      now,
      {},
      false,
    );

  test("stored before the deadline", () => {
    const result = save(new Date(STAGE_CLOSE.getTime() - 1000));
    assert.deepEqual(result, { s1: { q1: "an answer" } });
  });

  test("DROPPED after it, so nothing a stage already holds can be changed", () => {
    // Dropped rather than refused, and this is the decision the guard exists to
    // hold. The island seeds its answers from the stored row and sends the
    // whole map on every autosave, so refusing here took the WHOLE save down
    // (availability, programme preference, every other part) every two minutes
    // until the tab was reloaded, on the one evening of the round when nobody
    // can afford that. Dropping keeps the property whole (the key is never
    // written) and the response's freshly serialised stages are what tell the
    // applicant, rather than a save that quietly stops working.
    const result = save(new Date(STAGE_CLOSE.getTime() + 1000));
    assert.deepEqual(result, {}, "a closed stage's answers must not reach the write");
    assert.ok(!("error" in result), "and must not take the rest of the save down with them");
  });

  test("an OPEN stage in the same save is still stored", () => {
    const open = { ...stage, id: "s2", label: "Part 3", closesAt: null };
    const result = applyRoutes.readStageAnswers(
      { s1: { q1: "late" }, s2: { q1: "in time" } },
      [stage, open],
      round,
      new Date(STAGE_CLOSE.getTime() + 1000),
      {},
      false,
    );
    assert.deepEqual(
      result,
      { s2: { q1: "in time" } },
      "one closed part must not stop the rest of the application saving",
    );
  });

  test("the round's own close still bounds a stage that names no deadline", () => {
    const result = applyRoutes.readStageAnswers(
      { s1: { q1: "an answer" } },
      [{ ...stage, closesAt: null }],
      round,
      new Date(ROUND_CLOSE.getTime() + 1000),
      {},
      false,
    );
    assert.deepEqual(result, {});
  });

  test("a stage already submitted is still REFUSED, by name", () => {
    // The frozen refusal is checked before the deadline drop and keeps its
    // message: an applicant can act on "you already sent this", and the page
    // will not offer them a box for it either way.
    const result = applyRoutes.readStageAnswers(
      { s1: { q1: "an answer" } },
      stages,
      round,
      new Date(STAGE_CLOSE.getTime() - 1000),
      { s1: new Date() },
      false,
    );
    assert.equal(result.stageId, "s1");
    assert.match(result.error, /already submitted/i);
  });
});

describe("the applicant is told the same instant the routes refuse past", () => {
  test("a released stage carries its deadline and whether it still takes answers", () => {
    const before = applyRoutes.serialiseStageForApplicant(
      stage,
      round,
      new Date(STAGE_CLOSE.getTime() - 1000),
    );
    assert.equal(before.released, true);
    assert.equal(before.answersDueAt, STAGE_CLOSE.toISOString());
    assert.equal(before.openForAnswers, true);

    const after = applyRoutes.serialiseStageForApplicant(
      stage,
      round,
      new Date(STAGE_CLOSE.getTime() + 1000),
    );
    assert.equal(after.answersDueAt, STAGE_CLOSE.toISOString());
    assert.equal(after.openForAnswers, false, "the form must not be offered past the deadline");
    assert.ok(after.questions, "the questions stay readable after the deadline");
  });

  test("a stage deadline later than the round's is clamped to the round's", () => {
    const late = { ...stage, closesAt: new Date(ROUND_CLOSE.getTime() + 86_400_000) };
    const serialised = applyRoutes.serialiseStageForApplicant(late, round, OPENS);
    assert.equal(
      serialised.answersDueAt,
      ROUND_CLOSE.toISOString(),
      "printing a date past the round's close would be a deadline nobody can meet",
    );
  });
});

// ---------------------------------------------------------------------------
// The stage submit route, executed either side of the deadline
// ---------------------------------------------------------------------------

const ROUTE_STUBS = new Map([
  ["server-only", "export {};"],
  [
    // A CLASS, because the route asks `caller instanceof NextResponse` to tell a
    // refusal from a session.
    "next/server",
    "export class NextResponse {\n" +
      "  constructor(body, init) { this.body = body; this.status = (init && init.status) || 200; }\n" +
      "  static json(body, init) { return new NextResponse(body, init); }\n" +
      "}",
  ],
  [
    "firebase-admin/firestore",
    "export const FieldValue = { serverTimestamp: () => ({ __op: 'serverTimestamp' }) };",
  ],
  ["@/lib/firebase/impersonation", "export async function assertNotImpersonating() {\n  return null;\n}"],
  [
    "@/lib/admissions/applyContext",
    // The datastore-touching prologue, faked whole: what this suite is asking
    // about is the time gate between the prologue and the transaction.
    "export class ApplyError extends Error {\n" +
      "  constructor(message, status, extra = {}) { super(message); this.status = status; this.extra = extra; }\n" +
      "  toResponse() { return { status: this.status, body: { error: this.message, ...this.extra } }; }\n" +
      "}\n" +
      "export const throttleIp = () => null;\n" +
      "export const throttleUid = () => null;\n" +
      "export const requireRecaptcha = async () => null;\n" +
      "export const readJson = async (req) => req.json();\n" +
      "export const requireApplicant = async () => globalThis.__caller;\n" +
      "export const loadRound = async () => globalThis.__round;\n" +
      "export const loadStages = async () => globalThis.__stages;\n" +
      "export const applicationsPaused = async () => null;\n" +
      "export const windowRefusal = () => globalThis.__windowRefusal ?? null;\n" +
      "export const applicationRef = () => ({ __ref: true });\n" +
      "export const loadOwnApplication = async () => null;\n",
  ],
  [
    "@/lib/admissions/applyRoutes",
    "export const serialiseApplicationForOwner = () => null;",
  ],
]);

const { loadTs: loadRoute } = createLoader({ stubs: ROUTE_STUBS });
const { POST: submitStage } = await loadRoute(
  join("app", "api", "admissions", "rounds", "[roundId]", "apply", "stage", "[stageId]", "route.ts"),
);

function callSubmit() {
  globalThis.__caller = {
    user: { uid: "applicant1", email: "a@example.com", displayName: "Ada" },
    db: {
      async runTransaction(body) {
        globalThis.__committed = true;
        return body({
          get: async () => ({
            exists: true,
            id: "autumn__applicant1",
            data: () => ({ status: "submitted", stageAnswers: {}, stageSubmittedAt: {} }),
          }),
          update: (_ref, patch) => {
            globalThis.__written = patch;
          },
        });
      },
    },
  };
  globalThis.__round = round;
  globalThis.__stages = [stage];
  globalThis.__committed = false;
  globalThis.__written = null;
  return submitStage(
    { json: async () => ({ answers: { q1: "late answer" } }), headers: new Headers() },
    { params: Promise.resolve({ roundId: "autumn", stageId: "s1" }) },
  );
}

describe("the later-stage submit refuses past the stage's own deadline", () => {
  test("accepted a millisecond before it", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date(STAGE_CLOSE.getTime() - 1) });
    const res = await callSubmit();
    t.mock.timers.reset();
    assert.equal(res.status, 200, `refused for another reason: ${JSON.stringify(res.body)}`);
    assert.equal(globalThis.__committed, true, "the answers were not stored");
  });

  test("refused a millisecond after it, while the round is still open", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date(STAGE_CLOSE.getTime() + 1) });
    const res = await callSubmit();
    t.mock.timers.reset();
    assert.equal(res.status, 403);
    assert.match(res.body.error, /Part 2/);
    assert.match(res.body.error, /closed/i);
    assert.equal(globalThis.__committed, false, "a late stage submit reached the transaction");
  });
});
