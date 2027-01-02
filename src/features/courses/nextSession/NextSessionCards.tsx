"use client";

import { useState, type ReactNode } from "react";
import { firstName } from "@/app/(app)/dashboard/homeWords";
import type { OverviewPayload } from "@/app/api/courses/runs/[runId]/overview/route";
import type { CantMakeItView } from "@/lib/courses/cantMakeIt/model";
import type { FourChoicesView } from "@/lib/courses/fourChoices/model";
import { NEXT_WEEK } from "@/lib/courses/fourChoices/pageWords";
import { sessionOf, ticketEntryOf } from "@/lib/courses/excused/card";
import type { ExcusedOwnView } from "@/lib/courses/excused/own";
import type { JoiningOnlineView } from "@/lib/courses/joiningOnline/model";
import type { AnotherSessionView } from "@/lib/courses/visitRequest/own";
import type { ChangeGroupView } from "@/lib/courses/moveRequest/own";
import { sessionWhenLabel } from "@/lib/courses/londonLabels";
import {
  cardGroupLineWords,
  eyebrowNamesTheDay,
  hoursWords,
  movedWhyWords,
  onlineWithWords,
  sessionEyebrow,
} from "@/lib/courses/memberPageWords";
import { dayWords } from "@/lib/courses/sessionChange/words";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { visitsAroundTicket } from "@/lib/courses/visit/view";
import TicketExcuse from "../excused/TicketExcuse";
import { ticketFacts } from "../sessionChange/cardFacts";
import SessionNotice from "../sessionChange/SessionNotice";
import VisitCard from "../visit/VisitCard";
import { GoToAnotherSession, VisitRequestDeclined, VisitRequestWaiting, VisitRequestWithdrawn } from "../visitRequest/CardParts";
import { ChangeGroupButton, MoveRequestApproved, MoveRequestDeclined, MoveRequestWaiting } from "../moveRequest/CardParts";
import TicketAnswers from "../weekly/TicketAnswers";
import CantMakeIt from "../weekly/CantMakeIt";
import CantMakeItChoices, { choicesOf } from "../fourChoices/FourChoicesSheet";
import { AbsenceCard, SwapDoneCard } from "../fourChoices/CardStates";
import excuse from "../excused/Excuse.module.css";
import NextSessionCard from "./NextSessionCard";
import { useOverviewRefresh } from "./refresh";

/**
 * THE CARDS FOR A PERSON'S NEXT SESSIONS, decided once for Home and the
 * programme page, from the same two things on both: the run's overview
 * (`GET /api/courses/runs/[runId]/overview`: the group's next session, its
 * notice, the person's own one-week visits) and what the server says the
 * card can be told (`nextSessionAnswersFor`: "Can't make it", "I'm joining
 * online" and being excused), which the programme page's server page hands
 * it and Home reads from `GET /api/courses/runs/[runId]/next-session`.
 *
 * THE NEXT SESSION IS ONE CARD, "Your next session · week 2": a one-week
 * visit when its session comes first (`visitsAroundTicket`), with "Cancel this
 * visit" and the buttons acting on the host's session; otherwise their own
 * group's session (`NextSessionCard`). An evening that is off is said over it
 * (`SessionNotice`), as before.
 *
 * Home draws that one card. The programme page also draws, under it, their
 * own group's session after a visit ("Week 3") and any visit further ahead,
 * as it always listed them.
 *
 * THE BUTTONS, per session, from the server's answers alone, as the
 * programme page always drew them: for somebody taking part, being excused
 * in its states with "I'm joining online" beside it (`TicketExcuse`); for
 * somebody who facilitates the group they hold a place in, today's instant
 * "Can't make it" (`TicketAnswers`). A read that failed offers neither.
 * "Go to another session this week" beside them on their own group's card,
 * only for the week the server offers (`anotherSessionFor`) and not once
 * they have said they are joining online. While such a request waits, the
 * card carries it first, with "Withdraw the request", and keeps "Can't make
 * it" and "I'm joining online"; a decline they have not dismissed is said at
 * the top. On the programme page alone, "Change group for good" beside them
 * while a request can be sent, a request to change group waiting with its
 * Withdraw, and its decision's message at the top (`changeGroupFor`).
 * `locked` (an admin looking as the member) draws them and lets nothing be
 * pressed.
 *
 * ON AN INTAKE'S COURSE (`onIntake`, the server's answer of the course's
 * kind, never whether the four choices came back), the card carries one
 * button, "Can’t make it", opening the one page for that week (`fourChoices`,
 * drawn by `../fourChoices/`: the week's other sessions first, then joining
 * online, then missing it), in place of the request to be
 * excused, "I’m joining online" and the two request buttons; once they have
 * said they will miss it, today's "I can make it after all"; once they have
 * said they are joining online, today's way back. NOTHING ONLINE IS PRESSED
 * FROM A CARD THERE: not their own, not the card of a week they swapped into,
 * not a visit staff arranged (each offers "Can’t make it" for its week), and
 * not before they accept their group; only a word said already is drawn,
 * with its way back. After a swap of their own
 * the visit's card is the swap's (`SwapDoneCard`; a visit staff arranged keeps
 * today's `VisitCard`), and after an absence the answer's card
 * for it comes first (`AbsenceCard`), next week's card under it, or alone in
 * the course's last week. Requests stored before keep their states. Somebody
 * asked to accept their group who has not (`acceptGroupFirst`) is offered none
 * of these, only the sentence. With no four choices to draw (after the
 * course's last session, or when they could not be read) nothing is offered:
 * never the older request, whose routes refuse them there. A combined form's
 * card is exactly as above.
 *
 * WHEN THE COURSE'S KIND COULD NOT BE KNOWN (`courseNotChecked`), every
 * answer is nothing and the card draws that one sentence where its choices
 * would be, with nothing to press: each of those presses is refused then.
 */

export type CardAnswers = {
  cantMakeIt: CantMakeItView | null;
  joiningOnline: JoiningOnlineView | null;
  excused: ExcusedOwnView | null;
  anotherSession?: AnotherSessionView | null;
  /**
   * Changing group for good: handed by the programme page alone (Home never
   * is), so its button, a request waiting, and its decision's message are
   * drawn there and nowhere else.
   */
  changeGroup?: ChangeGroupView | null;
  /** On an intake's course: the four choices for the card's week (`fourChoicesFor`). Null or absent on a combined form's. */
  fourChoices?: FourChoicesView | null;
  /** On an intake's course, for somebody asked to accept their group who has not: the routes' own sentence. */
  acceptGroupFirst?: string | null;
  /** Whether the course is an intake's (`nextSessionAnswersFor`): every choice between the four choices and the older requests keys on it. */
  onIntake?: boolean;
  /** Only when the course's kind could not be known: the one sentence drawn in place of the choices (`nextSessionAnswersFor`). */
  courseNotChecked?: string | null;
};

/** The session the next session's card is about: the first visit when it comes first, else their own group's next. */
export function nextCardSession(data: OverviewPayload): { weekNumber: number; dateKey: string; startTimeLocal: string; visiting: boolean } | null {
  const facts = data.group ? ticketFacts(data.group) : null;
  const first = visitsAroundTicket(data.visits ?? [], facts).first[0] ?? null;
  if (first) return { weekNumber: first.weekNumber, dateKey: first.dateKey, startTimeLocal: first.startTimeLocal, visiting: true };
  return facts ? { weekNumber: facts.weekNumber, dateKey: facts.dateKey, startTimeLocal: facts.startTimeLocal, visiting: false } : null;
}

export default function NextSessionCards({
  runId,
  data,
  answers,
  locked = false,
  home = false,
  calendar = false,
  wrapClass,
  stackClass,
}: {
  runId: string;
  data: OverviewPayload;
  /** The server's answers; null while Home's read is on its way, or when it failed: no buttons. */
  answers: CardAnswers | null;
  locked?: boolean;
  /** Home: the next session's card alone, with Add to calendar in a row of its own. */
  home?: boolean;
  /** Offer Add to calendar on their own group's card. */
  calendar?: boolean;
  /** Wraps each card (the programme page's order on a phone). */
  wrapClass?: string;
  /** Holds the notice and the card together. */
  stackClass?: string;
}) {
  const { group } = data;
  const cantMakeIt = answers?.cantMakeIt ?? null;
  const joiningOnline = answers?.joiningOnline ?? null;
  const excused = answers?.excused ?? null;
  const another = answers?.anotherSession ?? null;
  // Never on Home, whatever it is handed.
  const change = home ? null : (answers?.changeGroup ?? null);
  // The course's kind, as the server answered it. An intake's course: the four
  // choices, or the group answer first, or nothing. Neither on a combined form's.
  const intake = answers?.onIntake === true;
  const choices = intake ? (answers?.fourChoices ?? null) : null;
  const acceptFirst = intake && !choices ? (answers?.acceptGroupFirst ?? null) : null;
  // The course's kind could not be known: this sentence where the choices would be, and nothing to press.
  const notChecked = answers?.courseNotChecked ?? null;
  const notCheckedLine = notChecked ? <p className={excuse.line}>{notChecked}</p> : null;
  // What a certificate needs, as the run home says it, for the four choices' sheet and cards.
  const ruleSentence = data.certificateNeeds ?? null;
  // What they said about joining a session online, as each press saved it.
  const [saidBySession, setSaidBySession] = useState<Record<string, boolean>>({});
  const saidOf = (view: JoiningOnlineView | null) => (view ? (saidBySession[view.sessionKey] ?? view.said) : false);
  const refreshOverview = useOverviewRefresh();
  const hearSaid = (view: JoiningOnlineView | null) => (said: boolean) => {
    if (view) setSaidBySession((was) => ({ ...was, [view.sessionKey]: said }));
    // On an intake's course the overview carries a session's link only to somebody who has said they are joining it
    // online: a word taken back has the overview read again, so the link goes at once, not at the next reload.
    if (intake && !said) refreshOverview();
  };

  const facts = group ? ticketFacts(group) : null;
  const incubator = data.programme?.kind === "incubator";
  const facilitators = (group?.facilitatorNames ?? []).map((name, index) => ({
    uid: `${group?.id ?? "group"}-${index}`,
    name,
    firstName: firstName(name) || name,
  }));
  const facilitatorFirstNames = facilitators.map((person) => person.firstName);

  // What the reader can tell us about the session their own card shows, of
  // the group it is their place in: each only when it is about that session.
  const nextKey = group?.calendar.nextSession?.sessionKey ?? null;
  const ownCantMakeIt = cantMakeIt && group?.id === cantMakeIt.groupId && nextKey === cantMakeIt.sessionKey ? cantMakeIt : null;
  const ownJoiningOnline = joiningOnline && group?.id === joiningOnline.groupId && nextKey === joiningOnline.sessionKey ? joiningOnline : null;
  // Which way in: a request an admin decides for somebody taking part, or
  // today's instant "Can't make it" for somebody who facilitates the group
  // they hold a place in (`ticketEntryOf`). Neither when the view is missing.
  const entry = ticketEntryOf(excused, group?.id ?? null);
  const ownSession = entry === "ask" ? sessionOf(excused, nextKey) : null;
  const intakeAnswers = (): ReactNode => {
    if (!facts) return null;
    const online = ownJoiningOnline ? (
      <TicketAnswers
        key={ownJoiningOnline.sessionKey}
        cantMakeIt={null}
        joiningOnline={ownJoiningOnline}
        hasLink={facts.joinUrl !== null}
        locked={locked}
        facilitatorFirstNames={facilitatorFirstNames}
        onSaidChange={hearSaid(ownJoiningOnline)}
      />
    ) : null;
    if (acceptFirst) {
      // Nothing online is offered before they accept: only a word they said already, with its way back.
      return (
        <>
          {saidOf(ownJoiningOnline) ? online : null}
          <p className={excuse.line}>{acceptFirst}</p>
        </>
      );
    }
    if (!choices) return null;
    // Said they will miss it: today's line and "I can make it after all".
    if (choices.weekNumber === facts.weekNumber && choices.miss.told) {
      return <CantMakeIt view={{ groupId: choices.own.groupId, sessionKey: choices.own.sessionKey, day: choices.own.day, told: true }} locked={locked} />;
    }
    // Said they are joining online: today's way back.
    if (saidOf(ownJoiningOnline)) return online;
    // "Can’t make it" opens the one page, which shows the week's other sessions before anything online.
    return <CantMakeItChoices key={`choices-${facts.weekNumber}`} runId={runId} weekNumber={facts.weekNumber} view={choices} />;
  };
  const ownAnswers = intake ? (
    intakeAnswers()
  ) : entry === "ask" && excused && ownSession && facts ? (
      <TicketExcuse
        key={ownSession.sessionKey}
        view={excused}
        session={ownSession}
        groupName={group?.name ?? ""}
        facilitatorFirstNames={facilitatorFirstNames}
        joiningOnline={ownJoiningOnline}
        hasLink={facts.joinUrl !== null}
        locked={locked}
        certificateNeeds={data.certificateNeeds ?? null}
        onSaidChange={hearSaid(ownJoiningOnline)}
      />
    ) : ownJoiningOnline || (entry === "instant" && ownCantMakeIt) ? (
      <TicketAnswers
        key={(ownCantMakeIt ?? ownJoiningOnline)?.sessionKey}
        cantMakeIt={entry === "instant" ? ownCantMakeIt : null}
        joiningOnline={ownJoiningOnline}
        hasLink={facts?.joinUrl !== null && facts?.joinUrl !== undefined}
        locked={locked}
        facilitatorFirstNames={facilitatorFirstNames}
        onSaidChange={hearSaid(ownJoiningOnline)}
      />
    ) : null;

  // THE PERSON'S OWN ONE-WEEK VISITS, each the card for the session they go
  // to: the buttons act on the host's session (the server's view of their
  // sessions names it), and "Cancel this visit" is offered until the earlier
  // of the two sessions starts.
  const around = visitsAroundTicket(data.visits ?? [], facts);
  const visitSessionOf = (visit: { sessionKey: string; hostGroupId: string }) =>
    excused?.sessions.find((session) => session.sessionKey === visit.sessionKey && session.visit?.groupId === visit.hostGroupId) ?? null;
  const visitCardOf = (visit: NonNullable<OverviewPayload["visits"]>[number], label: string) => {
    const onThis = joiningOnline && joiningOnline.groupId === visit.hostGroupId && joiningOnline.sessionKey === visit.sessionKey ? joiningOnline : null;
    const hostSession = entry === "ask" && !intake ? visitSessionOf(visit) : null;
    // A week they swapped themselves on an intake's course: the swap's own
    // card. A visit the course's lead or an admin arranged keeps today's card,
    // with its "Arranged by" line and its cancel question.
    if (choices?.visiting?.theirOwn && choices.visiting.groupId === visit.hostGroupId && choices.weekNumber === visit.weekNumber) {
      // Nothing online is pressed from the card: "Can’t make it" opens the page, where joining the host's session
      // online comes after the other sessions. A word said already keeps its way back.
      const saidHere = onThis ? saidOf(onThis) : false;
      const more = choicesOf(choices, onThis ? saidHere : undefined).length > 0;
      return (
        <div key={`visit-${visit.weekNumber}`} className={wrapClass}>
          <SwapDoneCard
            runId={runId}
            view={choices}
            visit={visit}
            label={label}
            ownGroupName={group?.name ?? ""}
            backOn={facts && facts.weekNumber > visit.weekNumber ? dayWords(facts.dateKey) : ""}
            locked={locked}
            answers={
              (onThis && saidHere) || more ? (
                <>
                  {more && <CantMakeItChoices runId={runId} weekNumber={visit.weekNumber} view={choices} />}
                  {onThis && saidHere && (
                    <TicketAnswers
                      key={onThis.sessionKey}
                      cantMakeIt={null}
                      joiningOnline={onThis}
                      hasLink={visit.meetingUrl !== null}
                      locked={locked}
                      facilitatorFirstNames={visit.hostFacilitatorFirstNames}
                      onSaidChange={hearSaid(onThis)}
                    />
                  )}
                </>
              ) : null
            }
          />
        </div>
      );
    }
    // A visit staff arranged, on an intake's course: "Can’t make it" for its week, opening the page, and never an
    // online press on the card; a word said already keeps its way back.
    const intakeVisitAnswers = (): ReactNode => {
      if (onThis && saidOf(onThis)) {
        return (
          <TicketAnswers
            key={onThis.sessionKey}
            cantMakeIt={null}
            joiningOnline={onThis}
            hasLink={visit.meetingUrl !== null}
            locked={locked}
            facilitatorFirstNames={visit.hostFacilitatorFirstNames}
            onSaidChange={hearSaid(onThis)}
          />
        );
      }
      const thisWeek = choices && choices.weekNumber === visit.weekNumber && choices.visiting?.groupId === visit.hostGroupId ? choices : null;
      return thisWeek && choicesOf(thisWeek, onThis ? false : undefined).length > 0 ? (
        <CantMakeItChoices key={`choices-visit-${visit.weekNumber}`} runId={runId} weekNumber={visit.weekNumber} view={thisWeek} />
      ) : null;
    };
    const card = (
      <VisitCard
        runId={runId}
        visit={visit}
        locked={locked}
        label={label}
        answers={
          intake ? (
            intakeVisitAnswers()
          ) : excused && hostSession ? (
            <TicketExcuse
              key={`visit-${visit.sessionKey}`}
              view={excused}
              session={hostSession}
              groupName={visit.hostName}
              facilitatorFirstNames={visit.hostFacilitatorFirstNames}
              joiningOnline={onThis}
              hasLink={visit.meetingUrl !== null}
              locked={locked}
              certificateNeeds={data.certificateNeeds ?? null}
            />
          ) : onThis ? (
            <TicketAnswers
              key={onThis.sessionKey}
              cantMakeIt={null}
              joiningOnline={onThis}
              hasLink={visit.meetingUrl !== null}
              locked={locked}
              facilitatorFirstNames={visit.hostFacilitatorFirstNames}
            />
          ) : (
            notCheckedLine
          )
        }
      />
    );
    return (
      <div key={`visit-${visit.weekNumber}`} className={wrapClass}>
        {card}
      </div>
    );
  };

  // Their own group's card: next, unless a visit comes first.
  const visitFirst = around.first.length > 0;
  const todayKey = londonDateKey(new Date());
  const lastSessionDate = group?.calendar.lastSessionDate ?? "";
  const eyebrowInput = facts
    ? {
        isToday: facts.dateKey === todayKey,
        isFirst: facts.dateKey === (group?.calendar.firstSessionDate ?? ""),
        isLast: lastSessionDate !== "" && facts.dateKey === lastSessionDate,
        startTimeLocal: facts.startTimeLocal,
        weekNumbers: facts.weekNumbers,
        dateKey: facts.dateKey,
        online: facts.mode === "virtual",
        home,
        next: !visitFirst,
      }
    : null;
  const schedule = facts ? data.weekSchedule.find((week) => week.weekNumber === facts.weekNumber) : undefined;
  const saidOnline = saidOf(ownJoiningOnline);
  // Going to another session that week: the waiting request in place of the
  // buttons, else the button beside them for the week the server offers.
  const offersAnother =
    another?.offer !== null &&
    another?.offer !== undefined &&
    !another.waiting &&
    group?.id === another.offer.homeGroupId &&
    facts?.weekNumber === another.offer.weekNumber &&
    !saidOnline;
  // While one waits, the request comes first and their own session's
  // buttons stay beside it: a member can always say something about their
  // own session. Withdrawn today, the line that says so, as the server reads it.
  const ownCardAnswers = (
    <>
      {another?.waiting ? (
        <VisitRequestWaiting key={another.waiting.requestId} waiting={another.waiting} locked={locked} />
      ) : another?.withdrawn ? (
        <VisitRequestWithdrawn key={another.withdrawn.requestId} line={another.withdrawn.line} />
      ) : null}
      {change?.waiting && <MoveRequestWaiting key={change.waiting.requestId} waiting={change.waiting} locked={locked} />}
      {notCheckedLine ?? ownAnswers}
      {offersAnother && !intake && !notChecked && <GoToAnotherSession runId={runId} locked={locked} />}
      {change?.offer && !intake && !notChecked && <ChangeGroupButton runId={runId} locked={locked} />}
    </>
  );
  const declined = (
    <>
      {another?.declined ? <VisitRequestDeclined key={another.declined.requestId} declined={another.declined} locked={locked} className={wrapClass} /> : null}
      {change?.declined ? <MoveRequestDeclined key={change.declined.requestId} declined={change.declined} locked={locked} className={wrapClass} /> : null}
      {change?.approved ? <MoveRequestApproved key={change.approved.requestId} approved={change.approved} className={wrapClass} /> : null}
    </>
  );
  // After an absence the server's card for it comes first, with the week's
  // sessions left; next week's card under it, or nothing under it in the
  // course's last week, when no session of their own is left.
  const absence =
    choices?.afterAbsence && (!facts || facts.weekNumber > choices.weekNumber) ? (
      <AbsenceCard runId={runId} view={choices} certificateNeeds={ruleSentence} locked={locked} />
    ) : null;
  const ownCard =
    group && facts && eyebrowInput ? (
      <NextSessionCard
        facts={facts}
        eyebrow={absence ? NEXT_WEEK : sessionEyebrow(eyebrowInput)}
        heading={
          (eyebrowNamesTheDay(eyebrowInput)
            ? ""
            : sessionWhenLabel({ weekday: -1, startTimeLocal: facts.startTimeLocal, durationMinutes: facts.durationMinutes }, facts.dateKey)) ||
          hoursWords(facts.startTimeLocal, facts.durationMinutes)
        }
        groupLine={cardGroupLineWords(group.name, facilitatorFirstNames, incubator)}
        onlineLine={onlineWithWords(group.name, facilitatorFirstNames, incubator)}
        facilitators={facilitators}
        roomChanged={schedule?.roomChanged === true}
        why={
          facts.moved
            ? movedWhyWords({
                reason: facts.moved.reason,
                usualWeekday: group.usualSlot.weekday,
                usualStartTimeLocal: group.usualSlot.startTimeLocal,
                usualRoom: group.usualSlot.location,
              })
            : ""
        }
        saidOnline={saidOnline && facts.mode !== "virtual"}
        home={home}
        calendar={calendar}
        answers={ownCardAnswers}
        next={!visitFirst}
      />
    ) : null;

  const notice = group?.sessionNotice ? <SessionNotice notice={group.sessionNotice} /> : null;
  const ownBlock: ReactNode =
    notice || ownCard || absence ? (
      <div className={wrapClass}>
        <div className={stackClass}>
          {notice}
          {absence}
          {ownCard}
        </div>
      </div>
    ) : null;

  // The label of the next session's card, on the visit when it comes first:
  // "Your last session" when the visit is in their programme's last week.
  const lastWeekNumber = Math.max(0, ...data.weekSchedule.filter((week) => !week.cancelled).map((week) => week.weekNumber));
  const visitLabel = (visit: { weekNumber: number; dateKey: string; startTimeLocal: string }) =>
    sessionEyebrow({
      isToday: visit.dateKey === todayKey,
      isFirst: false,
      isLast: lastWeekNumber > 0 && visit.weekNumber === lastWeekNumber,
      startTimeLocal: visit.startTimeLocal,
      weekNumbers: [visit.weekNumber],
      home,
    });

  if (home) {
    const first = around.first[0] ?? null;
    if (first) {
      // A cancelled evening of their own group's is said under the visit,
      // where the programme page says it, never over a session it is not about.
      return (
        <>
          {declined}
          {visitCardOf(first, visitLabel(first))}
          {notice}
        </>
      );
    }
    return (
      <>
        {declined}
        {ownBlock}
      </>
    );
  }
  // A request to change group waiting with no card of their own to carry it
  // (no session of theirs still to come): drawn by itself, so Withdraw is never out of reach.
  const strayMoveWaiting =
    change?.waiting && !ownCard ? (
      <div className={wrapClass}>
        <MoveRequestWaiting key={change.waiting.requestId} waiting={change.waiting} locked={locked} />
      </div>
    ) : null;
  return (
    <>
      {declined}
      {strayMoveWaiting}
      {around.first.map((visit, at) => visitCardOf(visit, at === 0 ? visitLabel(visit) : ""))}
      {ownBlock}
      {around.later.map((visit) => visitCardOf(visit, ""))}
    </>
  );
}
