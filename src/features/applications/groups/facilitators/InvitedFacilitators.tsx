"use client";

import { useEffect, useRef, useState } from "react";
import type { InvitedFacilitator } from "@/app/api/courses/runs/[runId]/facilitators/route";
import Chip from "@/components/ui/Chip";
import CountedTextarea from "@/components/ui/CountedTextarea";
import { HydratedButton, HydratedUiButton } from "@/components/ui/Hydrated";
import InitialsChip from "@/components/ui/InitialsChip";
import { Field, Input, SearchInput } from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import { INVITATION_LIMITS } from "@/lib/courses/facilitating/invitation";
import * as I from "@/lib/courses/facilitating/invitationWords";
import * as W from "@/lib/courses/facilitating/words";
import { londonDateKey } from "@/lib/courses/weekPlan";
import styles from "./facilitators.module.css";

/**
 * INVITING SOMEBODY TO FACILITATE, AND THE PEOPLE INVITED, on an intake's
 * Facilitators view, for its lead and admins, drawn inside the list of
 * facilitators with no group (`./FacilitatorsWithNoGroup.tsx`), which reads
 * `invited` from the same answer as its own list: with none, nothing here is
 * drawn but the dialog.
 *
 * Every press goes through the intake's own routes (`…/facilitators/invite`,
 * `…/invite/test`, `…/invite/remind`, and `…/find` to find somebody), which
 * decide again who may and what is true. Each button that emails names the
 * one person it emails; "Remind {Name}" shows the reminder before it goes.
 * Every sentence names the person by the first name the server answers
 * (`first`, from the finder and the read route), never a word cut here from a
 * name; for an account with no name at all it is "", which the words file says
 * as "this person".
 */

type Found = { uid: string; name: string; initials: string; first: string; line: string; state: "free" | "already" | "facilitates" };

const COULD_NOT_REACH = "We couldn’t reach the site, so nothing was sent. Check your connection and try again.";

async function post(url: string, body: unknown): Promise<{ ok: boolean; answer: Record<string, unknown> | null }> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: response.ok, answer: (await response.json().catch(() => null)) as Record<string, unknown> | null };
}

/** A London day `days` from today, as the date field holds it. */
const dayFromToday = (days: number) => londonDateKey(new Date(Date.now() + days * 24 * 60 * 60 * 1000));

type Props = {
  base: string;
  idPrefix: string;
  courseName: string;
  termLabel: string;
  invited: InvitedFacilitator[];
  inviting: boolean;
  onInvitingChange: (open: boolean) => void;
  onChanged: (line: string) => void;
};

export default function InvitedFacilitators({ base, idPrefix, courseName, termLabel, invited, inviting, onInvitingChange, onChanged }: Props) {
  const [reminding, setReminding] = useState<InvitedFacilitator | null>(null);
  return (
    <>
      {invited.length > 0 ? (
        <>
          <h3 className={styles.title}>{I.INVITED_TO_FACILITATE}</h3>
          <div className={styles.scroll}>
            <ul className={styles.list}>
              {invited.map((person) => {
                const named = person.first;
                return (
                  <li key={person.inviteId} className={styles.row}>
                    <span className={styles.who}>
                      <InitialsChip name={person.name} uid={person.uid} size="sm" />
                      <span className={styles.text}>
                        <span className={styles.name}>{person.name}</span>
                        {person.invitedOn ? <span className={styles.quiet}>{I.invitedOn(person.invitedOn)}</span> : null}
                      </span>
                    </span>
                    <span className={styles.text}>
                      {person.answer === "no" ? (
                        <>
                          <Chip size="sm">{I.CANT_THIS_TERM}</Chip>
                          {person.saidOn ? <span className={styles.quiet}>{I.saidSoOn(person.saidOn)}</span> : null}
                        </>
                      ) : (
                        <>
                          <Chip tone="warning" size="sm" dot>
                            {I.INVITED}
                          </Chip>
                          {person.wasDue ? (
                            <span className={styles.due}>{I.wasDueOn(person.replyBy)}</span>
                          ) : (
                            <span className={styles.quiet}>{I.replyByOn(person.replyBy)}</span>
                          )}
                        </>
                      )}
                    </span>
                    <span className={styles.text}>{person.answer === "no" ? null : <span>{W.NO_GROUP_YET}</span>}</span>
                    {person.answer === null ? (
                      <HydratedUiButton type="button" variant="secondary" onClick={() => setReminding(person)}>
                        {I.remindName(named)}
                      </HydratedUiButton>
                    ) : (
                      <span />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      ) : null}

      <Modal open={inviting} onClose={() => onInvitingChange(false)} ariaLabel={I.INVITE_SOMEBODY} width="md" sheet>
        {(dismiss) => (
          <InviteForm
            idPrefix={`${idPrefix}-invite`}
            base={base}
            courseName={courseName}
            termLabel={termLabel}
            onDone={(line) => {
              dismiss();
              onChanged(line);
            }}
            onCancel={dismiss}
          />
        )}
      </Modal>
      <Modal open={reminding !== null} onClose={() => setReminding(null)} ariaLabel={reminding ? I.remindName(reminding.first) : I.INVITED} width="md" sheet>
        {(dismiss) =>
          reminding ? (
            <RemindForm
              base={base}
              person={reminding}
              onDone={(line) => {
                dismiss();
                onChanged(line);
              }}
              onCancel={dismiss}
            />
          ) : null
        }
      </Modal>
    </>
  );
}

/** The test to yourself, offered when a press is refused for want of one. */
function TestFirst({ base, onTested }: { base: string; onTested: (line: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function send() {
    setBusy(true);
    setProblem(null);
    try {
      const { ok, answer } = await post(`${base}/invite/test`, {});
      if (ok) onTested(String(answer?.said ?? ""));
      else setProblem(String(answer?.error ?? W.TEST_NOT_SENT));
    } catch {
      setProblem(COULD_NOT_REACH);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.testFirst}>
      <HydratedUiButton type="button" variant="secondary" onClick={() => void send()} disabled={busy}>
        {I.SEND_ME_THE_TEST}
      </HydratedUiButton>
      {problem ? (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

function InviteForm({
  idPrefix,
  base,
  courseName,
  termLabel,
  onDone,
  onCancel,
}: {
  idPrefix: string;
  base: string;
  courseName: string;
  termLabel: string;
  onDone: (line: string) => void;
  onCancel: () => void;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [chosen, setChosen] = useState<Found | null>(null);
  const [line, setLine] = useState("");
  const [replyBy, setReplyBy] = useState(() => dayFromToday(7));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [needsTest, setNeedsTest] = useState(false);
  const [testLine, setTestLine] = useState<string | null>(null);
  const asked = useRef(0);

  // Finding, a moment after the typing stops: the server's answer for what is typed now, never an older one.
  useEffect(() => {
    const typed = query.trim();
    const ready = typed.includes("@") ? /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(typed) : typed.replace(/[^\p{L}]/gu, "").length >= 2;
    if (!ready) return;
    const mine = ++asked.current;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`${base}/find?q=${encodeURIComponent(typed)}`);
        const body = (await response.json().catch(() => null)) as { found?: Found[]; error?: string } | null;
        if (mine !== asked.current) return;
        setFound(response.ok && Array.isArray(body?.found) ? body.found : []);
        setProblem(response.ok ? null : (body?.error ?? W.COULD_NOT_ASK));
      } catch {
        if (mine === asked.current) setProblem(COULD_NOT_REACH);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, base]);

  // Before anybody is chosen the dialog says "them" and "they"; somebody chosen is named by the first name the finder answers.
  const named = chosen ? chosen.first : "them";

  async function invite() {
    if (!chosen || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const { ok, answer } = await post(`${base}/invite`, { uid: chosen.uid, line, replyBy, emails: 1 });
      if (ok) return onDone(String(answer?.said ?? ""));
      const error = String(answer?.error ?? W.COULD_NOT_ASK);
      setNeedsTest(error === I.TEST_FIRST);
      setProblem(error);
    } catch {
      setProblem(COULD_NOT_REACH);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.form}>
      <h2 className={styles.dialogTitle}>{I.INVITE_SOMEBODY}</h2>
      <Field id={`${idPrefix}-who`} label={W.NAME_OR_EMAIL}>
        <SearchInput
          id={`${idPrefix}-who`}
          label={W.NAME_OR_EMAIL}
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            setChosen(null);
            setProblem(null);
          }}
          autoComplete="off"
        />
      </Field>
      {found && found.length > 0 ? (
        <ul className={styles.found} aria-label={W.NAME_OR_EMAIL}>
          {found.map((person) => {
            const picked = chosen?.uid === person.uid;
            return (
              <li key={person.uid}>
                <HydratedButton
                  type="button"
                  className={`${styles.card} ${picked ? styles.cardPicked : ""}`}
                  aria-pressed={picked}
                  disabled={person.state !== "free"}
                  onClick={() => {
                    setChosen(person);
                    setProblem(null);
                  }}
                >
                  <InitialsChip name={person.name} uid={person.uid} />
                  <span className={styles.text}>
                    <span className={styles.name}>{person.name}</span>
                    <span className={styles.quiet}>{person.line}</span>
                  </span>
                </HydratedButton>
              </li>
            );
          })}
        </ul>
      ) : found && found.length === 0 ? (
        <p className={styles.quiet}>Nobody with an account matches that.</p>
      ) : null}

      <div className={styles.field}>
        <span className={styles.label}>{W.COURSE}</span>
        <span>{W.courseAndTerm(courseName, termLabel)}</span>
      </div>

      <Field
        id={`${idPrefix}-line`}
        label={
          <>
            {I.lineTo(named)} <span className={styles.quiet}>{I.OPTIONAL}</span>
          </>
        }
      >
        <CountedTextarea id={`${idPrefix}-line`} value={line} max={INVITATION_LIMITS.line} rows={3} onChange={(event) => setLine(event.currentTarget.value)} />
      </Field>

      <Field id={`${idPrefix}-by`} label={I.ANSWER_BY}>
        <Input id={`${idPrefix}-by`} type="date" value={replyBy} min={dayFromToday(1)} onChange={(event) => setReplyBy(event.currentTarget.value)} required />
      </Field>

      <div className={styles.explain}>
        <p className={styles.explainLead}>{I.willBeAsked(chosen ? chosen.first : "they")}</p>
        <ol className={styles.questions}>
          {I.THE_THREE_QUESTIONS.map((question) => (
            <li key={question}>{question}</li>
          ))}
        </ol>
      </div>

      {problem ? <Notice tone="warning">{problem}</Notice> : null}
      {needsTest ? (
        <TestFirst
          base={base}
          onTested={(said) => {
            setNeedsTest(false);
            setProblem(null);
            setTestLine(said);
          }}
        />
      ) : null}
      {testLine ? (
        <p className={styles.quiet} role="status">
          {testLine}
        </p>
      ) : null}

      {chosen ? <p className={styles.quiet}>{I.answersComeTo(chosen.first)}</p> : null}
      <div className={styles.footer}>
        <span className={styles.footerStart} />
        <HydratedUiButton type="button" variant="secondary" onClick={onCancel} disabled={busy}>
          {W.NOT_NOW}
        </HydratedUiButton>
        <HydratedUiButton type="button" onClick={() => void invite()} disabled={busy || !chosen || !replyBy}>
          {I.inviteButton(named)}
        </HydratedUiButton>
      </div>
    </div>
  );
}

function RemindForm({ base, person, onDone, onCancel }: { base: string; person: InvitedFacilitator; onDone: (line: string) => void; onCancel: () => void }) {
  // The reminder as it goes: the email as it went, with its one line above it.
  const email = I.reminderOf({ subject: person.email.subject, paragraphs: person.email.paragraphs, button: { label: person.email.button, href: "#" }, after: [] }, person.replyBy);
  const named = person.first;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [needsTest, setNeedsTest] = useState(false);
  const [testLine, setTestLine] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setProblem(null);
    try {
      const { ok, answer } = await post(`${base}/invite/remind`, { inviteId: person.inviteId, emails: 1 });
      if (ok) return onDone(String(answer?.said ?? ""));
      const error = String(answer?.error ?? W.COULD_NOT_ASK);
      setNeedsTest(error === I.TEST_FIRST);
      setProblem(error);
    } catch {
      setProblem(COULD_NOT_REACH);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.form}>
      <h2 className={styles.dialogTitle}>{I.remindName(named)}</h2>
      <div className={styles.letter}>
        <p className={styles.letterSubject}>{email.subject}</p>
        {email.paragraphs.map((paragraph, at) => (
          <p key={at}>{paragraph}</p>
        ))}
        <p className={styles.letterButton}>{email.button.label}</p>
        <p>NAISI</p>
      </div>
      {problem ? <Notice tone="warning">{problem}</Notice> : null}
      {needsTest ? (
        <TestFirst
          base={base}
          onTested={(said) => {
            setNeedsTest(false);
            setProblem(null);
            setTestLine(said);
          }}
        />
      ) : null}
      {testLine ? (
        <p className={styles.quiet} role="status">
          {testLine}
        </p>
      ) : null}
      <div className={styles.footer}>
        <span className={styles.footerStart} />
        <HydratedUiButton type="button" variant="secondary" onClick={onCancel} disabled={busy}>
          {W.NOT_NOW}
        </HydratedUiButton>
        <HydratedUiButton type="button" onClick={() => void send()} disabled={busy}>
          {W.emailName(named)}
        </HydratedUiButton>
      </div>
    </div>
  );
}
