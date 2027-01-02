import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import AskedAgainEmail from "@/emails/AskedAgainEmail";
import { courseWeekUrl } from "@/lib/email/courseNudgeEmail";
import { sendEmail } from "@/lib/email/send";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import type { AskEntry } from "./model";
import { leadNameForThePerson } from "./lead";
import { askForThePerson } from "./person";
import { askEmailWords } from "./words";

/**
 * THE ASK'S EMAIL, to the one person asked, at their account's address: who
 * asked and as what, the piece, the week, why, what is wanted, the day and a
 * button to the week's page (`askEmailWords`, from the one whitelist of what
 * the person may be told). Transactional, kind `course-asked-again`: it is
 * about the person's own work and owed to them by the press, so no row is
 * consulted and it carries no notice marker, as the feedback email does.
 * For a facilitator's own work (`ownWork`) its line of who can see it names
 * the person, every lead of the course (read where the card reads it,
 * `leadNameForThePerson`) and the admins, as the card does.
 * Sent by the asking route after its write, outside the transaction; it
 * answers whether it went, and never throws.
 */
export async function sendAskEmail(
  db: Firestore,
  input: { runId: string; uid: string; weekNumber: number; title: string; ask: AskEntry; ownWork: boolean },
): Promise<boolean> {
  try {
    const [person, asker, leadName] = await Promise.all([
      db.collection("users").doc(input.uid).get(),
      input.ask.byUid ? db.collection("users").doc(input.ask.byUid).get() : Promise.resolve(null),
      input.ownWork ? leadNameForThePerson(db, input.runId, input.uid) : Promise.resolve(null),
    ]);
    const data = person.exists ? ((person.data() ?? {}) as Record<string, unknown>) : {};
    const address = typeof data.email === "string" ? data.email.trim() : "";
    if (!address) return false;
    const viewer = { role: typeof data.role === "string" ? data.role : null };
    const askerName = asker?.exists ? nameForViewer(viewer, accountNamesOf(asker.data() ?? {}), "") : "";
    const words = askEmailWords(
      askForThePerson(input.ask, askerName ? { name: askerName, firstName: askerName.split(/\s+/)[0] } : null),
      { title: input.title, weekNumber: input.weekNumber },
      { ownWork: input.ownWork, leadName },
    );
    const result = await sendEmail({
      to: address,
      subject: words.subject,
      react: AskedAgainEmail({ words, link: courseWeekUrl(process.env.NEXT_PUBLIC_APP_URL ?? "", input.runId, input.weekNumber) }),
      kind: "course-asked-again",
      actorUid: input.ask.byUid,
      referenceId: input.runId,
    });
    return result.suppressed.length === 0;
  } catch (err) {
    // Uid only: an address must not reach the logs.
    console.error("[courses asked again] email failed", input.runId, input.uid, err);
    return false;
  }
}
