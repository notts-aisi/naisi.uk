import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { firstNamesOf } from "@/lib/courses/facilitatorNotes/leadLines";
import {
  LEAD_LINE_WORDS,
  fromFacilitatorsFootWords,
  noteByWords,
  noteKindsWords,
  notedAgainWords,
  notedPromptWords,
  noteWhenWords,
  notesCountWords,
  spokeToWords,
} from "@/lib/courses/facilitatorNotes/leadWords";
import { forLeadOrAdmin, notesAbout } from "@/lib/courses/facilitatorNotes/reader";
import { readRunLeads } from "@/lib/courses/programmeLead";
import type { SessionUser } from "@/lib/firebase/session";
import type { FromFacilitatorsView } from "./model";

/**
 * "FROM FACILITATORS" ON ONE PERSON'S PANEL AND PAGE, on an intake's course:
 * every note a facilitator wrote about them after a session of THIS course
 * ("Hadn’t done the reading", "Stood out", "One for the committee", each with
 * its note), newest first, who wrote each, and, after a second "Hadn’t done
 * the reading", the prompt to talk to them or who spoke to them and when.
 *
 * READ THROUGH THE ONE READER (`notesAbout`), behind a reader minted by
 * `forLeadOrAdmin` for the course: an admin, or a lead of the course who
 * stands (every co-lead too). Called by the person's page's loader after its
 * own gate (`loadTeamPersonPage`, which also refuses a view-as session), and
 * only on an intake's course. Nothing for anybody else, nothing about the
 * reader themselves, and nothing at all while no note stands: the card is
 * not drawn.
 *
 * Who reads it, said at its foot, names every lead who stands through the
 * one reader of leads (`readRunLeads`) and the one words helper. Nothing is
 * written here and nobody is emailed.
 */
export async function fromFacilitatorsOf(
  db: Firestore,
  actor: SessionUser,
  input: { runId: string; uid: string; firstName: string; termId: string; intakeId: string },
): Promise<FromFacilitatorsView | null> {
  const { runId, uid, termId, intakeId } = input;
  if (actor.uid === uid) return null;
  const reader = await forLeadOrAdmin(db, actor, runId);
  if (!reader) return null;
  const person = await notesAbout(reader, runId, uid);
  if (person.notes.length === 0) return null;
  const firstName = input.firstName.trim() || person.name.trim().split(/\s+/)[0] || "This person";
  const second = person.second;
  const spoken = second && !second.open && second.spokenTo ? second.spokenTo : null;
  const [leads, pressedBy] = await Promise.all([
    readRunLeads(db, runId),
    spoken?.byUid ? firstNamesOf(db, [spoken.byUid]) : Promise.resolve(new Map<string, string>()),
  ]);
  return {
    title: LEAD_LINE_WORDS.title,
    count: notesCountWords(person.notes.length),
    prompt: second && second.open ? notedPromptWords(second.sessions.length) : null,
    spoken: spoken
      ? {
          line: spokeToWords(spoken.byUid ? (pressedBy.get(spoken.byUid) ?? null) : null, spoken.at),
          at: spoken.at ? spoken.at.toISOString() : null,
          again: notedAgainWords(firstName),
        }
      : null,
    action: `/api/admissions/forms/${encodeURIComponent(termId)}/programmes/${encodeURIComponent(intakeId)}/people/${encodeURIComponent(uid)}/spoken-to`,
    press: { mark: LEAD_LINE_WORDS.markSpokenTo, undo: LEAD_LINE_WORDS.undo, saving: LEAD_LINE_WORDS.saving, failed: LEAD_LINE_WORDS.failed },
    notes: [...person.notes].reverse().map((note) => ({
      key: `${note.reportId}:${note.sessionKey}`,
      when: noteWhenWords(note.weekNumber, note.sessionAt),
      kinds: noteKindsWords(note),
      note: note.note,
      by: noteByWords(note.writerUid ? note.writerName : null, note.groupName, note.covering),
    })),
    foot: fromFacilitatorsFootWords(
      leads.map((lead) => ({ uid: lead.uid, firstName: lead.firstName })),
      actor.uid,
      firstName,
    ),
  };
}
