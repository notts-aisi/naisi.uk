import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { applicationFormPath } from "../editor/olderRounds";
import { own } from "../keys";
import type { MenuProgramme, MenuTerm } from "../programmes/menu";
import { roleOnIntake, type IntakeRole } from "./access";
import { readEveryTerm } from "./load";
import { readIntakeList } from "./review/read";
import { NO_FILTERS } from "./review/project";
import { intakeViewOf, termStartKey, type TermRead } from "./view";

/**
 * THE INTAKES THE MENU LISTS UNDER COURSES, for one reader: each intake of a
 * per-course term that is not archived, by its course's short name, for
 * whoever has a role on it (`roleOnIntake`, the one question every staff
 * screen of an intake asks): an admin every intake, its lead the ones they
 * lead, a reviewer the ones they review, and nobody else any. A lead or a
 * reviewer is held to the bar of their role at every ask (an admin or
 * SU-recognised committee), so one whose standing has lapsed is given none.
 * An intake taken off its term (`closed`) is not listed.
 *
 * WHERE EACH OPENS: an admin and the lead, the intake's own address, under
 * which every one of its pages sits; a reviewer, its Review tab, the one tab
 * they are drawn.
 *
 * "REVIEW N": only while the intake takes applications (open, or past its
 * apply-by date with applications still switched on), N is the reader's own
 * "My queue" on the Review tab, read by the tab's own reader
 * (`readIntakeList`, the "queue" view's `left`), so the menu and the tab say
 * the same number. A reviewer's is their own queue, through their own gate,
 * and never a decider's; an admin's and the lead's is theirs. At any other
 * stage nothing is read for it. That read is of the intake's applications,
 * reviews and decisions, so it costs more the more applications there are:
 * it is asked only at that stage, only of an intake the reader has a role
 * on, and given `countBudgetMs` before the menu is answered without it, so a
 * slow count never costs the menu its entries.
 *
 * Terms in the order they start, the earliest first, as the combined form's
 * terms are listed; intakes in the term's own order. Reads: every term of
 * either kind (two queries, one equality each, `readEveryTerm`), and the
 * counts above. Nothing is written.
 */

/** How long the counts may take before the menu is answered without them. */
export const INTAKE_COUNT_BUDGET_MS = 1_500;

/** The intakes a reader is listed, with the role each is listed by, before any count is read. */
export type ListedIntake = { termId: string; intakeId: string; name: string; role: IntakeRole; counts: boolean };

/** The intakes of one per-course term this reader has a role on, in the term's order. Pure. */
export function intakesListedFor(user: SessionUser, read: TermRead, now: Date): ListedIntake[] {
  if (read.kind !== "per-course" || read.term.round.archived) return [];
  const { term } = read;
  const out: ListedIntake[] = [];
  for (const intakeId of term.programmeIds) {
    const entry = own(term.programmes, intakeId);
    if (!entry || entry.closed) continue;
    const role = roleOnIntake(user, { termId: term.round.id, intakeId, leadUid: entry.leadUid, reviewerUids: entry.reviewerUids });
    if (!role) continue;
    // The run is not read: whether people can apply is the intake's switch and dates alone.
    const status = intakeViewOf(read, intakeId, null, now)?.status ?? "closed";
    out.push({
      termId: term.round.id,
      intakeId,
      name: entry.shortName.trim() || entry.name.trim(),
      role,
      counts: status === "open" || status === "past-deadline",
    });
  }
  return out.filter((each) => each.name !== "");
}

/** The address an intake's entry opens for this role. */
export function intakeHrefFor(listed: Pick<ListedIntake, "termId" | "intakeId" | "role">): string {
  const base = `${applicationFormPath(listed.termId)}/programmes/${listed.intakeId}`;
  return listed.role === "reviewer" ? `${base}/review` : base;
}

/** The reader's own queue on the intake's Review tab, or 0 when it cannot be read. */
async function queueLeft(db: Firestore, user: SessionUser, listed: ListedIntake): Promise<number> {
  try {
    const answer = await readIntakeList(db, user, listed.termId, listed.intakeId, "queue", NO_FILTERS);
    return answer.ok && answer.value.view.kind === "queue" ? answer.value.view.left : 0;
  } catch {
    return 0;
  }
}

/** `work`, or `fallback` once `ms` have gone. */
function withinBudget<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export async function loadIntakesMenu(
  db: Firestore,
  user: SessionUser,
  now: Date = new Date(),
  countBudgetMs: number = INTAKE_COUNT_BUDGET_MS,
): Promise<MenuTerm[]> {
  const terms = (await readEveryTerm(db))
    .filter((read) => read.kind === "per-course")
    .sort((a, b) => termStartKey(a).localeCompare(termStartKey(b)) || termIdOf(a).localeCompare(termIdOf(b)));
  const listed = terms
    .map((read) => ({ heading: read.kind === "per-course" ? read.term.round.label.trim() : "", intakes: intakesListedFor(user, read, now) }))
    .filter((term) => term.heading !== "" && term.intakes.length > 0);
  const counted = listed.flatMap((term) => term.intakes.filter((each) => each.counts));
  const counts = new Map<ListedIntake, number>();
  if (counted.length > 0) {
    const read = Promise.all(counted.map(async (each) => [each, await queueLeft(db, user, each)] as const));
    for (const [each, left] of await withinBudget(read, countBudgetMs, [] as (readonly [ListedIntake, number])[])) counts.set(each, left);
  }
  return listed.map(({ heading, intakes }) => ({
    heading,
    programmes: intakes.map(
      (each): MenuProgramme => ({ name: each.name, href: intakeHrefFor(each), review: counts.get(each) ?? 0 }),
    ),
  }));
}

function termIdOf(read: TermRead): string {
  return read.kind === "per-course" ? read.term.round.id : read.form.round.id;
}
