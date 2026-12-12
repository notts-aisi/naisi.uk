import { KEPT_ON_SCREEN } from "./words";

/**
 * EVERYTHING THAT MUST BE SAVED BEFORE SEND GOES, with no React in it so it can be run in a test.
 *
 * The answers first (the queue's flush), then the access-requirements box. It answers null when both are held by the
 * server and the send may go, and otherwise the sentence to say, when nothing is to be sent: a refusal for good (the
 * intake closed, the session ended, an answer the server will not take as it stands) in the server's own sentence and
 * that what was written is kept; any other failure as a try-again; the box as its own sentence.
 */
export async function whatStopsASend(parts: {
  flush: () => Promise<boolean>;
  failure: () => { message: string; final: boolean } | null;
  settleAccess: () => Promise<boolean>;
  accessNotSaved: string;
}): Promise<string | null> {
  if (!(await parts.flush())) {
    const refused = parts.failure();
    return refused?.final
      ? `${refused.message} ${KEPT_ON_SCREEN}`
      : "We could not save your latest changes, so nothing was sent. Try again in a moment.";
  }
  if (!(await parts.settleAccess())) return parts.accessNotSaved;
  return null;
}
