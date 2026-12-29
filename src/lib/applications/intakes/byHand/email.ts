import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import PlaceByHandEmail from "@/emails/PlaceByHandEmail";
import { handoverAfter } from "@/lib/applications/decisionDay/emailState";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { intakeApplicationUrl } from "@/lib/email/intakeConfirmation";
import { sendEmail } from "@/lib/email/send";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { normaliseEmail } from "@/lib/firestore/emailDocId";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { goByNameOf } from "@/lib/names/staffName";
import { normaliseIntakeApplication } from "../apply/normalise";
import { holdsAPlace } from "../apply/replyRules";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId } from "../collections";
import { claimEmail, finishAfterSend, releaseEmail, releaseEmailMayHaveGone } from "../decide/emailMarker";
import { TEST_SUBJECT_MARK } from "../confirmationWords";
import { stampToldByHand, type AddGate, type AddedPlace } from "./add";
import { byHandTestEmails, type ByHandEmail } from "./emailTest";
import { byHandTested } from "./emailTestRecord";
import * as W from "./words";

/**
 * THE TWO EMAILS OF GIVING SOMEBODY A PLACE BY HAND, in the approved words
 * exactly (`./words.ts`), drawn by `src/emails/PlaceByHandEmail.tsx`.
 *
 * TRANSACTIONAL, both: each is about one person's own place, and consults no
 * notification preference (`tests/notification-classification.test.mjs`).
 * Neither goes from an intake until somebody has sent themselves its test for
 * that intake, as it is worded now (`./emailTest.ts`, `./emailTestRecord.ts`,
 * the mechanism every email of an intake is tested by): "Add and email" and
 * "Send them a link" are refused until then (`W.testFirstFor`). The test
 * (`sendByHandTest`) goes to the caller's own address alone, its subject
 * marked as a test.
 *
 *  - "You have a place on [course], [term]" (`sendAddedEmail`), to the person
 *    given a place with "Add and email", after the place is written, once:
 *    behind a claimed marker on their record (`addedEmail`), as every email
 *    sent after a commit is (`../decide/emailMarker.ts`). Once it went, a seat
 *    whose group it named is stamped told (`stampToldByHand`); an email that
 *    did not go leaves the seat untold, for the next publish of the groups.
 *    A mail call that threw and is KNOWN to have handed nothing over (the
 *    mail service refused it, was never reached, or stopped before the
 *    message: `handoverAfter`) did not go either, and is answered so. Any
 *    other throw of the mail call may still have handed it over: nobody can
 *    say whether it went, its marker says so (`threwAt`), nothing sends it
 *    again, and a seat whose group it named is stamped told all the same, so
 *    the next publish does not tell them a second time. Their own page says
 *    their group from then on, and the staff are told nobody can say it went
 *    and to tell them themselves. Its one button only opens their own page.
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

/** What became of the place's email: it went; it did not (nothing was handed over); or its mail call threw in a way that may have handed it over, so nobody can say. */
export type AddedEmailFate = "went" | "not-sent" | "may-have-gone";

/**
 * What became of the place's email: one message, to the one address, after the place was written, claimed first. A
 * place given back or ended before the claim is not emailed. Never throws.
 */
export async function sendAddedEmail(
  db: Firestore,
  added: AddedPlace,
  by: { uid: string },
  at: { termId: string; intakeId: string },
): Promise<AddedEmailFate> {
  const link = intakeApplicationUrl(at.termId, at.intakeId);
  if (!added.to || !link) return "not-sent";
  const ref = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(at.termId, at.intakeId, added.uid));
  let mailing = false;
  let went = false;
  try {
    const claimed = await claimEmail(db, ref, ADDED_EMAIL_MARKER, new Date(), async (_tx, data) => {
      const record = normaliseIntakeApplication(ref.id, data);
      return record !== null && record.via === "hand" && holdsAPlace(record);
    });
    if (!claimed) return "not-sent";
    // The email is built whole before the mail call begins, so a throw while it is built hands nothing over and is
    // answered as an email that did not go.
    const subject = W.addedSubject(added.courseName, added.term);
    const react = PlaceByHandEmail({
      email: {
        subject,
        paragraphs: [W.addedParagraph(added.firstName, added.facts)],
        button: { label: W.SEE_YOUR_PLACE, href: link },
        after: [],
      },
    });
    mailing = true;
    const result = await sendEmail({
      to: added.to,
      subject,
      react,
      kind: "course-added-by-hand",
      actorUid: by.uid,
      referenceId: `${at.termId}__${at.intakeId}`,
    });
    if (result.delivered.length === 0) {
      await releaseEmail(ref, ADDED_EMAIL_MARKER);
      return "not-sent";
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
    return "went";
  } catch (err) {
    // A uid, never an address.
    console.error("[add by hand] the email did not go", at.termId, at.intakeId, added.uid, mailFailureCodes(err));
    if (went) return "went";
    // Nothing reached the mail call, or the mail call handed nothing over: the mail service refused it, was never
    // reached, or the conversation stopped before the message (`handoverAfter`, the tree's one reading of a failed
    // send). The claim is let go and a seat its email named stays untold, so the next publish of the groups tells them.
    if (!mailing || handoverAfter(err) === "not-handed-over") {
      await releaseEmail(ref, ADDED_EMAIL_MARKER);
      return "not-sent";
    }
    // Any other throw of the mail call may still have handed the email over: its marker says so, and nothing sends it
    // again. A seat whose group it named is stamped told, with no word of how it went, so the next publish of the
    // groups does not tell them a second time; their own page says their group from then on.
    await releaseEmailMayHaveGone(ref, ADDED_EMAIL_MARKER);
    if (added.tells) {
      await stampToldByHand(db, added.tells, added.uid, null).catch((stampErr) =>
        console.error("[add by hand] the seat its email may have told could not be stamped", added.tells?.runId, added.uid, stampErr),
      );
    }
    return "may-have-gone";
  }
}

/** The first name the caller goes by, as staff are named to the people they email: from their account, else their session. */
export async function giverFirstName(db: Firestore, actor: Pick<SessionUser, "uid" | "displayName">): Promise<string> {
  const giver = await db.collection("users").doc(actor.uid).get();
  return (giver.exists ? firstWord(goByNameOf(giver.data()) ?? "") : "") || firstWord(actor.displayName ?? "");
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
  // Its test to yourself, for this intake, as it is worded now, comes first.
  if (!(await byHandTested(db, at.termId, at.intakeId, "join-link"))) return { ok: false, status: 409, error: W.testFirstFor("join-link") };
  // The day's one send to this address for this course, read from the email log: two equalities, then the day.
  const reference = `${at.termId}__${at.intakeId}`;
  const today = londonDateKey(now);
  const sent = await db.collection("emailSends").where("kind", "==", "course-join-link").where("to", "==", to).get();
  for (const doc of sent.docs) {
    const row = (doc.data() ?? {}) as Record<string, unknown>;
    const sentAt = row.sentAt instanceof Date ? row.sentAt : typeof (row.sentAt as { toDate?: () => Date } | undefined)?.toDate === "function" ? (row.sentAt as { toDate: () => Date }).toDate() : null;
    if (row.referenceId === reference && sentAt && londonDateKey(sentAt) === today) return { ok: false, status: 409, error: W.ALREADY_LINKED_TODAY };
  }
  const who = await giverFirstName(db, actor);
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
    console.error("[add by hand] the link to join did not go", at.termId, at.intakeId, mailFailureCodes(err));
    return { ok: false, status: 502, error: W.LINK_NOT_SENT };
  }
}

/**
 * THE TEST OF ONE OF THE TWO EMAILS, to the caller's own address alone, its subject marked as a test: drawn by the same
 * functions as the email itself, with the intake's course and term and sample values where a person's own would go
 * ("You have a place" as its two forms, "Join NAISI" as its one). Whether every message was delivered; the route
 * records the test only then. The caller has asked who may (`prepareByHandTest`).
 */
export async function sendByHandTest(input: {
  which: ByHandEmail;
  to: string;
  byUid: string;
  termId: string;
  intakeId: string;
  courseName: string;
  term: string;
  who: string;
}): Promise<boolean> {
  const emails = byHandTestEmails(input.which, {
    courseName: input.courseName,
    term: input.term,
    who: input.who,
    placeLink: intakeApplicationUrl(input.termId, input.intakeId) || "https://example.org/applications/sample-term/sample-course",
    registerLink: registerUrl() || "https://example.org/register",
  });
  for (const email of emails) {
    const subject = `${TEST_SUBJECT_MARK}${email.subject}`;
    const result = await sendEmail({
      to: input.to,
      subject,
      react: PlaceByHandEmail({ email: { ...email, subject } }),
      kind: "application-test",
      actorUid: input.byUid,
      referenceId: `${input.termId}__${input.intakeId}`,
    });
    if (result.delivered.length === 0) return false;
  }
  return true;
}
