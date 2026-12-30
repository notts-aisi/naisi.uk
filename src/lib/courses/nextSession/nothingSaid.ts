import { sessionDay } from "@/lib/courses/cantMakeIt/ahead";
import { EMPTY_LINE, cantMakeItState, type CantMakeItView } from "@/lib/courses/cantMakeIt/model";
import { NO_LINE, askState, onlineOfferedFor, requestStandingOf } from "@/lib/courses/excused/model";
import type { ExcusedOwnView, OwnExcusedSession } from "@/lib/courses/excused/own";
import { EMPTY_ONLINE_LINE, heldOnline, joiningOnlineState, type JoiningOnlineView } from "@/lib/courses/joiningOnline/model";
import { resolveSessions, sessionInstants, sessionRange, type ResolvedSession } from "@/lib/courses/sessions";
import { workClosesAt } from "@/lib/courses/weekWork/closes";
import { campusForWeek, sessionModeForWeek, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";

/**
 * WHAT THE NEXT SESSION'S CARD IS TOLD FOR SOMEBODY WHO HAS SAID NOTHING: a
 * place in `group` from week 1, told, with no line on any of the group's
 * registers and no request of their own. Worked out from the run and its
 * groups by the cards' own rules (`cantMakeItState`, `joiningOnlineState`,
 * `askState`, `onlineOfferedFor`) on lines with nothing on them, so "See it
 * as" draws the card a participant who has said nothing is drawn, reading
 * no register and no request. The real readers (`cantMakeItFor`,
 * `joiningOnlineFor`, `excusedFor`) answer the same for such a person;
 * `tests/see-as-payload-agrees.test.mjs` holds them equal.
 */

/** Whether one session of the group is held online for everybody, from its own week, as the two readers ask it. */
function sessionHeldOnline(group: CourseGroupDoc, session: ResolvedSession): boolean {
  const mode = session.occurrence === 1 ? sessionModeForWeek(group, session.weekId) : null;
  const campus = session.occurrence === 1 ? campusForWeek(group, session.weekId) : group.campus;
  return heldOnline({ mode, campus, room: session.session.location });
}

const iso = (at: Date | null): string | null => (at ? at.toISOString() : null);

export type NothingSaid = {
  cantMakeIt: CantMakeItView | null;
  joiningOnline: JoiningOnlineView | null;
  excused: ExcusedOwnView;
};

/** `groups`: the run's live groups. */
export function nothingSaidAnswers(run: CourseRunDoc, groups: readonly CourseGroupDoc[], group: CourseGroupDoc, now: Date): NothingSaid {
  const sessions = resolveSessions(run, group);
  const next = sessionRange(sessions, now).next;
  const startsAt = next ? sessionInstants(next).startsAt : null;

  const told = next ? cantMakeItState({ startsAt, cancelled: next.cancelled, line: EMPTY_LINE, now }) : null;
  const cantMakeIt: CantMakeItView | null =
    next && told?.kind === "open" ? { groupId: group.id, sessionKey: next.sessionKey, day: sessionDay(next), told: false } : null;

  const said = next
    ? joiningOnlineState({ startsAt, cancelled: next.cancelled, online: sessionHeldOnline(group, next), line: EMPTY_ONLINE_LINE, now })
    : null;
  const joiningOnline: JoiningOnlineView | null =
    next && said?.kind === "open" ? { groupId: group.id, sessionKey: next.sessionKey, day: sessionDay(next), said: false, told: false } : null;

  const closesAtDate = workClosesAt(run, groups);
  const closed = closesAtDate !== null && now.getTime() >= closesAtDate.getTime();
  const nothingAsked = requestStandingOf([]);
  const out: OwnExcusedSession[] = sessions
    .filter((session) => session.weekNumber >= 1)
    .map((session) => {
      const { startsAt: starts, endsAt } = sessionInstants(session);
      const state = askState({ startsAt: starts, cancelled: session.cancelled, line: NO_LINE, standing: nothingAsked, now });
      const ask = closed && state.open ? ({ open: false, why: "closed" } as const) : state;
      return {
        sessionKey: session.sessionKey,
        weekNumber: session.weekNumber,
        occurrence: session.occurrence,
        dateKey: session.dateKey,
        startsAt: iso(starts),
        endsAt: iso(endsAt),
        started: starts !== null && starts.getTime() <= now.getTime(),
        ended: endsAt !== null && endsAt.getTime() <= now.getTime(),
        cancelled: session.cancelled,
        register: null,
        excuse: null,
        ask,
        first: { online: ask.open && onlineOfferedFor({ when: ask.when, heldOnline: sessionHeldOnline(group, session) }) },
      };
    });

  return {
    cantMakeIt,
    joiningOnline,
    excused: { runId: run.id, groupId: group.id, asks: true, closesAt: iso(closesAtDate), closed, sessions: out, requests: [] },
  };
}
