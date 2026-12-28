import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import PlaceByHandEmail from "@/emails/PlaceByHandEmail";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { intakeApplicationUrl } from "@/lib/email/intakeConfirmation";
import { sendEmail } from "@/lib/email/send";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { normaliseEmail } from "@/lib/firestore/emailDocId";
import { goByNameOf } from "@/lib/names/staffName";
import { normaliseIntakeApplication } from "../apply/normalise";
import { holdsAPlace } from "../apply/replyRules";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId } from "../collections";
import { claimEmail, finishAfterSend, releaseEmail, releaseEmailMayHaveGone } from "../decide/emailMarker";
import { stampToldByHand, type AddGate, type AddedPlace } from "./add";
import * as W from "./words";

/**
 * THE TWO EMAILS OF GIVING SOMEBODY A PLACE BY HAND, in the approved words
 * exactly (`./words.ts`), drawn by `src/emails/PlaceByHandEmail.tsx`.
 *
 * TRANSACTIONAL, both: each is about one person's own place, and consults no
 * notification preference (`tests/notification-classification.test.mjs`).
 * Neither asks a test to the sender's own address first: their words are
 * fixed, with no intake's own wording.
 *
 *  - "You have a place on [course], [term]" (`sendAddedEmail`), to the person
 *    given a place with "Add and email", after the place is written, once:
 *    behind a claimed marker on their record (`addedEmail`), as every email
 *    sent after a commit is (`../decide/emailMarker.ts`). Once it went, a seat
 *    whose group it named is stamped told (`stampToldByHand`); an email that
 *    did not go leaves the seat untold, for the next publish of the groups.
 *    Its one button only opens their own page.
 *  - "Join NAISI" (`sendJoinLink`), to an address with no account, asking its
 *    owner to make one first. At most one to one address for one course in a
 *    London day, read from the email log itself (that kind, that address,
 *    that day): nothing new is kept about somebody with no account. Two
 *    presses in the same instant could both pass that check and both send.
 */

/** The address of the page that makes an account, or "" when the site has no address of its own. */
function registerUrl(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
  return base ? `${base}/register` : "";
}

/** The marker on the person's record that makes the place's email go once. */
export const ADDED_EMAIL_MARKER = "addedEmail";

/**
 * Whether the place's email went: one message, to the one address, after the place was written, claimed first. A
 * place given back or ended before the claim is not emailed. Never throws.
 */
export async function sendAddedEmail(
  db: Firestore,
  added: AddedPlace,
  by: { uid: string },
  at: { termId: string; intakeId: string },
): Promise<boolean> {
  const link = intakeApplicationUrl(at.termId, at.intakeId);
  if (!added.to || !link) return false;
  const ref = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(at.termId, at.intakeId, added.uid));
  let mailing = false;
  let went = false;
  try {
    const claimed = await claimEmail(db, ref, ADDED_EMAIL_MARKER, new Date(), async (_tx, data) => {
      const record = normaliseIntakeApplication(ref.id, data);
      return record !== null && record.via === "hand" && holdsAPlace(record);
    });
    if (!claimed) return false;
    mailing = true;
    const result = await sendEmail({
      to: added.to,
      subject: W.addedSubject(added.courseName, added.term),
      react: PlaceByHandEmail({
        email: {
          subject: W.addedSubject(added.courseName, added.term),
          paragraphs: [W.addedParagraph(added.firstName, added.facts)],
          button: { label: W.SEE_YOUR_PLACE, href: link },
          after: [],
        },
      }),
      kind: "course-added-by-hand",
      actorUid: by.uid,
      referenceId: `${at.termId}__${at.intakeId}`,
    });
    if (result.delivered.length === 0) {
      await releaseEmail(ref, ADDED_EMAIL_MARKER);
      return false;
    }
    // It went: from here the claim is never let go. A uid is logged, never an address.
    went = true;
    await finishAfterSend(ref, ADDED_EMAIL_MARKER, "went", (err, attempt) =>
      console.error("[add by hand] the finish of a sent email could not be written", at.termId, at.intakeId, added.uid, attempt, err),
    );
    if (added.tells) {
      await stampToldByHand(db, added.tells, added.uid).catch((err) =>
        console.error("[add by hand] the seat told by the email could not be stamped", added.tells?.runId, added.uid, err),
      );
    }
    return true;
  } catch (err) {
    // A uid, never an address.
    console.error("[add by hand] the email did not go", at.termId, at.intakeId, added.uid, err);
    if (went) return true;
    // A mail call that threw may still have handed the email over: its marker says so.
    if (mailing) await releaseEmailMayHaveGone(ref, ADDED_EMAIL_MARKER);
    else await releaseEmail(ref, ADDED_EMAIL_MARKER);
    return false;
  }
}

/** The shape every address the site emails has: something, an at sign, a domain with a dot. */
const ADDRESS_SHAPE = /^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/;

export type JoinLinkOutcome = { ok: true; to: string } | { ok: false; status: 400 | 409 | 502; error: string };

/** "Send them a link": the address, the day's one send, and the email. The caller has asked who may (`readAddGate`). */
export async function sendJoinLink(
  db: Firestore,
  actor: SessionUser,
  at: { termId: string; intakeId: string },
  gate: Pick<AddGate, "entry">,
  typed: string,
  now: Date = new Date(),
): Promise<JoinLinkOutcome> {
  const to = normaliseEmail(typed);
  if (!ADDRESS_SHAPE.test(to) || to.length > 320) return { ok: false, status: 400, error: W.NOT_AN_ADDRESS };
  const link = registerUrl();
  if (!link) return { ok: false, status: 409, error: W.NO_SITE_ADDRESS };
  // The day's one send to this address for this course, read from the email log: two equalities, then the day.
  const reference = `${at.termId}__${at.intakeId}`;
  const today = londonDateKey(now);
  const sent = await db.collection("emailSends").where("kind", "==", "course-join-link").where("to", "==", to).get();
  for (const doc of sent.docs) {
    const row = (doc.data() ?? {}) as Record<string, unknown>;
    const sentAt = row.sentAt instanceof Date ? row.sentAt : typeof (row.sentAt as { toDate?: () => Date } | undefined)?.toDate === "function" ? (row.sentAt as { toDate: () => Date }).toDate() : null;
    if (row.referenceId === reference && sentAt && londonDateKey(sentAt) === today) return { ok: false, status: 409, error: W.ALREADY_LINKED_TODAY };
  }
  const giver = await db.collection("users").doc(actor.uid).get();
  const who = (giver.exists ? firstWord(goByNameOf(giver.data()) ?? "") : "") || firstWord(actor.displayName ?? "");
  try {
    const result = await sendEmail({
      to,
      subject: W.JOIN_SUBJECT,
      react: PlaceByHandEmail({
        email: {
          subject: W.JOIN_SUBJECT,
          paragraphs: [W.joinFirstParagraph(who, gate.entry.name)],
          button: { label: W.MAKE_AN_ACCOUNT, href: link },
          after: [W.JOIN_IGNORE],
        },
      }),
      kind: "course-join-link",
      actorUid: actor.uid,
      referenceId: reference,
    });
    if (result.suppressed.length > 0 || result.held.length > 0) return { ok: false, status: 409, error: W.LINK_NOT_SENT };
    return { ok: true, to };
  } catch (err) {
    console.error("[add by hand] the link to join did not go", at.termId, at.intakeId, err);
    return { ok: false, status: 502, error: W.LINK_NOT_SENT };
  }
}
