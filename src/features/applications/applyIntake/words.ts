/**
 * EVERY SENTENCE THE APPLY SCREENS SAY that is not a question, in one place,
 * so they can be read together and held to the words applicants never see
 * (`tests/intake-apply-words.test.mjs`). Pure.
 */

import { WHILE_WE_READ } from "@/lib/applications/intakes/confirmationWords";

export { WHILE_WE_READ };

export const SAVED_NOTICE_TITLE = "Filled in from your saved answers.";
export const SAVED_NOTICE_BODY =
  "These are the general questions every course asks. Check they still sound right. Changing them here changes your saved answers, never an application you’ve already sent.";
export const THIS_COURSE_ONLY = "This course only";

export const savedAnswerLine = (date: string | null) => (date ? `Saved answer · last changed ${date}` : "Saved answer");

export const applyByLine = (label: string) => `APPLY BY ${label.toUpperCase()}`;
export const LATE_LINE = "STILL OPEN · REVIEW NOT GUARANTEED";
export const lateNote = (label: string | null) =>
  label
    ? `We read late applications when we can. Applying by ${label} was the safe bet.`
    : "We read late applications when we can.";

export const applyingFor = (course: string, term: string) => `${course}, ${term}`;

export const STEP_NAMES = {
  about: "About you",
  time: "Time and availability",
  rank: "Your choices",
  check: "Check and send",
} as const;

export const STEP_SUBS = {
  about: "From your account",
  sharedKept: "Saved answers · shared",
  shared: "Shared with every course",
  own: "This course",
  timeKept: "Your weekly times carry over",
  time: "When you can meet",
  rank: "Your order for this term",
  check: "",
} as const;

export const ownSub = (answered: number, total: number) => `This course · ${answered} of ${total} answered`;

export const ABOUT_LEDE = "From your account. To change any of it, change it on your profile.";
export const ABOUT_PENDING =
  "Your join request is still with the committee. You can keep applying while they check it. If you get a place and your university email is confirmed, that approves your account.";
export const TIME_LEDE =
  "Drag down a day to paint the times you’re usually free, as much or as little as you like. Your usual week carries over to your next application. You can also type your times in, under the week.";
export const TIME_SAVED_ON_ACCOUNT = "Your usual week is saved on your account, and you can change it again later.";
export const CHECK_LEDE = "Look over each section, then send. Once you send, your answers are locked.";

export const RANK_EYEBROW = "Your choices";
export const RANK_TITLE = "Which would you rather do?";
export const RANK_LEDE =
  "Most people do one course a term. If more than one says yes, we’ll use your order to choose. It won’t count against you anywhere.";
export const RANK_HELP = "Drag to reorder, or use the arrows. Changing the order here changes it on every application this term.";
export const RANK_KEPT = "Order saved.";
export const rankState = (state: "sent" | "started" | "this", sentLabel: string | null) =>
  state === "this" ? "This one" : state === "sent" ? `Sent ${sentLabel ?? ""}`.trim() : "Started";

export const SECOND_EYEBROW = "Starting a second application";
export const secondTitle = (count: number) => `We’ve filled in ${count} ${count === 1 ? "section" : "sections"} for you`;
export const secondLede = (courses: string[]) =>
  `You answered these for ${joinNames(courses)}. They’re marked done here too, and you can open any of them to change it.`;
export const SECOND_FOOT =
  "Changing a saved answer here updates it for applications you haven’t sent yet. An application you’ve already sent keeps the answer it was sent with.";
export const SECOND_FROM_ACCOUNT = "From your account";
export const SECOND_NEW = "New";
export const SECOND_REVIEW = "Review";
export const SECOND_GO = "Carry on";

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "your other application";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export const SECTIONS_BUTTON = "Sections";
export const BACK = "Back";
export const NEXT_QUESTION = "Next question";
export const SAVE_AND_CONTINUE = "Save and continue";
export const FINISH_LATER = "Finish later";
export const SEND = "Send application";
export const SENDING = "Sending…";
export const PHONE_LINE = (at: number, of: number, name: string, state: string) => `${at} of ${of} · ${name} · ${state}`;

export const stateLabel = {
  done: "Done",
  fix: "Needs attention",
  todo: "Not done yet",
  optional: "Optional",
} as const;

export const STILL_NEEDED = "Still needed before you can send:";
export const KEPT_ON_SCREEN = "What you wrote is kept on this screen.";

export const NOT_SAVED_KEEP = "What you’ve typed is still on this screen, and we’ll keep trying.";
export const NOT_SAVED_FINAL = "What you’ve typed is still on this screen.";
/**
 * An account that is waiting for approval, whose university email is absent or not confirmed, can send. What it sends
 * is read once the email is confirmed and the account has been checked. Said on Check and send before sending, and
 * on the application's page and the list while it is waiting (`keptBackSent`).
 */
export const KEPT_BACK_BEFORE_SENDING =
  "You can send this now. We’ll read it once your university email is confirmed and we’ve checked your account.";
export const CONFIRM_NOW = "Confirm it now";
export const confirmEmailed = (address: string, sent: boolean) =>
  sent ? `We’ve emailed a link to ${address}. Open it, then come back to this page.` : `A link went to ${address} a moment ago. Open it, then come back to this page.`;
export const KEPT_BACK_READ_LATER = "We’ll read it once your university email is confirmed and we’ve checked your account.";
/** For an account with no university email at all: nothing to confirm, so the sentences say only what is true of it. */
export const KEPT_BACK_BEFORE_SENDING_NO_ADDRESS = "You can send this now. We’ll read it once we’ve checked your account.";
export const KEPT_BACK_READ_LATER_NO_ADDRESS = "We’ll read it once we’ve checked your account.";
/**
 * Whether only the check of the account is left to wait for: the account has no university email to confirm, or its
 * address has been confirmed since (`confirm` is null then, because there is nothing to press). Read from the same
 * `confirm` the page already holds, so the three variants (an address to confirm, none, confirmed) never disagree.
 */
export const onlyTheCheckLeft = (confirm: { address: string | null } | null) => confirm === null || confirm.address === null;
export const keptBackReadLater = (noAddress: boolean) => (noAddress ? KEPT_BACK_READ_LATER_NO_ADDRESS : KEPT_BACK_READ_LATER);
export const keptBackSent = (label: string | null, noAddress = false) => `${label ? `Sent ${label}.` : "Sent."} ${keptBackReadLater(noAddress)}`;
export const CHANGE = "Change";

export function savedAgo(seconds: number): string {
  if (seconds < 5) return "Saved just now";
  if (seconds < 60) return `Saved ${seconds} seconds ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Saved ${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  return "Saved earlier";
}

export const SAVE_WORDS = { saving: "Saving…", failed: "Not saved" } as const;

// ---------------------------------------------------------------------------
// The cards a person meets instead of the form
// ---------------------------------------------------------------------------

export const GATE_TITLE = "Sign in to apply";
export const GATE_BODY =
  "Applications are tied to a NAISI account so your answers save as you write them. Any account can apply, and making one takes a minute.";
export const GATE_SIGN_IN = "Sign in or make an account";
export const NO_PROFILE_TITLE = "Finish setting up your account";
export const NO_PROFILE_BODY = "We need a few details about you before you apply. It takes a minute, and we’ll bring you straight back.";
export const NO_PROFILE_GO = "Finish your account";
export const REJECTED_TITLE = "This account can’t apply";
export const REJECTED_BODY =
  "Your naisi.uk account isn’t able to send applications. If you think that’s a mistake, email ai-safety@uonsu.com and we’ll take a look.";
export const NOT_HERE_TITLE = "There’s no application form here";
export const NOT_HERE_BODY = "The address may be old, or this course may not be taking applications. Have a look at what’s running.";
export const SEE_COURSES = "See what’s running";
export const UNAVAILABLE_TITLE = "This course isn’t taking applications";
export const CLOSED_TITLE = "Applications have closed";
export const NOT_YET_TITLE = "Applications aren’t open yet";
export const INVITATION_TITLE = "You join this course by invitation";
export const opensLine = (label: string | null) => (label ? `Applications open on ${label}.` : "Applications open soon.");
export const STARTED_NOT_SENT = "Applications have closed, and this one wasn’t sent. You can still read what you wrote.";
export const READ_WHAT_YOU_WROTE = "Read what you wrote";
export const SENT_ALREADY = "You’ve sent this application.";
export const SEE_YOUR_APPLICATION = "See your application";

export const sentOn = (label: string | null, keptBack = false, noAddress = false) => keptBack ? keptBackSent(label, noAddress) :  (label ? `Sent ${label}. ${WHILE_WE_READ}` : `Sent. ${WHILE_WE_READ}`);
export const YOUR_ANSWERS = "Your answers";
export const NOT_STARTED_TITLE = "You haven’t started this one";
export const NOT_STARTED_BODY = "There is nothing to show yet.";
export const START_IT = "Start your application";
export const CARRY_ON = "Carry on with your application";
export const SHOWN_AS_SENT = "These are the answers as you sent them.";
export const WEEK_SENT = "Your usual week was sent with this application.";
export const NO_ANSWER = "No answer";
export const startedLine = (done: number, total: number) => `Started · ${done} of ${total} sections`;
export const sentLine = (label: string | null) => (label ? `Sent ${label}` : "Sent");
