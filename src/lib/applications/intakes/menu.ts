import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { applicationFormPath } from "../editor/olderRounds";
import { own } from "../keys";
import type { MenuProgramme, MenuTerm } from "../programmes/menu";
import { roleOnIntake, type IntakeRole } from "./access";
import { readEveryTerm } from "./load";
import { keptIntakeWaiting, whoOf } from "./menuCounts";
import { reviewIsCounted } from "./model";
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
 * apply-by date with applications still switched on), the number the Review
 * tab gives this reader (`readIntakeWaiting`): for an admin and the lead the
 * applications still to be read or decided, for a reviewer what is left in
 * their own queue, never a decider's number. At any other stage nothing is
 * read for it.
 *
 * That read is of the intake's applications, reviews and decisions, so it is
 * KEPT FOR A MINUTE per reader and per intake (`keptIntakeWaiting`,
 * `./menuCounts.ts`, which says what is kept). Each intake's count is given
 * `countBudgetMs`, on its own, before the menu is answered without it, so one
 * slow intake never costs another its number, and a slow count never costs
 * the menu its entries. A count it stopped waiting for cannot be called off,
 * so it is NOT ASKED AGAIN for that reader and intake while it runs (up to a
 * minute): the next load waits on the same one, and once it is back the
 * minute's copy answers.
 *
 * Terms in the order they start, the earliest first, as the combined form's
 * terms are listed; intakes in the term's own order. Reads: every term of
 * either kind (two queries, one equality each, `readEveryTerm`), and the
 * counts above. Nothing is written.
 */

/** How long one intake's count may take before the menu is answered without it. */
export const INTAKE_COUNT_BUDGET_MS = 1_500;

/** How long a count still running stands for its reader and intake, so nobody starts it again. */
export const COUNT_ASKED_FOR_MS = 60_000;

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
    const role = roleOnIntake(user, { termId: term.round.id, intakeId, leadUid: entry.leadUid, coLeadUids: entry.coLeadUids, reviewerUids: entry.reviewerUids });
    if (!role) continue;
    // A course people join by invitation takes no applications, so its reviewer has nothing of it to open.
    if (role === "reviewer" && entry.joinMode === "invitation") continue;
    // The run is not read: whether people can apply is the intake's switch and dates alone.
    const status = intakeViewOf(read, intakeId, null, now)?.status ?? "closed";
    out.push({
      termId: term.round.id,
      intakeId,
      name: entry.shortName.trim() || entry.name.trim(),
      role,
      counts: reviewIsCounted(status),
    });
  }
  return out.filter((each) => each.name !== "");
}

/** The address an intake's entry opens for this role. */
export function intakeHrefFor(listed: Pick<ListedIntake, "termId" | "intakeId" | "role">): string {
  const base = `${applicationFormPath(listed.termId)}/programmes/${listed.intakeId}`;
  return listed.role === "reviewer" ? `${base}/review` : base;
}

/** `work`, or `fallback` once `ms` have gone. */
function withinBudget<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/**
 * The counts still running on this server, by reader and intake, with when
 * each was started. An entry leaves when its count comes back, whatever it
 * answered, so this holds only what is in flight.
 */
const asking = new Map<string, { at: number; count: Promise<number | null> }>();

/** This reader's count on this intake, or 0 when it is not back within `budgetMs`. */
function countFor(user: SessionUser, listed: ListedIntake, budgetMs: number): Promise<number> {
  const who = whoOf(user);
  const key = JSON.stringify([who.uid, who.role, who.suRecognised, listed.termId, listed.intakeId]);
  const at = Date.now();
  let running = asking.get(key);
  if (!running || at - running.at >= COUNT_ASKED_FOR_MS) {
    const count = keptIntakeWaiting(who, listed.termId, listed.intakeId).catch(() => null);
    const entry = { at, count };
    running = entry;
    asking.set(key, entry);
    void count.finally(() => {
      if (asking.get(key) === entry) asking.delete(key);
    });
  }
  return withinBudget(running.count, budgetMs, null).then((n) => n ?? 0);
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
  // Every intake's count at once, each on its own budget.
  const counted = listed.flatMap((term) => term.intakes.filter((each) => each.counts));
  const counts = new Map<ListedIntake, number>(
    await Promise.all(counted.map(async (each) => [each, await countFor(user, each, countBudgetMs)] as const)),
  );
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
