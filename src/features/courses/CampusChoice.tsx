import type { ReactNode } from "react";
import ChoiceCards, { TickCards } from "@/components/ui/ChoiceCards";
import { GROUP_CAMPUSES, MAIN_CAMPUSES, type GroupCampus, type MainCampus } from "@/lib/courses/campus";
import { formWithMain, formWithWeekday, formWithWeekend, weekdayChoices, type CampusForm } from "@/lib/courses/campusForm";
import {
  CAMPUS,
  CAMPUS_LABEL,
  GROUP_CAMPUS_LINE,
  MAIN_CAMPUS_LINE,
  MAIN_CAMPUS_TITLE,
  WEEKDAY_CAMPUSES_LINE,
  WEEKDAY_CAMPUSES_TITLE,
  WEEKEND_CAMPUSES_LINE,
  WEEKEND_CAMPUSES_TITLE,
} from "@/lib/courses/campusWords";

/**
 * THE CAMPUS QUESTIONS, as the kit's cards (`ChoiceCards` for one of a few,
 * `TickCards` for any of a few), so every place that asks one draws the same
 * choices in the same order with the same words.
 */

const GROUP_OPTIONS = GROUP_CAMPUSES.map((value) => ({ value, label: CAMPUS_LABEL[value] }));
const MAIN_OPTIONS = MAIN_CAMPUSES.map((value) => ({ value, label: CAMPUS_LABEL[value] }));

/**
 * A GROUP'S CAMPUS: four cards, two by two (Jubilee, University Park, Sutton
 * Bonington, Online), with the line that setting it emails nobody. Drawn only
 * where a group's own campus is set and that is true: the campus picker (its
 * route emails nobody) and the run editor's group card (a write from the
 * browser).
 */
export function GroupCampusChoice({
  name,
  ariaLabel,
  value,
  onChange,
  disabled,
}: {
  name: string;
  /** "Campus for Group B", where several groups' choices share a page. */
  ariaLabel?: string;
  value: GroupCampus | null;
  onChange: (campus: GroupCampus) => void;
  disabled?: boolean;
}) {
  return (
    <ChoiceCards
      name={name}
      legend={CAMPUS}
      ariaLabel={ariaLabel}
      options={GROUP_OPTIONS}
      value={value}
      onChange={onChange}
      columns={2}
      note={GROUP_CAMPUS_LINE}
      disabled={disabled}
    />
  );
}

/**
 * A PERSON'S MAIN CAMPUS: three cards, one a row (Jubilee, University Park,
 * Sutton Bonington), under "Your main campus" and its line. Never Online.
 */
export function MainCampusChoice({
  name,
  value,
  onChange,
  error,
  disabled,
}: {
  name: string;
  value: MainCampus | null;
  onChange: (campus: MainCampus) => void;
  /** What is missing, when a save or a send needs it. */
  error?: string | null;
  disabled?: boolean;
}) {
  return (
    <ChoiceCards
      name={name}
      legend={MAIN_CAMPUS_TITLE}
      line={MAIN_CAMPUS_LINE}
      options={MAIN_OPTIONS}
      value={value}
      onChange={onChange}
      error={error}
      disabled={disabled}
    />
  );
}

const optionsOf = (campuses: readonly MainCampus[]) => campuses.map((value) => ({ value, label: CAMPUS_LABEL[value] }));

/**
 * WHERE A PERSON CAN GET TO: their main campus (`MainCampusChoice`), then
 * under it the two questions as ticks: "On weekdays, I can also get to" (the
 * campuses other than the main one, none ticked to start) and "At weekends, I
 * can get to" (all three, the main one ticked to start), each with its line.
 * What is ticked, and how a new main campus moves the ticks, is
 * `src/lib/courses/campusForm.ts`; the page saves `campusSaveOfForm(form)`.
 * Never Online: whether somebody can join online is asked where it always was.
 *
 * `boxClassName`, when given, puts each question in its own card (When
 * you're free).
 */
export function CampusQuestions({
  name,
  form,
  onChange,
  error,
  disabled,
  boxClassName,
}: {
  /** The stem of the three sets' names and ids. Unique on the page. */
  name: string;
  form: CampusForm;
  onChange: (next: CampusForm) => void;
  /** What is missing on the main campus, when a save or a send needs it. */
  error?: string | null;
  disabled?: boolean;
  boxClassName?: string;
}) {
  const wrap = (question: ReactNode) => (boxClassName ? <div className={boxClassName}>{question}</div> : question);
  return (
    <>
      {wrap(
        <MainCampusChoice
          name={name}
          value={form.mainCampus}
          onChange={(main) => onChange(formWithMain(form, main))}
          error={error}
          disabled={disabled}
        />,
      )}
      {wrap(
        <TickCards
          name={`${name}-weekdays`}
          legend={WEEKDAY_CAMPUSES_TITLE}
          line={WEEKDAY_CAMPUSES_LINE}
          options={optionsOf(weekdayChoices(form.mainCampus))}
          value={form.weekday}
          onChange={(ticked) => onChange(formWithWeekday(form, ticked))}
          disabled={disabled}
        />,
      )}
      {wrap(
        <TickCards
          name={`${name}-weekends`}
          legend={WEEKEND_CAMPUSES_TITLE}
          line={WEEKEND_CAMPUSES_LINE}
          options={MAIN_OPTIONS}
          value={form.weekend}
          onChange={(ticked) => onChange(formWithWeekend(form, ticked))}
          disabled={disabled}
        />,
      )}
    </>
  );
}
