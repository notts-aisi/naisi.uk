"use client";

import { useCallback, useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";
import Select from "@/components/ui/Select";
import type { PanelView, SentEmailView } from "@/lib/applications/intakes/decide/read";
import {
  DECIDE_LIMITS,
  INTERVIEW_DIALOG,
  NOT_DELIVERED_PREFIX,
  NO_GROUP_YET,
  CHOOSE_A_GROUP,
  OFFER_DIALOG,
  OFFER_GROUP_LABEL,
  OFFER_PLACE,
  OUTCOME_LABEL,
  SENT_OFFER,
  overPlacesQuestion,
  sendAnywayLabel,
  type DecideOutcome,
  type OverPlaces,
} from "@/lib/applications/intakes/decide/model";
import { reversalTemplate } from "@/lib/applications/intakes/decide/words";
import Notice from "@/components/ui/Notice";
import { AN_ADMIN_DECIDES, askAbout } from "@/lib/applications/intakes/decide/adminFirstWords";
import { HISTORY } from "@/lib/applications/intakes/decide/chaseWords";
import AssessmentBlock from "./AssessmentBlock";
import InterviewDialog from "./InterviewDialog";
import type { AdminFirst } from "./useAdminFirst";
import OutcomeEmailBox from "./OutcomeEmailBox";
import { toldOf } from "./ReadyToSendScreen";
import { DecideError, loadPanel, loadSentOffer, offerNow, reverseDecision, saveDecision } from "./decideClient";
import styles from "./decide.module.css";
import review from "./intakeReview.module.css";
import { HydratedButton } from "@/components/ui/Hydrated";

/**
 * The Decide panel on one application, for a decider (an admin, or this
 * course's lead). Four outcomes, "Put on hold" and "Decline", each of which
 * only STORES a decision: "Nothing sends from here. It waits in Ready to send
 * until you send it." On hold and Decline never email anybody. "Invite to
 * interview" is the exception, and says so: it opens its own dialog, which
 * sends the invitation at once.
 *
 * What it draws is read from the server for the caller (`readDecisionPanel`),
 * so nothing here decides who may. After an interview has gone it shows
 * "Invited" with its day, time and place, a Met tick and notes, and offers
 * what happens next once they have met. On the waiting list it says since
 * when, and offers what happens next, an interview included. After an offer
 * was withdrawn before it was answered it says so, with who and why, and
 * offers what happens next the same way. A place that was sent says what has
 * happened since (each reminder, each more time, with who and when). After a
 * final outcome has gone it shows what was sent, and to an admin alone, a reversal:
 * a reason, and a message to the person, pre-filled for the admin to edit,
 * that goes only when the admin presses send.
 *
 * OFFERING A PLACE has two ways, under "Offer a place" once Accept is chosen:
 * "Offer and send now", which asks once more in its own dialog (who they
 * appear as, the day to reply by, that applications stay open, the places
 * left, the email itself and its test) and then decides and sends it in one
 * press; and "Add to Ready to send", which only stores it. The first is not
 * offered for a second place, which goes from Ready to send with an admin's
 * message. A send past the places asks "Send anyway?" as Ready to send does.
 * A place that was sent shows the day it asked to be answered by and "Read
 * the email", the email as it went.
 *
 * AN ADMIN DECIDES SOME APPLICATIONS ALONE. For the lead, the panel waits for
 * the marker's answer (`adminFirst`, asked by the page through a POST that
 * records each showing) before it draws anything that decides; with the
 * marker it draws "An admin decides this one." and the admins to ask IN PLACE
 * OF every control that decides (an outcome, On hold, Decline, Clear, Met and
 * its notes, Invite to interview, Offer and send now, Add to Ready to send),
 * and what was already sent stays readable. When the answer could not be had
 * it draws the read's failure and Try again, and nothing that decides. The
 * server refuses each of those presses anyway (`decide/adminFirst.ts`), and
 * a refusal carries the marker: a press refused because the flag was set
 * after the page was drawn turns the panel to the marker at once
 * (`onAdminFirst`), never an error drawn above controls that still decide.
 */

const FIRST_FOUR: DecideOutcome[] = ["accept", "waiting-list", "suggest", "not-this-time"];
const AFTER_INTERVIEW: DecideOutcome[] = ["accept", "waiting-list", "suggest", "not-this-time"];
const AFTER_WAITING_LIST: DecideOutcome[] = ["accept", "suggest", "not-this-time"];
/** After an offer was withdrawn before it was answered: anything they can be told, the waiting list among it. */
const AFTER_WITHDRAWAL: DecideOutcome[] = ["accept", "waiting-list", "suggest", "not-this-time"];

/** What happened to the latest offer since it was sent, each with who and when, as the server said it. */
function History({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <div className={styles.stack} aria-label={HISTORY.title}>
      <strong>{HISTORY.title}</strong>
      <ul className={styles.history}>
        {lines.map((line, at) => (
          <li key={at}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

export default function DecidePanel({
  api,
  uid,
  adminFirst,
  retryAdminFirst,
  onAdminFirst,
}: {
  api: string;
  uid: string;
  /** Whether an admin decides this one, for a lead; "clear" for an admin. Until it has come, nothing that decides is drawn. */
  adminFirst?: AdminFirst;
  retryAdminFirst?: () => void;
  /** Told the admins to ask when a press is refused because an admin decides it: the page turns to the marker. */
  onAdminFirst?: (admins: string[]) => void;
}) {
  const [panel, setPanel] = useState<PanelView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<DecideOutcome | "hold" | null>(null);
  const [inviting, setInviting] = useState(false);
  const [suggest, setSuggest] = useState("");
  const [line, setLine] = useState("");
  const [reason, setReason] = useState("");
  const [lookAgain, setLookAgain] = useState("");
  const [notes, setNotes] = useState("");
  const [reverseReason, setReverseReason] = useState("");
  const [reverseMessage, setReverseMessage] = useState("");
  // "Offer and send now": its confirm, the question when it would go past the places, and "Read the email".
  const [confirming, setConfirming] = useState(false);
  const [asking, setAsking] = useState<OverPlaces | null>(null);
  const [reading, setReading] = useState<SentEmailView | null>(null);
  // The group a place names: "" is "No group yet" (or, once groups have gone out, nothing chosen).
  const [offerGroup, setOfferGroup] = useState("");

  const show = useCallback((loaded: PanelView) => {
    setPanel(loaded);
    setNotes(loaded.interview.notes);
    // An edit starts from what was chosen: a waiting decision's words go back in their boxes.
    // An interview decided and left waiting before it had its own dialog is not chosen again here: nothing is picked.
    if (loaded.waiting && loaded.outcome !== "interview") {
      setPicked(loaded.outcome);
      if (loaded.outcome === "waiting-list") setLine(loaded.message);
      if (loaded.outcome === "suggest") {
        setLine(loaded.message);
        setSuggest(loaded.suggestedIntakeId ?? "");
      }
    }
    setReverseMessage(reversalTemplate({ firstName: loaded.firstName, course: loaded.course, term: loaded.term }));
    setOfferGroup(loaded.offer?.groupId ?? "");
    setError(null);
  }, []);
  const refresh = useCallback(
    () =>
      loadPanel(api, uid).then(
        ({ panel: loaded }) => show(loaded),
        (err) => setError(err instanceof DecideError ? err.message : "That could not be loaded."),
      ),
    [api, uid, show],
  );
  useEffect(() => {
    let alive = true;
    loadPanel(api, uid).then(
      ({ panel: loaded }) => {
        if (alive) show(loaded);
      },
      (err) => {
        if (alive) setError(err instanceof DecideError ? err.message : "That could not be loaded.");
      },
    );
    return () => {
      alive = false;
    };
  }, [api, uid, show]);

  /**
   * A refusal that carries the marker (an admin decides this one, set since the page was drawn): the panel turns to
   * the marker in place of its controls, with nothing picked and no error. True when it did.
   */
  function turnedToMarker(err: unknown): boolean {
    if (!(err instanceof DecideError) || !err.adminFirst || !onAdminFirst) return false;
    setPicked(null);
    setConfirming(false);
    onAdminFirst(err.adminFirst.admins);
    return true;
  }

  async function act(run: () => Promise<string | void>, done: string) {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      const told = await run();
      setSaid(told || done);
      await refresh();
    } catch (err) {
      if (!turnedToMarker(err)) setError(err instanceof DecideError ? err.message : "That did not work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  /** Decide and send the place in one press; `yes` after the sender was asked about going past the places. */
  async function sendNow(yes: boolean) {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      const done = await offerNow(api, uid, yes, offerGroup || null);
      setSaid(toldOf(done, "Sent", panel?.name ?? ""));
      setPicked(null);
      await refresh();
    } catch (err) {
      if (err instanceof DecideError && err.overPlaces) setAsking(err.overPlaces);
      else if (!turnedToMarker(err)) setError(err instanceof DecideError ? err.message : "That did not work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  async function readEmail() {
    setError(null);
    try {
      setReading(await loadSentOffer(api, uid));
    } catch (err) {
      setError(err instanceof DecideError ? err.message : "That could not be shown.");
    }
  }

  if (!panel) return <section className={styles.panel}><p className={review.note}>{error ?? "Loading."}</p></section>;
  // Nothing that decides is drawn until the marker's answer has come; when it could not be had, the read's failure and Try again.
  if (adminFirst?.state !== "clear" && adminFirst?.state !== "marked") {
    return (
      <section className={styles.panel}>
        {adminFirst?.state === "failed" ? (
          <>
            <p className={review.error} role="alert">
              {adminFirst.error}
            </p>
            {retryAdminFirst ? (
              <HydratedButton type="button" className={styles.outcome} onClick={retryAdminFirst}>
                Try again
              </HydratedButton>
            ) : null}
          </>
        ) : (
          <p className={review.note}>Loading.</p>
        )}
      </section>
    );
  }
  // An admin decides this one: what was sent stays readable, and the marker is drawn in place of every control that decides.
  const decides = adminFirst.state === "clear";

  const wasDecline = panel.outcome === "decline";
  // What became of the last send's email, said as the other sends on these screens say it.
  const emailLine = panel.lastEmailWent === false ? `${NOT_DELIVERED_PREFIX}: send it again from Ready to send.` : panel.lastEmailWent ? "They were emailed." : "";
  const choices =
    panel.state === "interview-sent"
      ? AFTER_INTERVIEW
      : panel.state === "waiting-list"
        ? AFTER_WAITING_LIST
        : panel.state === "withdrawn"
          ? AFTER_WITHDRAWAL
          : FIRST_FOUR;
  const met = panel.interview.metOn !== null;
  const canChoose = panel.state === "open" || panel.state === "waiting-list" || panel.state === "withdrawn" || (panel.state === "interview-sent" && met);
  const meetingLine = panel.meeting ? (
    <p className={review.note}>
      {panel.meeting.when}, {panel.meeting.mode === "in-person" ? `in person: ${panel.meeting.place}` : `remote: ${panel.meeting.link}`}
    </p>
  ) : null;

  // A place that names a group is refused only for what such a place asks (the day to reply by, week 1); with none
  // named it is refused as before, and once groups have gone out that refusal says a group must be chosen.
  const chosenGroup = panel.offer?.groups.find((group) => group.id === offerGroup) ?? null;
  const offerBlocked = panel.offer ? (chosenGroup ? panel.offer.blockedWithGroup : panel.offer.blocked) : null;

  function confirm() {
    if (picked === "hold") {
      return act(() => saveDecision(api, uid, { kind: "hold", reason, lookAgainOn: lookAgain.trim() || null }).then(() => undefined), "Put on hold. Nothing is emailed.");
    }
    if (picked === null) return Promise.resolve();
    return act(
      () =>
        saveDecision(api, uid, {
          kind: "decide",
          outcome: picked,
          message: picked === "suggest" || picked === "waiting-list" ? line : "",
          suggestedIntakeId: picked === "suggest" ? suggest : null,
          ...(picked === "accept" ? { groupId: offerGroup || null } : {}),
        }).then(() => undefined),
      "Added to Ready to send. Nothing has been sent.",
    );
  }

  return (
    <>
    {panel.assessment ? <AssessmentBlock api={api} uid={uid} initial={panel.assessment} /> : null}
    <section className={styles.panel} aria-label="Decide">
      <h2 className={styles.title}>Decide</h2>

      {panel.secondPlace && decides ? (
        <p className={review.note}>
          They already hold a place on another course this term. Accepting them is a second place: you can decide it, and only an admin can send it, with a message to them.
        </p>
      ) : null}

      {panel.state === "sent" ? (
        <>
          <p>{panel.sentLine ? `Sent: ${panel.sentLine}.` : "A decision has been sent."}</p>
          {panel.sentOffer ? (
            <div className={styles.between}>
              <span>{panel.sentOffer.replyBy ? SENT_OFFER.replyBy(panel.sentOffer.replyBy) : SENT_OFFER.noReplyBy}</span>
              {panel.sentOffer.readable ? (
                <HydratedButton type="button" className={styles.textButton} disabled={busy} onClick={() => void readEmail()}>
                  {SENT_OFFER.readTheEmail}
                </HydratedButton>
              ) : null}
            </div>
          ) : null}
          <History lines={panel.history} />
          {panel.role === "admin" ? (
            <div className={styles.stack}>
              <strong>Reverse this decision</strong>
              <label className={review.field}>
                Why
                <input className={review.input} value={reverseReason} maxLength={DECIDE_LIMITS.reversalReason} onChange={(event) => setReverseReason(event.target.value)} />
              </label>
              {wasDecline ? (
                <span className={review.note}>They were never told anything, so reversing a decline takes a reason only and sends no message.</span>
              ) : (
                <>
                  <label className={review.field}>
                    Your message to them
                    <textarea className={review.textarea} rows={6} value={reverseMessage} maxLength={DECIDE_LIMITS.message} onChange={(event) => setReverseMessage(event.target.value)} />
                  </label>
                  <span className={review.note}>They will read this. Nothing is emailed until you press the button. The person’s page goes back to saying their application is being read, and a place they held is given back.</span>
                </>
              )}
              <HydratedButton
                type="button"
                className={styles.confirm}
                disabled={busy || !reverseReason.trim() || (!wasDecline && !reverseMessage.trim())}
                onClick={() =>
                  void act(async () => {
                    const done = await reverseDecision(api, uid, reverseReason, wasDecline ? "" : reverseMessage);
                    const invited =
                      done.invitation?.state === "accepted"
                        ? ` ${done.invitation.person} has already accepted the invitation to ${done.invitation.course}. That place is not changed by this.`
                        : done.invitation?.state === "withdrawn"
                          ? ` The invitation to ${done.invitation.course} that this decision made was withdrawn, because ${done.invitation.person} had not answered it.`
                          : "";
                    const gave = (done.placeGivenBack === false ? " No place on the run was given back: there was none left to give." : "") + invited;
                    if (wasDecline) return `Reversed. Nobody was emailed.${gave}`;
                    return done.emailed ? `Reversed, and your message was emailed.${gave}` : `Reversed. ${NOT_DELIVERED_PREFIX}${done.why ? `: ${done.why}` : ""}.${gave}`;
                  }, "Reversed.")
                }
              >
                {wasDecline ? "Reverse this decision" : "Reverse and send my message"}
              </HydratedButton>
            </div>
          ) : (
            <p className={review.note}>Only an admin can reverse a sent decision.</p>
          )}
        </>
      ) : (
        <>
          {panel.state === "waiting-list" ? (
            <p>
              On the waiting list since {panel.waitingListOn ?? "they were told"}. {emailLine}
              {decides ? " Choose what happens next, or invite them to interview." : null}
            </p>
          ) : null}
          {panel.state === "withdrawn" ? (
            <>
              <History lines={panel.history} />
              {emailLine || decides ? (
                <p>
                  {emailLine}
                  {decides ? " Choose what happens next, or invite them to interview." : null}
                </p>
              ) : null}
            </>
          ) : null}
          {panel.state === "interview-sent" && !decides ? (
            <div className={styles.stack}>
              <p>
                Invited {panel.interview.invitedOn ?? ""}. {emailLine}
              </p>
              {meetingLine}
            </div>
          ) : null}
          {panel.state === "interview-sent" && decides ? (
            <div className={styles.stack}>
              <p>
                Invited {panel.interview.invitedOn ?? ""}. {emailLine}
                {met ? null : " Mark them as met when you have talked, then choose what happens next."}
              </p>
              {meetingLine}
              <label className={review.radio}>
                <input type="checkbox" checked={met} disabled={busy} onChange={() => void act(() => saveDecision(api, uid, { kind: "met", notes }).then(() => undefined), "Saved.")} />
                Met
              </label>
              <label className={review.field}>
                Interview notes
                <textarea className={review.textarea} rows={3} value={notes} maxLength={DECIDE_LIMITS.interviewNotes} onChange={(event) => setNotes(event.target.value)} />
              </label>
              {met ? (
                <HydratedButton type="button" className={styles.outcome} disabled={busy} onClick={() => void act(() => saveDecision(api, uid, { kind: "met", notes }).then(() => undefined), "Notes saved.")}>
                  Save notes
                </HydratedButton>
              ) : null}
            </div>
          ) : null}

          {panel.waiting && panel.outcome ? (
            <p>
              Waiting in Ready to send: <strong>{OUTCOME_LABEL[panel.outcome]}</strong>.{decides ? " Choose again to change it." : null}
            </p>
          ) : null}
          {panel.hold ? (
            <p>
              On hold: {panel.hold.reason}
              {panel.hold.lookAgainOn ? ` (look again ${panel.hold.lookAgainOn})` : ""}.
            </p>
          ) : null}

          {adminFirst.state === "marked" ? (
            <Notice tone="warning" title={AN_ADMIN_DECIDES}>
              {askAbout(adminFirst.admins)}
            </Notice>
          ) : null}
          {decides ? (
          <>
          <div className={styles.outcomes}>
            {choices.map((outcome) => (
              <HydratedButton
                key={outcome}
                type="button"
                className={`${styles.outcome} ${picked === outcome ? styles.outcomeOn : ""}`}
                aria-pressed={picked === outcome}
                disabled={busy || !canChoose}
                onClick={() => setPicked(outcome)}
              >
                {OUTCOME_LABEL[outcome]}
              </HydratedButton>
            ))}
          </div>
          {panel.state === "open" ? (
            <div className={review.buttons}>
              <HydratedButton type="button" className={`${styles.outcome} ${styles.hold} ${picked === "hold" ? styles.outcomeOn : ""}`} aria-pressed={picked === "hold"} disabled={busy} onClick={() => setPicked("hold")}>
                Put on hold
              </HydratedButton>
              <HydratedButton type="button" className={`${styles.outcome} ${styles.quiet} ${picked === "decline" ? styles.outcomeOn : ""}`} aria-pressed={picked === "decline"} disabled={busy} onClick={() => setPicked("decline")}>
                {OUTCOME_LABEL.decline}
              </HydratedButton>
            </div>
          ) : null}
          {panel.state === "interview-sent" && !met ? <span className={review.note}>Mark them as met first.</span> : null}

          {picked === "waiting-list" ? (
            <label className={review.field}>
              A line from you (optional)
              <textarea className={review.textarea} rows={3} value={line} maxLength={DECIDE_LIMITS.message} onChange={(event) => setLine(event.target.value)} />
              <span className={styles.note}>They will read this, after the sentence that tells them they are on the waiting list.</span>
            </label>
          ) : null}
          {picked === "suggest" ? (
            <>
              <label className={review.field}>
                Suggest
                <Select value={suggest} onChange={(event) => setSuggest(event.target.value)}>
                  <option value="">Choose a course</option>
                  {panel.intakes.map((each) => (
                    <option key={each.id} value={each.id}>
                      {each.name}
                      {each.invitationOnly ? " (invitation)" : ""}
                    </option>
                  ))}
                </Select>
              </label>
              <label className={review.field}>
                A line from you (optional)
                <input className={review.input} value={line} maxLength={DECIDE_LIMITS.message} onChange={(event) => setLine(event.target.value)} />
                <span className={styles.note}>They will read this.</span>
              </label>
            </>
          ) : null}
          {picked === "hold" ? (
            <>
              <label className={review.field}>
                Why
                <input className={review.input} value={reason} maxLength={DECIDE_LIMITS.holdReason} onChange={(event) => setReason(event.target.value)} />
              </label>
              <label className={review.field}>
                Look again on
                <input className={`${review.input} ${styles.mono} ${styles.narrow}`} placeholder="2027-02-01" value={lookAgain} onChange={(event) => setLookAgain(event.target.value)} />
              </label>
              <span className={review.note}>Nothing is emailed. It sits under On hold until you decide.</span>
            </>
          ) : null}
          {picked === "decline" ? <span className={review.note}>No email goes to them, ever. Their page will just say the application is closed.</span> : null}

          {picked === "accept" && panel.offer && canChoose ? (
            <div className={styles.offerBlock} aria-label={OFFER_PLACE.title}>
              <strong>{OFFER_PLACE.title}</strong>
              {panel.offer.placesLeft !== null ? <span className={review.note}>{OFFER_PLACE.placesLeft(panel.offer.placesLeft, panel.offer.ready)}</span> : null}
              {panel.offer.groups.length > 0 && !panel.secondPlace ? (
                <label className={review.field}>
                  {OFFER_GROUP_LABEL}
                  <Select value={offerGroup} onChange={(event) => setOfferGroup(event.target.value)}>
                    {/* Once groups have gone out a place must name one: the choice opens with nothing chosen. */}
                    <option value="">{panel.offer.groupRequired ? CHOOSE_A_GROUP : NO_GROUP_YET}</option>
                    {panel.offer.groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {`${group.label} (${group.places})`}
                      </option>
                    ))}
                  </Select>
                </label>
              ) : null}
              {panel.secondPlace ? (
                <span className={review.note}>{OFFER_PLACE.secondPlace}</span>
              ) : (
                <HydratedButton
                  type="button"
                  className={styles.confirm}
                  disabled={busy || offerBlocked !== null || panel.offer.untested !== null}
                  onClick={() => setConfirming(true)}
                >
                  {OFFER_PLACE.sendNow}
                </HydratedButton>
              )}
              <HydratedButton type="button" className={styles.outcome} disabled={busy} onClick={() => void confirm()}>
                {OFFER_PLACE.addToReady}
              </HydratedButton>
              {panel.secondPlace ? null : <span className={review.note}>{OFFER_PLACE.how}</span>}
              {panel.secondPlace ? null : offerBlocked ? (
                <p className={review.error}>{offerBlocked}</p>
              ) : panel.offer.untested ? (
                <p className={review.note}>{panel.offer.untested}</p>
              ) : null}
            </div>
          ) : (
            <HydratedButton
              type="button"
              className={styles.confirm}
              disabled={busy || picked === null || (picked === "hold" && !reason.trim()) || (picked === "suggest" && !suggest)}
              onClick={() => void confirm()}
            >
              {picked === "hold" ? "Put on hold" : "Add to Ready to send"}
            </HydratedButton>
          )}
          {panel.waiting || panel.hold ? (
            <HydratedButton type="button" className={styles.outcome} disabled={busy} onClick={() => void act(() => saveDecision(api, uid, { kind: "clear" }).then(() => undefined), "Cleared.")}>
              Clear this decision
            </HydratedButton>
          ) : null}
          {picked === "accept" ? null : <span className={review.note}>Nothing sends from here. It waits in Ready to send until you send it.</span>}
          {panel.mayInvite ? (
            <div className={styles.stack}>
              <HydratedButton type="button" className={styles.outcome} disabled={busy} onClick={() => setInviting(true)}>
                {panel.meeting ? INTERVIEW_DIALOG.changeButton : OUTCOME_LABEL.interview}
              </HydratedButton>
              <span className={review.note}>This one sends straight away, from its own dialog, and emails {panel.firstName || "them"}.</span>
            </div>
          ) : null}
          </>
          ) : null}
        </>
      )}
      {inviting ? (
        <InterviewDialog
          open={inviting}
          onClose={() => {
            // Closing reads the panel again, so the dialog opened next shows, and sends back, what is true now.
            setInviting(false);
            void refresh();
          }}
          api={api}
          uid={uid}
          current={panel.meeting ? { mode: panel.meeting.mode, day: panel.meeting.day, time: panel.meeting.time, place: panel.meeting.place, link: panel.meeting.link, message: panel.message } : null}
          seen={panel.sends}
          name={panel.name}
          firstName={panel.firstName}
          tested={panel.interviewTested}
          sharedInbox={panel.sharedInbox}
          onSent={(told) => {
            // The dialog has closed itself, which reads the panel again.
            setSaid(told);
            setPicked(null);
          }}
          onTested={(told) => {
            setSaid(told);
            void refresh();
          }}
          onAdminFirst={
            onAdminFirst
              ? (admins) => {
                  // The dialog has closed itself; the panel turns to the marker.
                  setPicked(null);
                  onAdminFirst(admins);
                }
              : undefined
          }
        />
      ) : null}
      {panel.offer && decides ? (
        <Modal open={confirming} onClose={() => setConfirming(false)} ariaLabel={OFFER_DIALOG.title(panel.name)} width="md" sheet>
          {(dismiss) => (
            <div className={styles.dialog}>
              <h2 className={styles.title}>{OFFER_DIALOG.title(panel.name)}</h2>
              <ul className={styles.ticks}>
                {[
                  OFFER_DIALOG.onPeople,
                  chosenGroup ? chosenGroup.line : null,
                  panel.offer?.replyBy ? OFFER_DIALOG.until(panel.offer.replyBy) : null,
                  panel.offer?.placesLeft !== null && panel.offer?.placesLeft !== undefined && panel.offer.placesLeft >= 0
                    ? `${OFFER_DIALOG.stayOpen} ${OFFER_DIALOG.placesLeft(panel.offer.placesLeft, panel.offer.ready)}`
                    : OFFER_DIALOG.stayOpen,
                ]
                  .filter((line): line is string => line !== null)
                  .map((line) => (
                    <li key={line} className={styles.tick}>
                      <Tick />
                      <span>{line}</span>
                    </li>
                  ))}
              </ul>
              {/* The email they will get: with a group chosen, the email that names it. */}
              {chosenGroup ? (
                chosenGroup.email ? <OutcomeEmailBox email={chosenGroup.email} heading={OFFER_DIALOG.theEmail} clipped /> : null
              ) : panel.offer?.email ? (
                <OutcomeEmailBox email={panel.offer.email} heading={OFFER_DIALOG.theEmail} clipped />
              ) : null}
              {panel.offer?.tested?.on ? (
                <p className={review.note}>{panel.offer.tested.byYou ? OFFER_DIALOG.testedByYou(panel.offer.tested.on) : OFFER_DIALOG.testedOn(panel.offer.tested.on)}</p>
              ) : null}
              <div className={styles.askButtons}>
                <HydratedButton type="button" className={styles.outcome} onClick={dismiss}>
                  {OFFER_DIALOG.back}
                </HydratedButton>
                <HydratedButton
                  type="button"
                  className={`${styles.confirm} ${styles.wideButton}`}
                  disabled={busy}
                  onClick={() => {
                    dismiss();
                    void sendNow(false);
                  }}
                >
                  {OFFER_DIALOG.send(panel.firstName)}
                </HydratedButton>
              </div>
            </div>
          )}
        </Modal>
      ) : null}
      <Modal open={asking !== null} onClose={() => setAsking(null)} ariaLabel={asking ? overPlacesQuestion(asking) : "Send anyway?"} width="sm" sheet>
        {(dismiss) =>
          asking ? (
            <div className={styles.ask}>
              <h2 className={styles.title}>{overPlacesQuestion(asking)}</h2>
              <div className={styles.askButtons}>
                <HydratedButton type="button" className={styles.outcome} onClick={dismiss}>
                  {OFFER_DIALOG.back}
                </HydratedButton>
                <HydratedButton
                  type="button"
                  className={`${styles.confirm} ${styles.wideButton}`}
                  disabled={busy}
                  onClick={() => {
                    dismiss();
                    void sendNow(true);
                  }}
                >
                  {sendAnywayLabel({ name: panel.firstName })}
                </HydratedButton>
              </div>
            </div>
          ) : null
        }
      </Modal>
      <Modal open={reading !== null} onClose={() => setReading(null)} ariaLabel={SENT_OFFER.readTheEmail} width="md" sheet>
        {(dismiss) =>
          reading ? (
            <div className={styles.dialog}>
              <h2 className={styles.title}>{SENT_OFFER.readTheEmail}</h2>
              {reading.kept ? (
                <div className={styles.previewBox} aria-label={reading.subject}>
                  <strong>{reading.subject}</strong>
                  <span className={styles.keptText}>{reading.text}</span>
                </div>
              ) : (
                <>
                  <p className={review.note}>{reading.note}</p>
                  <OutcomeEmailBox email={reading.email} />
                </>
              )}
              <div className={styles.askButtons}>
                <HydratedButton type="button" className={styles.outcome} onClick={dismiss}>
                  {SENT_OFFER.close}
                </HydratedButton>
              </div>
            </div>
          ) : null
        }
      </Modal>
      {error ? <p className={review.error} role="alert">{error}</p> : null}
      {said ? <p className={review.said} role="status">{said}</p> : null}
    </section>
    </>
  );
}

/** The tick beside each line of the confirm: drawn, so no character carries it. */
function Tick() {
  return (
    <svg className={styles.tickMark} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
