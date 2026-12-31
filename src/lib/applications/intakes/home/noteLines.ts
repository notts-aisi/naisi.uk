import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { firstNamesOf, handsAskedOn } from "@/lib/courses/facilitatorNotes/leadLines";
import { LEAD_LINE_WORDS, handAskedWords, handNoteWords, notedByWords, notedTitleWords } from "@/lib/courses/facilitatorNotes/leadWords";
import { forLeadOrAdmin, secondNotesOn } from "@/lib/courses/facilitatorNotes/reader";
import { reportAnchorId } from "@/lib/courses/sessionReports/words";
import type { SessionUser } from "@/lib/firebase/session";
import type { NeedLine } from "./load";

/**
 * WHAT AN INTAKE'S HOME SAYS UNDER NEEDS YOU FROM ITS FACILITATORS' REPORTS,
 * for an admin and the course's leads (every co-lead who stands), read
 * through the notes' one reader behind its own gate (`forLeadOrAdmin`),
 * asked again here after the home's:
 *
 *  - AFTER A SECOND "HADN’T DONE THE READING" NOTE about somebody (two
 *    sessions or more, whoever wrote them), while some such note has no "spoken
 *    to" stamp: amber, "{name} has been noted as not prepared twice. Talk to
 *    them." with who wrote the notes and in which weeks, the way to their
 *    panel (`?person=`) and "Mark as spoken to". Never about the reader.
 *  - A HAND A FACILITATOR ASKED FOR in a sent report, not yet followed up:
 *    "{first name} asked for a hand in the week {n} report" with what would
 *    help quoted, the way to that report on the reports page and "Done".
 *    Never a report the reader wrote.
 *
 * Worked out at each load and nothing is stored here; each press writes
 * through its own route. Nobody is emailed.
 */
export async function noteLinesOf(
  db: Firestore,
  user: SessionUser,
  input: { runId: string; termId: string; intakeId: string; base: string },
): Promise<NeedLine[]> {
  const { runId, base } = input;
  const reader = await forLeadOrAdmin(db, user, runId);
  if (!reader) return [];
  const [seconds, hands] = await Promise.all([secondNotesOn(reader, runId), handsAskedOn(reader, runId)]);
  const writers = await firstNamesOf(
    db,
    hands.flatMap((hand) => (hand.writerUid ? [hand.writerUid] : [])),
  );
  const api = `/api/admissions/forms/${encodeURIComponent(input.termId)}/programmes/${encodeURIComponent(input.intakeId)}`;
  const press = (label: string, action: string) =>
    ({ label, busy: LEAD_LINE_WORDS.saving, failed: LEAD_LINE_WORDS.failed, action, method: "POST" }) as const;
  const lines: NeedLine[] = [];
  for (const second of seconds) {
    if (!second.open) continue;
    lines.push({
      key: `second-note:${second.uid}`,
      tone: "warning",
      title: notedTitleWords(second.name, second.sessions.length),
      detail: notedByWords(second.writerNames, second.writerGone, second.sessions.map((session) => session.weekNumber)),
      action: { href: `${base}/people?person=${encodeURIComponent(second.uid)}`, label: LEAD_LINE_WORDS.readTheNotes },
      press: press(LEAD_LINE_WORDS.markSpokenTo, `${api}/people/${encodeURIComponent(second.uid)}/spoken-to`),
    });
  }
  for (const hand of hands) {
    lines.push({
      key: `hand:${hand.reportId}`,
      tone: "accent",
      title: handAskedWords(hand.writerUid ? (writers.get(hand.writerUid) ?? null) : null, hand.weekNumber),
      detail: handNoteWords(hand.handNote),
      action: { href: `${base}/surveys/reports#${reportAnchorId(hand.reportId)}`, label: LEAD_LINE_WORDS.readIt },
      // A quiet press: the line's way is to read the report; Done only takes the line away.
      press: { ...press(LEAD_LINE_WORDS.done, `${api}/reports/${encodeURIComponent(hand.reportId)}/follow-up`), quiet: true },
    });
  }
  return lines;
}
