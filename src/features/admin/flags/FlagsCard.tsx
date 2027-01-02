"use client";

import Link from "next/link";
import { useId, useState } from "react";
import AdminsOnly from "@/components/ui/AdminsOnly";
import Button from "@/components/ui/Button";
import Chip from "@/components/ui/Chip";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import EmptyState from "@/components/ui/EmptyState";
import MemberText from "@/components/ui/MemberText";
import Notice from "@/components/ui/Notice";
import {
  FLAG_KIND_WORDS,
  flagAboutWords,
  flagClockWords,
  flagDayWords,
  flagOthersSee,
  flagWhenWords,
  type FlagEntryView,
  type FlagOpeningView,
  type FlagRecordView,
} from "@/lib/firestore/memberConductFlags";
import { TALK_TO_AN_ADMIN_FIRST } from "@/lib/applications/intakes/decide/adminFirstWords";
import { FLAG_TONES } from "./flagTones";
import FlagForm from "./FlagForm";
import { changeFlag, openRecord, readChoices, removeFlag } from "./flagCalls";
import styles from "./FlagsCard.module.css";

type Props = {
  uid: string;
  /** The person's name as the record's heading says it. */
  name: string;
  firstName: string;
  /** Where the card is drawn: the person's record (the default), or beside an application's decision. Each opening is recorded so. */
  from?: "record" | "application";
  /** The person's record in the admin area, linked from the card when it is drawn somewhere else. */
  recordHref?: string;
};

const WHERE_WORDS: Record<FlagOpeningView["where"][number], string> = {
  record: "this record",
  application: "an application",
  list: "a list of flags",
};

function openedWhere(opening: FlagOpeningView): string {
  const where = opening.where.map((each) => WHERE_WORDS[each]);
  const places = where.length > 1 ? `${where.slice(0, -1).join(", ")} and ${where[where.length - 1]}` : where[0] ?? "";
  const times = opening.count > 1 ? `, ${opening.count} times` : "";
  return `From ${places}${times}`;
}

const at = (iso: string | null) => (iso ? new Date(iso) : null);

/**
 * THE FLAGS CARD ON A PERSON'S RECORD IN THE ADMIN AREA. Closed until an admin
 * presses Open, and each opening is recorded by the route before it answers:
 * the card never reads the record on its own, so drawing the page opens
 * nothing.
 *
 * Open, it shows every flag with its pill, what it is about, its reason, who
 * set it and when, who wrote the words when that was somebody else or later,
 * the last change, the day to look again (and "Keep it" once that day has
 * come), on a Deprioritise flag what others see of it (the marker on the
 * person's applications, never the reason), and the openings of the record
 * by admin and day, which outlast a removed flag. A flag is added from here whether the card is open or not;
 * every write answers nothing of a flag, so an open card reads the record back
 * through another opening, and a closed one stays closed.
 *
 * MemberItem does not draw it on the admin's own record; the routes refuse
 * that record too.
 *
 * It is drawn beside an application's decision as well, for an admin alone
 * (`from="application"`), on every application whether a flag exists or not,
 * closed, so drawing it says nothing; there Open is recorded as opened from
 * an application, and the card links to the person's record.
 *
 * Apart from the admins' openings it lists who was shown the marker about
 * the person (a lead deciding on an application; a row from before reviewers
 * stopped being shown it may name a reviewer, and reads as any other), by day.
 */
export default function FlagsCard({ uid, name, firstName, from = "record", recordHref }: Props) {
  const ids = useId();
  const [view, setView] = useState<FlagRecordView | null>(null);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [savedClosed, setSavedClosed] = useState(false);
  const [form, setForm] = useState<{ entry: FlagEntryView | null } | null>(null);
  const [removing, setRemoving] = useState<FlagEntryView | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeProblem, setRemoveProblem] = useState<string | null>(null);
  const [keeping, setKeeping] = useState<string | null>(null);

  async function open() {
    setOpening(true);
    setProblem(null);
    try {
      setView(await openRecord(uid, from));
      setSavedClosed(false);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Could not open the flags.");
    } finally {
      setOpening(false);
    }
  }

  /** After a write: an open card reads the record back, which is another opening; a closed one says it saved. */
  function afterWrite() {
    if (view) void open();
    else setSavedClosed(true);
  }

  async function keep(entry: FlagEntryView) {
    setKeeping(entry.id);
    setProblem(null);
    try {
      const { lookAgainOn } = await readChoices();
      await changeFlag(uid, entry.id, { keep: true, lookAgainOn });
      afterWrite();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Could not save the change.");
    } finally {
      setKeeping(null);
    }
  }

  const headingId = `${ids}-flags`;

  return (
    <div className={styles.card}>
      <div className={styles.head}>
        <div className={styles.titleRow}>
          <h2 id={headingId} className={styles.title}>
            Flags
          </h2>
          <AdminsOnly />
        </div>
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => setForm({ entry: null })} leading={<Plus />}>
            Add a flag
          </Button>
          {view === null && (
            <Button variant="secondary" onClick={() => void open()} disabled={opening}>
              {opening ? "Opening…" : "Open"}
            </Button>
          )}
        </div>
      </div>

      {view === null && (
        <p className={styles.quiet}>Closed until you press Open. Each opening is recorded, with your name and the time.</p>
      )}
      {view === null && savedClosed && (
        <p className={styles.quiet} role="status">
          The flag is saved. Open the flags to read it.
        </p>
      )}
      {problem && (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      )}

      {view !== null && (
        <>
          <Notice tone="info">You opened this just now. Each opening is recorded.</Notice>

          {view.entries.length === 0 ? (
            <EmptyState size="card" title={`No flags on ${firstName}.`} body="A flag an admin adds here is listed with who set it and when." />
          ) : (
            <ul className={styles.entries} aria-labelledby={headingId}>
              {view.entries.map((entry) => (
                <li key={entry.id} className={styles.entry}>
                  <div className={styles.entryHead}>
                    <div className={styles.entryWhat}>
                      <Chip tone={FLAG_TONES[entry.kind]}>{FLAG_KIND_WORDS[entry.kind]}</Chip>
                      <span className={styles.about}>{flagAboutWords(entry.about)}</span>
                    </div>
                    <div className={styles.entryActions}>
                      {entry.due && (
                        <Button variant="secondary" size="sm" onClick={() => void keep(entry)} disabled={keeping !== null}>
                          {keeping === entry.id ? "Keeping…" : "Keep it"}
                        </Button>
                      )}
                      <Button variant="secondary" size="sm" onClick={() => setForm({ entry })}>
                        Change
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          setRemoveProblem(null);
                          setRemoving(entry);
                        }}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                  <MemberText text={entry.reason} className={styles.reason} />
                  <dl className={styles.facts}>
                    <dt>Set by</dt>
                    <dd>
                      {entry.setByName} on {flagWhenWords(at(entry.setAt))}
                    </dd>
                    {entry.reworded && (
                      <>
                        <dt>Reason by</dt>
                        <dd>
                          {entry.reasonByName} on {flagWhenWords(at(entry.reasonAt))}
                        </dd>
                      </>
                    )}
                    {entry.changedByName && (
                      <>
                        <dt>Changed by</dt>
                        <dd>
                          {entry.changedByName} on {flagWhenWords(at(entry.changedAt))}
                        </dd>
                      </>
                    )}
                    <dt>Look again on</dt>
                    <dd className={styles.day}>
                      {flagDayWords(entry.lookAgainOn)}
                      {entry.due && (
                        <Chip tone="warning" size="sm">
                          Due now
                        </Chip>
                      )}
                    </dd>
                    {flagOthersSee(entry.kind, firstName) && (
                      <>
                        <dt>Others see</dt>
                        <dd>{flagOthersSee(entry.kind, firstName)}</dd>
                      </>
                    )}
                  </dl>
                </li>
              ))}
            </ul>
          )}

          <div className={styles.openings}>
            <h3 className={`meta ${styles.openingsTitle}`}>Opened by</h3>
            <ul className={styles.openingList}>
              {view.openings.map((opened) => (
                <li key={`${opened.byName}-${opened.day}-${opened.lastAt}`} className={styles.opening}>
                  <span className={styles.openingWho}>
                    <span className={styles.openingName}>{opened.byName}</span>
                    <span className={styles.quiet}>{openedWhere(opened)}</span>
                  </span>
                  <span className={styles.openingWhen}>
                    {opened.lastAt
                      ? `${flagWhenWords(at(opened.lastAt))}, ${flagClockWords(new Date(opened.lastAt))}`
                      : "A time not recorded"}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {view.shown.length > 0 && (
            <div className={styles.openings}>
              <h3 className={`meta ${styles.openingsTitle}`}>Shown “{TALK_TO_AN_ADMIN_FIRST}”</h3>
              <p className={styles.quiet}>Leads deciding on {firstName}’s applications see this, and never the flags.</p>
              <ul className={styles.openingList}>
                {view.shown.map((shown) => (
                  <li key={`${shown.byName}-${shown.day}`} className={styles.opening}>
                    <span className={styles.openingName}>{shown.byName}</span>
                    <span className={styles.openingWhen}>
                      {shown.day ? flagDayWords(shown.day) : "A day not recorded"}
                      {shown.count > 1 ? `, ${shown.count} times` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className={styles.quiet}>
            {firstName} can ask to see their flags. Removing one deletes its words. The list of openings stays.
          </p>
        </>
      )}

      {recordHref && (
        <Link className={styles.recordLink} href={recordHref}>
          Open {firstName}’s record
        </Link>
      )}

      {form && (
        <FlagForm
          open
          onClose={() => setForm(null)}
          uid={uid}
          name={name}
          firstName={firstName}
          entry={form.entry}
          onSaved={afterWrite}
        />
      )}

      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title="Remove this flag?"
        facts={[
          { label: "Goes", value: "The flag and its words, with who set it and when." },
          { label: "Stays", value: "The list of who opened this record." },
        ]}
        emails={{ count: 0 }}
        confirmLabel="Remove the flag"
        cancelLabel="Keep the flag"
        danger
        closeOnConfirm={false}
        busy={removeBusy}
        busyLabel="Removing…"
        problem={removeProblem}
        onConfirm={(_reason, close) => {
          const entry = removing;
          if (!entry) return;
          setRemoveBusy(true);
          setRemoveProblem(null);
          removeFlag(uid, entry.id)
            .then(() => {
              close();
              afterWrite();
            })
            .catch((err: unknown) => setRemoveProblem(err instanceof Error ? err.message : "Could not remove the flag."))
            .finally(() => setRemoveBusy(false));
        }}
      />
    </div>
  );
}

function Plus() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
