"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { HydratedButton, HydratedUiButton } from "@/components/ui/Hydrated";
import Modal from "@/components/ui/Modal";
import { LOAD_FAILED } from "@/lib/applications/intakes/placing/sendWords";
import type { SuggestCouldnt, SuggestLine, SuggestView } from "@/lib/applications/intakes/placing/suggestView";
import {
  ADD_A_ROOM,
  CHOOSE_A_CAMPUS,
  COULDNT_HEADING,
  KEEP_WHAT_I_HAVE,
  LOADING,
  SUGGESTED_TITLE,
  SUGGEST_GROUPS,
  USE_THESE_GROUPS,
  USING_EMAILS_NOBODY,
} from "@/lib/applications/intakes/placing/suggestWords";
import { CLOSE, WARNING_MARK } from "@/lib/applications/intakes/placing/words";
import AskElsewhere from "./AskElsewhere";
import GroupCampusPicker from "./GroupCampusPicker";
import GroupRoomField from "./GroupRoomField";
import styles from "./SuggestGroups.module.css";

/**
 * SUGGEST GROUPS, on an intake's placing board: the button in the foot, and
 * the dialog that shows a suggestion campus by campus before anything is
 * placed (`GET`/`POST .../placing/suggest`).
 *
 * The suggestion is worked out on the server, for an admin or the intake's
 * lead, and arrives as words: a table for each campus with a group (people,
 * how well it fits, what changes), a box for each campus whose own people
 * were too few for a new group (with "Ask if they can get elsewhere" for
 * somebody with no group possible at their campus: the board's own control,
 * `./AskElsewhere.tsx`, the one its panel draws), and
 * what else it could not do ("Add a room" and "Choose a campus" open the
 * group's own room and campus, each saved through its own route). "Keep what
 * I have" writes nothing. "Use these groups" sends back the plan's
 * fingerprint, so a plan that changed since it was shown is never used: it
 * is drawn again. Nobody is emailed by using it.
 */

type Read = { state: "reading" } | { state: "read"; view: SuggestView } | { state: "failed" };

async function call(path: string, method: "GET" | "POST", body?: unknown): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
  try {
    const response = await fetch(path, {
      method,
      cache: "no-store",
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    return { ok: response.ok, status: response.status, body: (await response.json().catch(() => ({}))) as Record<string, unknown> };
  } catch {
    return { ok: false, status: 0, body: {} };
  }
}

const problemOf = (body: Record<string, unknown>) => (typeof body.error === "string" && body.error ? body.error : "That didn’t go. Try again in a minute.");

const viewOf = (body: unknown): SuggestView | null => {
  const view = body && typeof body === "object" ? (body as { suggestion?: unknown }).suggestion : undefined;
  return view && typeof view === "object" && typeof (view as SuggestView).print === "string" ? (view as SuggestView) : null;
};

function LineWords({ line }: { line: SuggestLine }) {
  return (
    <p className={styles.line}>
      {line.strong ? <strong>{line.strong}</strong> : null}
      {line.text}
    </p>
  );
}

/** One thing it could not do, with the group's own room or campus a press away. */
function Couldnt({ item, roundId, programmeId, roundApi, askTested, onChanged }: { item: SuggestCouldnt; roundId: string; programmeId: string; roundApi: string; askTested: boolean; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={styles.couldntRow}>
      <div className={styles.couldntHead}>
        <LineWords line={item} />
        {item.room || item.campus ? (
          <HydratedButton type="button" className={styles.link} aria-expanded={open} onClick={() => setOpen((was) => !was)}>
            {item.room ? ADD_A_ROOM : CHOOSE_A_CAMPUS}
          </HydratedButton>
        ) : null}
      </div>
      {item.ask ? <AskElsewhere roundApi={roundApi} uid={item.ask.uid} name={item.ask.name} tested={askTested} onTested={onChanged} /> : null}
      {open && item.room ? (
        <GroupRoomField roundId={roundId} programmeId={programmeId} groupId={item.room.groupId} groupName={item.room.groupName} value="" onSaved={onChanged} />
      ) : null}
      {open && item.campus ? (
        <GroupCampusPicker roundId={roundId} programmeId={programmeId} groupId={item.campus.groupId} groupName={item.campus.groupName} value={null} onSaved={onChanged} />
      ) : null}
    </li>
  );
}

/**
 * THE SUGGESTION, drawn from the server's words alone: pure, so a suite can
 * draw it as the dialog does.
 */
export function SuggestionShown({
  view,
  roundId,
  programmeId,
  onChanged,
}: {
  view: SuggestView;
  roundId: string;
  programmeId: string;
  /** Something it offers was saved (a room, a campus, a test): read the suggestion again. */
  onChanged: () => void;
}) {
  const roundApi = `/api/admissions/forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}`;
  if (view.nothing !== null) return <p className={styles.line}>{view.nothing}</p>;
  return (
    <>
      <p className={styles.lede}>
        <strong>{view.placed.strong}</strong>
        {view.placed.rest}
      </p>
      {view.tables.map((table) => (
        <div key={table.campus} className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col" className={styles.campus}>
                  {table.campus}
                </th>
                <th scope="col" className={styles.column}>
                  {view.columns.people}
                </th>
                <th scope="col" className={styles.column}>
                  {view.columns.fits}
                </th>
                <th scope="col" className={styles.column}>
                  {view.columns.changes}
                </th>
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row" className={styles.group}>
                    <span className={styles.groupName}>{row.name}</span>
                    <span className={styles.quiet}>{row.when}</span>
                  </th>
                  <td>
                    <span className={styles.cell}>{row.people}</span>
                    {row.over ? (
                      <span className={styles.warn}>
                        {WARNING_MARK} {row.over}
                      </span>
                    ) : null}
                  </td>
                  <td className={row.empty ? styles.quiet : undefined}>{row.fits}</td>
                  <td>
                    {row.changes.map((change) => (
                      <span key={change.text} className={styles.change}>
                        <span className={styles.cell}>{change.text}</span>
                        {change.sub ? <span className={styles.quiet}>{change.sub}</span> : null}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {view.boxes.map((box) => (
        <section key={box.heading} className={styles.box} aria-label={box.heading}>
          <h3 className={styles.boxHeading}>{box.heading}</h3>
          {box.lines.map((line) => (
            <div key={`${line.strong ?? ""}${line.text}`} className={styles.boxLine}>
              <LineWords line={line} />
              {line.ask ? <AskElsewhere roundApi={roundApi} uid={line.ask.uid} name={line.ask.name} tested={view.askTested} onTested={onChanged} /> : null}
            </div>
          ))}
        </section>
      ))}
      {view.couldnt.length > 0 ? (
        <section className={styles.box} aria-label={COULDNT_HEADING}>
          <h3 className={styles.boxHeading}>{COULDNT_HEADING}</h3>
          <ul className={styles.couldnt}>
            {view.couldnt.map((item) => (
              <Couldnt
                key={`${item.strong ?? ""}${item.text}`}
                item={item}
                roundId={roundId}
                programmeId={programmeId}
                roundApi={roundApi}
                askTested={view.askTested}
                onChanged={onChanged}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function Dialog({ roundId, programmeId, onClose }: { roundId: string; programmeId: string; onClose: () => void }) {
  const router = useRouter();
  const ids = useId();
  const path = `/api/admissions/forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}/placing/suggest`;
  const [read, setRead] = useState<Read>({ state: "reading" });
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [lines, setLines] = useState<string[] | null>(null);

  useEffect(() => {
    let live = true;
    void call(path, "GET").then((answer) => {
      if (!live) return;
      const view = answer.ok ? viewOf(answer.body) : null;
      setRead(view ? { state: "read", view } : { state: "failed" });
    });
    return () => {
      live = false;
    };
  }, [path, version]);

  const view = read.state === "read" ? read.view : null;
  const changed = () => {
    setNote(null);
    setVersion((was) => was + 1);
    router.refresh();
  };

  const use = async () => {
    if (!view) return;
    setBusy(true);
    setProblem(null);
    setNote(null);
    const answer = await call(path, "POST", { print: view.print });
    setBusy(false);
    if (answer.ok && Array.isArray(answer.body.lines)) {
      setLines(answer.body.lines.filter((line): line is string => typeof line === "string"));
      router.refresh();
      return;
    }
    const again = answer.status === 409 ? viewOf(answer.body) : null;
    if (again) {
      // The board changed since it was shown: nothing was placed, and the plan is drawn again from the board as it is.
      setRead({ state: "read", view: again });
      setNote(problemOf(answer.body));
      router.refresh();
      return;
    }
    setProblem(problemOf(answer.body));
  };

  // The press that had the keyboard (Close while loading, Use these groups) is replaced when the suggestion or its
  // lines arrive: the keyboard goes to the heading then, never to the page behind the dialog.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (read.state === "reading") return;
    const active = document.activeElement;
    if (active === null || active === document.body || !active.isConnected) heading.current?.focus();
  }, [read, lines]);

  const titleId = `${ids}-title`;
  const usable = view !== null && view.nothing === null && lines === null;
  return (
    <div className={styles.dialog} aria-labelledby={titleId}>
      <h2 id={titleId} ref={heading} tabIndex={-1} className={styles.title}>
        {SUGGESTED_TITLE}
      </h2>
      {read.state === "reading" ? (
        <p className={styles.line} role="status">
          {LOADING}
        </p>
      ) : null}
      {read.state === "failed" ? (
        <p className={styles.problem} role="alert">
          {LOAD_FAILED}
        </p>
      ) : null}
      {note ? (
        <p className={styles.warnLine} role="status">
          {note}
        </p>
      ) : null}
      {view && lines === null ? <SuggestionShown view={view} roundId={roundId} programmeId={programmeId} onChanged={changed} /> : null}
      {lines ? (
        <div className={styles.result} role="status">
          {lines.map((line) => (
            <p key={line} className={styles.line}>
              {line}
            </p>
          ))}
        </div>
      ) : null}
      {problem ? (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      ) : null}
      <div className={styles.foot}>
        {usable ? <p className={styles.quiet}>{USING_EMAILS_NOBODY}</p> : null}
        <div className={styles.actions}>
          {usable ? (
            <>
              <HydratedUiButton type="button" variant="secondary" onClick={onClose} disabled={busy}>
                {KEEP_WHAT_I_HAVE}
              </HydratedUiButton>
              <HydratedUiButton type="button" onClick={() => void use()} disabled={busy || (view?.places ?? 0) === 0}>
                {USE_THESE_GROUPS}
              </HydratedUiButton>
            </>
          ) : (
            <HydratedUiButton type="button" onClick={onClose}>
              {CLOSE}
            </HydratedUiButton>
          )}
        </div>
      </div>
    </div>
  );
}

/** The foot's part: the button, and the dialog it opens; closing it gives the keyboard back to the button. */
export default function SuggestGroups({ roundId, programmeId }: { roundId: string; programmeId: string }) {
  const [open, setOpen] = useState(false);
  const foot = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    // The dialog is mounted only while open, so the kit's own restore never runs: the button is focused here instead.
    if (wasOpen.current && !open) foot.current?.querySelector<HTMLButtonElement>("button")?.focus();
    wasOpen.current = open;
  }, [open]);
  return (
    <div ref={foot} className={styles.suggest}>
      <HydratedUiButton type="button" variant="secondary" onClick={() => setOpen(true)}>
        {SUGGEST_GROUPS}
      </HydratedUiButton>
      {open ? (
        <Modal open onClose={() => setOpen(false)} ariaLabel={SUGGESTED_TITLE} width="lg">
          {(dismiss) => <Dialog roundId={roundId} programmeId={programmeId} onClose={dismiss} />}
        </Modal>
      ) : null}
    </div>
  );
}
