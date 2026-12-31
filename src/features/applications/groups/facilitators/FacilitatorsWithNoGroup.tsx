"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { InvitedFacilitator, RunFacilitatorsPayload, WaitingFacilitator } from "@/app/api/courses/runs/[runId]/facilitators/route";
import Chip from "@/components/ui/Chip";
import { HydratedButton, HydratedUiButton } from "@/components/ui/Hydrated";
import InitialsChip from "@/components/ui/InitialsChip";
import { Field, SearchInput } from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import * as I from "@/lib/courses/facilitating/invitationWords";
import * as W from "@/lib/courses/facilitating/words";
import InvitedFacilitators from "./InvitedFacilitators";
import styles from "./facilitators.module.css";

/**
 * ADD A FACILITATOR, AND THE FACILITATORS WITH NO GROUP YET, on the Groups
 * tab's Facilitators view of an intake, for its lead and admins.
 *
 * Read from `GET /api/courses/runs/[runId]/facilitators`, whose `waiting` is
 * answered only on a run an intake names and only to an admin or the intake's
 * lead: with no `waiting`, nothing here is drawn. Each press goes through the
 * intake's own routes (`…/facilitators/add`, `…/find`, `…/add/test`,
 * `…/availability`), which decide again who may and what is true. Every
 * button that emails says whom it emails; "Ask for their availability" shows
 * the email before it goes. Invite to facilitate, and the people invited,
 * are drawn here too (`./InvitedFacilitators.tsx`), from the same answer's
 * `invited`, so "Invite them instead" in Add a facilitator opens that dialog.
 */

type Props = { runId: string; roundId: string; programmeId: string; courseName: string; termLabel: string; onChanged?: () => void };

type Found = { uid: string; name: string; initials: string; first: string; line: string; state: "free" | "already" | "facilitates" };

const COULD_NOT_READ = "The facilitators could not be read. Reload the page to try again.";
const COULD_NOT_REACH = "We couldn’t reach the site, so nothing was sent. Check your connection and try again.";

const firstOf = (name: string) => name.trim().split(/\s+/)[0] ?? "";

async function post(url: string, body: unknown): Promise<{ ok: boolean; answer: Record<string, unknown> | null }> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: response.ok, answer: (await response.json().catch(() => null)) as Record<string, unknown> | null };
}

export default function FacilitatorsWithNoGroup({ runId, roundId, programmeId, courseName, termLabel, onChanged }: Props) {
  const ids = useId();
  const [waiting, setWaiting] = useState<WaitingFacilitator[] | null>(null);
  const [invited, setInvited] = useState<InvitedFacilitator[]>([]);
  const [inviting, setInviting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<WaitingFacilitator | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const base = `/api/admissions/forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}/facilitators`;

  // State is set only when a read lands, never in the effect's own body.
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/courses/runs/${encodeURIComponent(runId)}/facilitators`)
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as (RunFacilitatorsPayload & { error?: string }) | null;
        if (!response.ok || !body) throw new Error(body?.error ?? COULD_NOT_READ);
        return body;
      })
      .then((body) => {
        if (cancelled) return;
        setWaiting(body.waiting ?? null);
        setInvited(body.invited ?? []);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : COULD_NOT_READ);
      });
    return () => {
      cancelled = true;
    };
  }, [runId, nonce]);

  const changed = useCallback(
    (line: string) => {
      setSaid(line);
      setNonce((n) => n + 1);
      onChanged?.();
    },
    [onChanged],
  );

  if (loadError) {
    return (
      <p className={styles.problem} role="alert">
        {loadError}
      </p>
    );
  }
  if (waiting === null) return null;

  return (
    <section className={styles.section} aria-labelledby={`${ids}-title`}>
      <div className={styles.head}>
        <h3 id={`${ids}-title`} className={styles.title}>
          {W.WITH_NO_GROUP_YET}
        </h3>
        <span className={styles.actions}>
          <HydratedUiButton type="button" variant="secondary" onClick={() => setInviting(true)}>
            {I.INVITE_TO_FACILITATE}
          </HydratedUiButton>
          <HydratedUiButton type="button" onClick={() => setAdding(true)}>
            {W.ADD_A_FACILITATOR}
          </HydratedUiButton>
        </span>
      </div>
      {said ? (
        <p className={styles.quiet} role="status">
          {said}
        </p>
      ) : null}
      {waiting.length === 0 ? (
        <p className={styles.quiet}>Nobody yet.</p>
      ) : (
        <div className={styles.scroll}>
          <ul className={styles.list}>
            {waiting.map((person) => (
              <li key={person.uid} className={styles.row}>
                <span className={styles.who}>
                  <InitialsChip name={person.name} uid={person.uid} size="sm" />
                  <span className={styles.text}>
                    <span className={styles.name}>{person.name}</span>
                    {person.how === "by-hand" ? <span className={styles.quiet}>{W.addedByHandOn(person.addedOn)}</span> : null}
                    {person.how === "invitation" && person.addedOn ? <span className={styles.quiet}>{I.saidYesOn(person.addedOn)}</span> : null}
                  </span>
                </span>
                <span className={styles.text}>
                  {person.availabilityNeeded ? (
                    <>
                      <Chip tone="warning" size="sm" dot>
                        {W.AVAILABILITY_NEEDED}
                      </Chip>
                      {person.askedOn ? <span className={styles.quiet}>{W.emailedNoAnswer(person.askedOn)}</span> : null}
                    </>
                  ) : person.givenOn ? (
                    <span className={styles.quiet}>{W.availabilityGivenOn(person.givenOn)}</span>
                  ) : null}
                </span>
                <span className={styles.text}>
                  <span>{W.NO_GROUP_YET}</span>
                  {person.availabilityNeeded ? <span className={styles.quiet}>{W.NEEDS_AVAILABILITY_FIRST}</span> : null}
                </span>
                {person.availabilityNeeded ? (
                  <HydratedUiButton type="button" variant="secondary" onClick={() => setAsking(person)}>
                    {W.ASK_FOR_THEIR_AVAILABILITY}
                  </HydratedUiButton>
                ) : (
                  <span />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <InvitedFacilitators
        base={base}
        idPrefix={ids}
        courseName={courseName}
        termLabel={termLabel}
        invited={invited}
        inviting={inviting}
        onInvitingChange={setInviting}
        onChanged={changed}
      />
      <p className={styles.quiet}>{W.REMINDERS_OPEN_FIRST}</p>

      <Modal open={adding} onClose={() => setAdding(false)} ariaLabel={W.ADD_A_FACILITATOR} width="md" sheet>
        {(dismiss) => (
          <AddForm
            idPrefix={ids}
            base={base}
            courseName={courseName}
            termLabel={termLabel}
            onDone={(line) => {
              dismiss();
              changed(line);
            }}
            onCancel={dismiss}
            onInviteInstead={() => {
              dismiss();
              setInviting(true);
            }}
          />
        )}
      </Modal>
      <Modal open={asking !== null} onClose={() => setAsking(null)} ariaLabel={W.ASK_FOR_THEIR_AVAILABILITY} width="md" sheet>
        {(dismiss) =>
          asking ? (
            <AskForm
              base={base}
              person={asking}
              courseName={courseName}
              onDone={(line) => {
                dismiss();
                changed(line);
              }}
              onCancel={dismiss}
            />
          ) : null
        }
      </Modal>
    </section>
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
      const { ok, answer } = await post(`${base}/add/test`, {});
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
        {W.SEND_ME_THE_TEST}
      </HydratedUiButton>
      {problem ? (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

function AddForm({
  idPrefix,
  base,
  courseName,
  termLabel,
  onDone,
  onCancel,
  onInviteInstead,
}: {
  idPrefix: string;
  base: string;
  courseName: string;
  termLabel: string;
  onDone: (line: string) => void;
  onCancel: () => void;
  onInviteInstead: () => void;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [chosen, setChosen] = useState<Found | null>(null);
  const [emailing, setEmailing] = useState(true);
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
        setProblem(response.ok ? null : (body?.error ?? W.COULD_NOT_ADD));
      } catch {
        if (mine === asked.current) setProblem(COULD_NOT_REACH);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, base]);

  const first = chosen ? chosen.first || firstOf(chosen.name) : "";

  async function add() {
    if (!chosen || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const { ok, answer } = await post(`${base}/add`, { uid: chosen.uid, email: emailing });
      if (ok) return onDone(String(answer?.said ?? ""));
      const error = String(answer?.error ?? W.COULD_NOT_ADD);
      setNeedsTest(error === W.TEST_FIRST);
      setProblem(error);
    } catch {
      setProblem(COULD_NOT_REACH);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.form}>
      <h2 className={styles.dialogTitle}>{W.ADD_A_FACILITATOR}</h2>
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

      {chosen ? (
        <div className={styles.explain}>
          <p className={styles.explainLead}>{W.atOnce(first)}</p>
          <p className={styles.quiet}>{W.groupOnceKnown(first)}</p>
        </div>
      ) : null}

      <label className={styles.tick}>
        <input type="checkbox" checked={emailing} onChange={(event) => setEmailing(event.currentTarget.checked)} />
        <span className={styles.text}>
          <span>{W.EMAIL_THEM_A_LINK}</span>
          <span className={styles.quiet}>{W.UNTICK_IT}</span>
        </span>
      </label>

      {problem ? <Notice tone="warning">{problem}</Notice> : null}
      {needsTest ? (
        <TestFirst
          base={base}
          onTested={(line) => {
            setNeedsTest(false);
            setProblem(null);
            setTestLine(line);
          }}
        />
      ) : null}
      {testLine ? (
        <p className={styles.quiet} role="status">
          {testLine}
        </p>
      ) : null}

      <div className={styles.footer}>
        {/* The way to invite somebody instead, on its own side. */}
        <span className={styles.footerStart}>
          <HydratedButton type="button" className={styles.link} onClick={onInviteInstead} disabled={busy}>
            {I.INVITE_THEM_INSTEAD}
          </HydratedButton>
        </span>
        <HydratedUiButton type="button" variant="secondary" onClick={onCancel} disabled={busy}>
          {W.NOT_NOW}
        </HydratedUiButton>
        <HydratedUiButton type="button" onClick={() => void add()} disabled={busy || !chosen}>
          {W.addButton(first || "them", emailing)}
        </HydratedUiButton>
      </div>
    </div>
  );
}

function AskForm({
  base,
  person,
  courseName,
  onDone,
  onCancel,
}: {
  base: string;
  person: WaitingFacilitator;
  courseName: string;
  onDone: (line: string) => void;
  onCancel: () => void;
}) {
  // The first name the email itself greets (the route works it out with the email's own function), so the preview
  // and the button say what goes; "" greets "Hi there,", and the button then names them in full.
  const email = W.facilitatorAddedEmail({ firstName: person.first, courseName, link: "#" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [needsTest, setNeedsTest] = useState(false);
  const [testLine, setTestLine] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setProblem(null);
    try {
      const { ok, answer } = await post(`${base}/availability`, { uid: person.uid });
      if (ok) return onDone(String(answer?.said ?? ""));
      const error = String(answer?.error ?? W.COULD_NOT_ASK);
      setNeedsTest(error === W.TEST_FIRST);
      setProblem(error);
    } catch {
      setProblem(COULD_NOT_REACH);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.form}>
      <h2 className={styles.dialogTitle}>{W.ASK_FOR_THEIR_AVAILABILITY}</h2>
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
          onTested={(line) => {
            setNeedsTest(false);
            setProblem(null);
            setTestLine(line);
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
          {W.emailName(person.first || person.name)}
        </HydratedUiButton>
      </div>
    </div>
  );
}
