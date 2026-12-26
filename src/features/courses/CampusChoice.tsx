import ChoiceCards from "@/components/ui/ChoiceCards";
import { GROUP_CAMPUSES, MAIN_CAMPUSES, type GroupCampus, type MainCampus } from "@/lib/courses/campus";
import {
  CAMPUS,
  CAMPUS_LABEL,
  GROUP_CAMPUS_LINE,
  MAIN_CAMPUS_LINE,
  MAIN_CAMPUS_TITLE,
} from "@/lib/courses/campusWords";

/**
 * THE TWO CAMPUS QUESTIONS, as the kit's cards (`ChoiceCards`), so every place
 * that asks one draws the same choices in the same order with the same words.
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
