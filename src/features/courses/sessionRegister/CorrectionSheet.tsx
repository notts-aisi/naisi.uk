"use client";

import LineSheet, { type LineSheetTarget } from "../registerCorrection/LineSheet";
import { visitorCorrectionWords } from "@/lib/courses/visit/words";
import { correctionChoices, type RegisterData, type RegisterLineView, type RegisterView } from "./model";

/**
 * ONE LINE OF A FINISHED REGISTER ON AN INTAKE'S COURSE, opened from its
 * line: the register's own correction sheet (`LineSheet`), with this
 * register's six answers and how late. A facilitator of the group asks for a
 * correction; an admin or the course's lead corrects it with a reason;
 * anybody else reads what became of it. Which is the GET's answer
 * (`caller.corrects`, `caller.standing`), and the routes decide again.
 */
export default function CorrectionSheet({
  data,
  view,
  line,
  groupId,
  mode,
  requestsBase,
  onClose,
  onDone,
}: {
  data: RegisterData;
  view: RegisterView;
  line: RegisterLineView;
  groupId: string;
  mode: "ask" | "correct" | "read";
  requestsBase: string | null;
  onClose: () => void;
  onDone: (said: string) => void;
}) {
  const key = view.key;
  const session = view.session;
  const status = data.records[key]?.[line.uid] ?? null;
  const target: LineSheetTarget = {
    person: { uid: line.uid, name: line.name },
    session: { weekNumber: session.weekNumber, occurrence: session.occurrence, dateKey: session.dateKey },
    line: { status, online: data.online[key]?.[line.uid] === true },
    setBy: data.setBy[key]?.[line.uid] ?? null,
    story: data.corrections[key]?.[line.uid] ?? null,
    request: data.requests[key]?.[line.uid] ?? null,
  };
  const member = data.members.find((each) => each.uid === line.uid);
  const visiting = member?.visitingFrom?.find((each) => each.weekNumber === session.weekNumber) ?? null;
  if (visiting) {
    target.visitorNote = visitorCorrectionWords({
      firstName: line.name.trim().split(/\s+/)[0] ?? "",
      weekNumber: session.weekNumber,
      homeName: visiting.groupName,
      hostName: data.group.name,
    });
  }
  const sessionLabelOf = (sessionKey: string) => {
    const on = data.sessions.find((each) => each.sessionKey === sessionKey);
    return on ? `week ${on.weekNumber}${on.occurrence > 1 ? `, session ${on.occurrence}` : ""}` : "another week";
  };
  return (
    <LineSheet
      open
      onClose={onClose}
      groupId={groupId}
      mode={mode}
      target={target}
      requestHref={requestsBase ? (id: string) => `${requestsBase}/${encodeURIComponent(id)}` : null}
      sessionLabelOf={sessionLabelOf}
      onDone={onDone}
      marksExcused={data.caller?.marksExcused === true}
      excusalStands={data.excusalStands[key]?.includes(line.uid) ?? false}
      answers={correctionChoices(line, view.heldOnline)}
    />
  );
}
