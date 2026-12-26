import { MAIN_CAMPUSES, campusListOf, type CampusAnswer, type MainCampus } from "./campus";

/**
 * THE CAMPUS QUESTIONS AS A FORM HOLDS THEM, wherever the main campus is asked
 * (the application's time step, When you're free): what is ticked, and what a
 * save or a send stores.
 *
 *  - The weekday question ticks the campuses OTHER than the main one, none
 *    ticked to start. A new main campus leaves it.
 *  - The weekend question ticks any of the three, the main campus ticked to
 *    start. Changing the main campus moves that tick with it only while the
 *    weekend ticks are not the person's own: not said before, and not
 *    touched here.
 *  - A tick shown by default is not an answer until the person saves or
 *    sends: what is ticked at that moment is what is stored, as said.
 *
 * Pure, so the screens and the tests read one answer.
 */

export type CampusForm = {
  mainCampus: MainCampus | null;
  /** Ticked on the weekday question. Never the main campus. */
  weekday: MainCampus[];
  /** Ticked on the weekend question. */
  weekend: MainCampus[];
  /** The weekend ticks are the person's own (said before, or touched here), so a new main campus leaves them. */
  weekendOwn: boolean;
};

/** The campuses the weekday question offers: the three less the main one (all three while none is chosen). */
export function weekdayChoices(main: MainCampus | null): MainCampus[] {
  return MAIN_CAMPUSES.filter((campus) => campus !== main);
}

/** The form as it opens, from what the person has said: a list not said shows its default. */
export function campusFormOf(said: CampusAnswer): CampusForm {
  const main = said.mainCampus;
  return {
    mainCampus: main,
    weekday: (said.weekdayCampuses ?? []).filter((campus) => campus !== main),
    weekend: said.weekendCampuses ?? (main ? [main] : []),
    weekendOwn: said.weekendCampuses !== null,
  };
}

/** A main campus chosen: it leaves the weekday ticks, and the weekend's default moves with it while that is still a default. */
export function formWithMain(form: CampusForm, main: MainCampus): CampusForm {
  return {
    mainCampus: main,
    weekday: form.weekday.filter((campus) => campus !== main),
    weekend: form.weekendOwn ? form.weekend : [main],
    weekendOwn: form.weekendOwn,
  };
}

/** The weekday ticks as the person left them: the main campus is never one. */
export function formWithWeekday(form: CampusForm, ticked: readonly unknown[]): CampusForm {
  const list = campusListOf(ticked) ?? [];
  return { ...form, weekday: list.filter((campus) => campus !== form.mainCampus) };
}

/** The weekend ticks as the person left them: from now on theirs, so a new main campus leaves them. */
export function formWithWeekend(form: CampusForm, ticked: readonly unknown[]): CampusForm {
  return { ...form, weekend: campusListOf(ticked) ?? [], weekendOwn: true };
}

/**
 * What a save or a send stores from the form: the main campus and both lists
 * exactly as ticked, each said. Null while no main campus is chosen, because
 * nothing is saved without one.
 */
export function campusSaveOfForm(
  form: CampusForm,
): { campus: MainCampus; weekdayCampuses: MainCampus[]; weekendCampuses: MainCampus[] } | null {
  if (form.mainCampus === null) return null;
  return {
    campus: form.mainCampus,
    weekdayCampuses: form.weekday.filter((campus) => campus !== form.mainCampus),
    weekendCampuses: [...form.weekend],
  };
}

/** Whether two forms tick the same: the main campus and both lists, in any order. */
export function sameTicks(a: CampusForm, b: CampusForm): boolean {
  const same = (x: readonly MainCampus[], y: readonly MainCampus[]) =>
    x.length === y.length && x.every((campus) => y.includes(campus));
  return a.mainCampus === b.mainCampus && same(a.weekday, b.weekday) && same(a.weekend, b.weekend);
}
