import { emailSuffix, emailedLine } from "@/lib/words/emails";
import styles from "./EmailedLine.module.css";

type Props = {
  /**
   * How many people the press beside this line emails. Nought says so. The
   * number the sending route will email, taken from that route (its preview),
   * never a tally of what the browser holds: see `src/lib/words/emails.ts`.
   * Until the route has answered, draw no line rather than a guess.
   */
  count: number;
  /** The one person's name, used only when `count` is exactly one. */
  name?: string | null;
  /**
   * Who they are, in place of the count, when the button beside the line
   * already says how many: "Everybody in the group". Ignored when nobody is
   * emailed, so the line can never describe people who are not written to.
   */
  who?: string | null;
  className?: string;
};

/**
 * WHO GETS AN EMAIL: the one line that stands beside or under a press that
 * emails, or that could have and does not.
 *
 * It always says something. With nobody to email it reads "Nobody is
 * emailed.", never an empty space, so a form that sends nothing says so as
 * plainly as one that sends to everybody. The words come from
 * `src/lib/words/emails.ts`, the same module the button's own label uses
 * (`withEmails`), so the line and the button cannot count differently.
 *
 * A plain paragraph, not a live region: it describes the press, and the
 * press is what a screen reader reaches next.
 */
export default function EmailedLine({ count, name, who, className }: Props) {
  const nobody = emailSuffix(count) === "";
  const shown = !nobody && who && who.trim() ? who.trim() : emailedLine(count, name);
  return <p className={[styles.line, className ?? ""].filter(Boolean).join(" ")}>{shown}</p>;
}
