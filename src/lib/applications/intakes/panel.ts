import { programmePath } from "@/lib/courses/weeksTab/paths";
import { confirmationTestStanding, type ConfirmationTestStanding } from "./confirmationTest";
import type {
  IntakeApplications,
  IntakeSettingsDoc,
  IntakeStatus,
  IntakeTermKind,
  JoinMode,
  TimelinePhase,
  TimelineWeek,
} from "./model";
import type { IntakeView } from "./view";
import { JOIN_WORDS, dayWords, instantWords, intakeTabName, placesWords, statusWordsOf } from "./words";

/**
 * WHAT A COURSE'S PAGE AND A TERM'S PAGE SHOW OF ONE INTAKE, in words, and as
 * plain data a browser can be handed: every date is a string, and nothing
 * here is a document. Staff only: it carries the lead's name. Pure; the
 * server's lookups that fill it are in `./adminLoad.ts`.
 *
 * The words an admin reads for where an intake stands, and for how people
 * join, are here and nowhere else. Applicants never read them.
 */

export type IntakeLinks = {
  /** The programme's own page in the course hub. */
  hub: string;
  groups: string;
  weeks: string;
  /** Autumn's applications tab; null for a per-course intake, whose review lives elsewhere. */
  applications: string | null;
};

/** Where an intake leads in the course hub, which already serves both kinds. */
export function intakeLinks(termId: string, intakeId: string, termKind: IntakeTermKind): IntakeLinks {
  const hub = programmePath(termId, intakeId);
  return {
    // An intake's first page is its home; a programme on a combined form's is its Overview.
    hub: termKind === "per-course" ? `${hub}/home` : `${hub}/overview`,
    groups: `${hub}/groups`,
    weeks: `${hub}/weeks`,
    applications: termKind === "legacy" ? `${hub}/applications` : null,
  };
}

/** One intake, as a course's page and a term's page show it. */
export type IntakePanel = {
  termId: string;
  termLabel: string;
  termKind: IntakeTermKind;
  intakeId: string;
  courseId: string | null;
  runId: string | null;
  name: string;
  kind: "fellowship" | "incubator";
  tabName: string;
  status: IntakeStatus;
  statusWords: string;
  /** The admin's switch. Null for a combined form's programme, which has none of its own. */
  applications: IntakeApplications | null;
  /** The instants as ISO strings, for the form to read back in London time. */
  opensAt: string | null;
  applyBy: string | null;
  /**
   * When rolling applications end, as an ISO string, for the Applications card to say what the Settings tab says
   * (`applicationsCardOf` in `./setUp/model.ts`); null for none, for a date nobody can read and for a combined
   * form's programme.
   */
  rollingEndsAt: string | null;
  opensAtWords: string | null;
  applyByWords: string | null;
  resultsBy: string | null;
  resultsByWords: string | null;
  week1: string | null;
  week1Words: string | null;
  places: number | null;
  placesWords: string;
  joinMode: JoinMode;
  joinWords: string;
  leadUid: string | null;
  leadName: string | null;
  timeline: { phases: TimelinePhase[]; weeks: TimelineWeek[] } | null;
  /** Where the confirmation email's test stands; null for a combined form's programme. */
  confirmation: ConfirmationTestStanding["state"] | null;
  links: IntakeLinks;
  /** The term's first day, for putting intakes newest first. "" when it has none. */
  termStart: string;
};

export function intakePanelOf(
  view: IntakeView,
  extra: {
    applications: IntakeApplications | null;
    settings: IntakeSettingsDoc | null;
    leadName: string | null;
    termStart: string;
  },
): IntakePanel {
  const perCourse = view.termKind === "per-course";
  return {
    termId: view.termId,
    termLabel: view.termLabel,
    termKind: view.termKind,
    intakeId: view.intakeId,
    courseId: view.courseId,
    runId: view.runId,
    name: view.name,
    kind: view.kind,
    tabName: intakeTabName(view.termLabel, view.termKind),
    status: view.status,
    statusWords: statusWordsOf(view),
    applications: perCourse ? extra.applications : null,
    opensAt: view.opensAt ? view.opensAt.toISOString() : null,
    applyBy: view.applyBy ? view.applyBy.toISOString() : null,
    rollingEndsAt: view.rollingEndsAt ? view.rollingEndsAt.toISOString() : null,
    opensAtWords: instantWords(view.opensAt),
    applyByWords: instantWords(view.applyBy),
    resultsBy: view.resultsBy,
    resultsByWords: dayWords(view.resultsBy),
    week1: view.week1,
    week1Words: dayWords(view.week1),
    places: view.places,
    placesWords: placesWords(view.places),
    joinMode: view.joinMode,
    joinWords: JOIN_WORDS[view.joinMode],
    leadUid: view.leadUid,
    leadName: extra.leadName,
    timeline: perCourse && extra.settings ? { phases: extra.settings.timeline.phases, weeks: extra.settings.timeline.weeks } : null,
    confirmation: perCourse && extra.settings ? confirmationTestStanding(extra.settings).state : null,
    links: intakeLinks(view.termId, view.intakeId, view.termKind),
    termStart: extra.termStart,
  };
}
