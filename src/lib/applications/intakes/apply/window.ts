import type { IntakeView } from "../view";
import { BY_INVITATION, HAVE_CLOSED, NOT_TAKING } from "./model";

/**
 * WHETHER AN INTAKE TAKES APPLICATIONS RIGHT NOW, asked in one place.
 *
 * The apply page, the route that starts and saves an application and the
 * route that sends it all ask this, each of the intake as it is STORED at that
 * instant: a public page may be half an hour old, and nothing a browser says
 * or a stale page showed ever lets somebody in or keeps them out.
 *
 * An intake takes applications when it is `open`, or is `past-deadline` and
 * still switched open (an application sent after the apply-by instant is
 * kept, and marked). A draft, a closed intake, one whose run has finished, one
 * on an archived term (the view already reads it as closed) and one people
 * join by invitation take none. A run under way closes nothing: the view
 * leaves an intake its switch and dates keep open as `open` or
 * `past-deadline` whatever its run's status (`../view.ts`).
 *
 * Pure.
 */

export type WhyNot = "not-yet" | "closed" | "invitation" | "draft";

export type Taking =
  | { ok: true; late: boolean }
  | { ok: false; why: WhyNot; sentence: string };

export function intakeTaking(view: Pick<IntakeView, "status" | "joinMode" | "opensAt">, now: Date): Taking {
  if (view.joinMode === "invitation") return { ok: false, why: "invitation", sentence: BY_INVITATION };
  switch (view.status) {
    case "open":
      return { ok: true, late: false };
    case "past-deadline":
      return { ok: true, late: true };
    case "draft":
      // A draft with an opening day still ahead is "not yet"; one with none is only a draft.
      return view.opensAt !== null && view.opensAt.getTime() > now.getTime()
        ? { ok: false, why: "not-yet", sentence: "Applications for this course haven’t opened yet." }
        : { ok: false, why: "draft", sentence: NOT_TAKING };
    default:
      return { ok: false, why: "closed", sentence: HAVE_CLOSED };
  }
}
