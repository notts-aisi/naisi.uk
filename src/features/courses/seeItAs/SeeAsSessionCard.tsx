import InitialsChip from "@/components/ui/InitialsChip";
import { firstName } from "@/app/(app)/dashboard/homeWords";
import type { OverviewPayload } from "@/app/api/courses/runs/[runId]/overview/route";
import { memberLineWords } from "@/lib/courses/explainers/words";
import { sessionWhenLabel } from "@/lib/courses/londonLabels";
import {
  MOVED_THIS_WEEK,
  ROOM_CHANGED,
  cardGroupLineWords,
  eyebrowNamesTheDay,
  hoursWords,
  movedWhyWords,
  sessionEyebrow,
} from "@/lib/courses/memberPageWords";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { ticketFacts } from "../sessionChange/cardFacts";
import SessionNotice from "../sessionChange/SessionNotice";
import styles from "@/features/courses/weekly/weekly.module.css";

/**
 * THE SESSION CARD BESIDE A WEEK IN SECTIONS, IN "SEE IT AS": the card a
 * participant placed in the group reads there (Home's card for their next
 * session, `WeekSessionCard`), drawn LOCKED, with nothing that can be
 * pressed: its eyebrow, day and time, room and campus, the group and its
 * facilitators, why a moved session moved, and an evening that is off over
 * it, in the card's own words and styles.
 *
 * WHAT IS LEFT OUT, and why: the buttons ("Can't make it", "I'm joining
 * online", going to another session) are drawn from what the server says a
 * person may tell about their own sessions, which "See it as" never reads
 * (with nothing read, the real card offers none); "Add to calendar" makes a
 * calendar link for a person; and the joining link is never handed to "See it
 * as" at all. None of them is imported here, so none can be pressed.
 */
export default function SeeAsSessionCard({ data }: { data: OverviewPayload }) {
  const group = data.group;
  const facts = group ? ticketFacts(group) : null;
  if (!group || !facts) return null;
  const facilitators = group.facilitatorNames.map((name, index) => ({ uid: `${group.id}-${index}`, name, firstName: firstName(name) || name }));
  const firstNames = facilitators.map((person) => person.firstName);
  const incubator = data.programme?.kind === "incubator";
  const todayKey = londonDateKey(new Date());
  const eyebrowInput = {
    isToday: facts.dateKey === todayKey,
    isFirst: facts.dateKey === group.calendar.firstSessionDate,
    isLast: group.calendar.lastSessionDate !== "" && facts.dateKey === group.calendar.lastSessionDate,
    startTimeLocal: facts.startTimeLocal,
    weekNumbers: facts.weekNumbers,
    dateKey: facts.dateKey,
    online: facts.mode === "virtual",
    home: true,
    next: true,
  };
  const heading =
    (eyebrowNamesTheDay(eyebrowInput)
      ? ""
      : sessionWhenLabel({ weekday: -1, startTimeLocal: facts.startTimeLocal, durationMinutes: facts.durationMinutes }, facts.dateKey)) ||
    hoursWords(facts.startTimeLocal, facts.durationMinutes);
  const roomChanged = data.weekSchedule.find((week) => week.weekNumber === facts.weekNumber)?.roomChanged === true;
  const why = facts.moved
    ? movedWhyWords({
        reason: facts.moved.reason,
        usualWeekday: group.usualSlot.weekday,
        usualStartTimeLocal: group.usualSlot.startTimeLocal,
        usualRoom: group.usualSlot.location,
      })
    : "";
  const chip = facts.moved ? (
    <span className={styles.warnChip}>{MOVED_THIS_WEEK}</span>
  ) : roomChanged && facts.place ? (
    <span className={styles.warnChip}>{ROOM_CHANGED}</span>
  ) : null;
  const groupLine = cardGroupLineWords(group.name, firstNames, incubator);
  return (
    <>
      {group.sessionNotice && <SessionNotice notice={group.sessionNotice} />}
      <section className={`${styles.ticket} ${styles.ticketHome}`} aria-label="Your next session">
        <div className={styles.ticketBody}>
          <div className={styles.nextHead}>
            <p className={styles.ticketEyebrow}>{sessionEyebrow(eyebrowInput)}</p>
            {chip}
            {facts.mode === "in-person" && <span className={styles.plainChip}>In person this week</span>}
          </div>
          <h2 className={styles.ticketWhen}>{heading}</h2>
          {facts.place && <p className={`${styles.ticketRoom} ${styles.nextLine}`}>{facts.place}</p>}
          {groupLine && (
            <p className={`${styles.ticketWith} ${styles.nextLine}`}>
              {facilitators.length > 0 && (
                <span className={styles.faces} aria-hidden="true">
                  {facilitators.map((person) => (
                    <InitialsChip key={person.uid} name={person.name} uid={person.uid} size="sm" />
                  ))}
                </span>
              )}
              <span>{groupLine}</span>
            </p>
          )}
          {why && <p className={styles.ticketNote}>{why}</p>}
          {facts.missing && <p className={styles.ticketNote}>{facts.missing}</p>}
          {facts.explainer && <p className={styles.ticketExplainer}>{memberLineWords(facts.explainer.minutes, facts.explainer.topic)}</p>}
        </div>
      </section>
    </>
  );
}
