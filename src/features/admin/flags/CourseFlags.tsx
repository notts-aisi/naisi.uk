"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import AdminsOnly from "@/components/ui/AdminsOnly";
import Button from "@/components/ui/Button";
import Chip from "@/components/ui/Chip";
import Notice from "@/components/ui/Notice";
import { FLAG_KIND_WORDS, type FlagKind, type FlagMarkView } from "@/lib/firestore/memberConductFlags";
import { AdminFilterPill } from "../adminList";
import { DEPRIORITISED, FLAG_COLUMN, FLAG_FILTERS_LABEL, OPEN_THE_FIRST, PRIORITISED, notOfferedHead, notOfferedLine } from "./courseFlagWords";
import { openCourseMarks, type CourseFlagList, type NotOfferedView } from "./flagCalls";
import { FLAG_TONES } from "./flagTones";
import styles from "./CourseFlags.module.css";

/**
 * AN ADMIN'S FLAG COLUMN BESIDE A COURSE'S LISTS: an intake's All
 * applications (`useApplicationsFlags`) and a course's People tab
 * (`usePeopleFlags`). Each screen that draws one is handed the course only for
 * an admin, so for anybody else these ask nothing and draw nothing, and the
 * server refuses them anyway.
 *
 * The column is read once the list is drawn, through a POST that records an
 * opening naming everybody it answers a kind for before it answers
 * (`openCourseMarks`), and on All applications read again each time the list
 * beside it is fetched again (`redraw`): a second look, recorded as a second
 * opening, so what it shows never describes an older list. Until it answers,
 * and after a read that failed, nothing of it is drawn: no pill, no filter, no
 * number and no strip; a read that failed draws the route's own words and Try
 * again. An answer to an asking older than the latest is dropped. While it is
 * asked again, the last answer's marks are kept apart (`kept`), never drawn,
 * so a filter that is on keeps the rows it showed instead of every row
 * flashing up; after a read that failed nothing is kept. Nothing in the list
 * (a row, a count, an average, the order) waits for it or changes with it.
 */

/** The course a list is of, handed to the hooks only when the reader is an admin. */
export type FlagCourseIds = { roundId: string; programmeId: string };

export type CourseFlags = {
  /** Each flagged person's mark, by account id, once answered; null while it is asked and after a read that failed. */
  marks: ReadonlyMap<string, FlagMarkView> | null;
  /** On All applications: the prioritised people not yet offered a place, or null; answered with `marks`. */
  notOffered: NotOfferedView | null;
  /** The route's words when the column could not be read, or null. */
  problem: string | null;
  /**
   * The last answer's marks, kept while the column is asked again so a filter that is on keeps its rows; null before
   * the first answer and after a read that failed. Never drawn as a pill, a filter or a number.
   */
  kept: ReadonlyMap<string, FlagMarkView> | null;
  /** Read the column again, what it shows kept until the answer (Try again, and after a press): another opening. */
  draw: () => Promise<void>;
  /** The list beside it was fetched again: nothing of the column is drawn until it is asked again, another opening. */
  redraw: () => Promise<void>;
};

function useCourseFlags(course: FlagCourseIds | null, list: CourseFlagList, listDrawn: boolean): CourseFlags {
  const roundId = course?.roundId ?? null;
  const programmeId = course?.programmeId ?? null;
  const [marks, setMarks] = useState<ReadonlyMap<string, FlagMarkView> | null>(null);
  const [notOffered, setNotOffered] = useState<NotOfferedView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [kept, setKept] = useState<ReadonlyMap<string, FlagMarkView> | null>(null);
  // One drawing each time the list is drawn: a development build runs an effect twice, and each is an opening.
  const drawn = useRef(false);
  // Each asking's turn: an answer to an asking older than the latest is dropped.
  const turns = useRef(0);

  const draw = useCallback(async () => {
    if (!roundId || !programmeId) return;
    const turn = ++turns.current;
    try {
      const answer = await openCourseMarks(roundId, programmeId, list);
      if (turn !== turns.current) return;
      const answered = new Map(answer.marks.map((mark) => [mark.uid, mark]));
      setMarks(answered);
      setKept(answered);
      setNotOffered(answer.notOffered ?? null);
      setProblem(null);
    } catch (err) {
      if (turn !== turns.current) return;
      // A read that failed: nothing of the column is drawn but its words, whatever was answered before.
      setMarks(null);
      setKept(null);
      setNotOffered(null);
      setProblem(err instanceof Error ? err.message : "Could not open the flags.");
    }
  }, [roundId, programmeId, list]);

  const redraw = useCallback(async () => {
    if (!roundId || !programmeId) return;
    drawn.current = true;
    // What was answered is put away at once; only `kept` stays, for the rows a filter that is on shows meanwhile.
    setMarks(null);
    setNotOffered(null);
    setProblem(null);
    await draw();
  }, [roundId, programmeId, draw]);

  useEffect(() => {
    if (drawn.current || !roundId || !programmeId || !listDrawn) return;
    drawn.current = true;
    void draw();
  }, [draw, roundId, programmeId, listDrawn]);

  return { marks, notOffered, problem, kept, draw, redraw };
}

/**
 * The flag column of an intake's All applications, for an admin: null for anybody else, and nothing is asked. First
 * asked once `listDrawn`, and again on `redraw`.
 */
export function useApplicationsFlags(course: FlagCourseIds | null, listDrawn: boolean): CourseFlags {
  return useCourseFlags(course, "applications", listDrawn);
}

/** The flag column of a course's People tab, for an admin: null for anybody else, and nothing is asked. */
export function usePeopleFlags(course: FlagCourseIds | null): CourseFlags {
  return useCourseFlags(course, "people", true);
}

/** Whether a person holds a flag of this kind, by the column's answer. */
export function holdsKind(marks: ReadonlyMap<string, FlagMarkView> | null, uid: string, kind: FlagKind): boolean {
  return marks?.get(uid)?.kinds.includes(kind) === true;
}

/** The column's heading: its word, with the lock and "Admins only". */
export function FlagColumnHeading({ words = FLAG_COLUMN }: { words?: string }) {
  return (
    <span className={styles.heading}>
      {words}
      <AdminsOnly />
    </span>
  );
}

/** One person's pills, a kind each, in the kinds' own order; and on All applications what the newest is about. */
export function FlagMarkCell({ mark }: { mark: FlagMarkView | undefined }) {
  if (!mark) return null;
  return (
    <span className={styles.mark}>
      <span className={styles.pills}>
        {mark.kinds.map((kind) => (
          <Chip key={kind} tone={FLAG_TONES[kind]} size="sm">
            {FLAG_KIND_WORDS[kind]}
          </Chip>
        ))}
      </span>
      {mark.about ? <span className={styles.about}>{mark.about}</span> : null}
    </span>
  );
}

/** The column could not be read: the route's words, and Try again. */
export function FlagsProblem({ problem, onRetry }: { problem: string; onRetry: () => void }) {
  return (
    <div className={styles.problemRow}>
      <p className={styles.problem} role="alert">
        {problem}
      </p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

/**
 * "Prioritised N" and "Deprioritised N" on All applications, on a row of their
 * own: each picks out the rows the list already holds, in the browser, and its
 * count is the number of those rows it would show.
 */
export function FlagFilters({
  marks,
  uids,
  only,
  onOnly,
}: {
  marks: ReadonlyMap<string, FlagMarkView> | null;
  /** The rows the list holds now, by account id. */
  uids: readonly string[];
  only: "prioritise" | "deprioritise" | null;
  onOnly: (next: "prioritise" | "deprioritise" | null) => void;
}) {
  const count = (kind: FlagKind) => uids.filter((uid) => holdsKind(marks, uid, kind)).length;
  return (
    <div className={styles.filters} role="group" aria-label={FLAG_FILTERS_LABEL}>
      <AdminFilterPill pressed={only === "prioritise"} onToggle={() => onOnly(only === "prioritise" ? null : "prioritise")}>
        {PRIORITISED} <span className={styles.count}>{count("prioritise")}</span>
      </AdminFilterPill>
      <AdminFilterPill pressed={only === "deprioritise"} onToggle={() => onOnly(only === "deprioritise" ? null : "deprioritise")}>
        {DEPRIORITISED} <span className={styles.count}>{count("deprioritise")}</span>
      </AdminFilterPill>
      <AdminsOnly />
    </div>
  );
}

/**
 * Above All applications, when anybody prioritised has not been offered a
 * place (to decide, on hold, invited to interview, an interview held, on the
 * waiting list, or decided and not yet sent): how many, where they stand, and "Open the
 * first", the application sent longest ago.
 */
export function NotOfferedStrip({ notOffered, applications }: { notOffered: NotOfferedView; applications: string }) {
  return (
    <Notice
      tone="info"
      title={notOfferedHead(notOffered)}
      actions={
        <Link href={`${applications}/${encodeURIComponent(notOffered.first)}`} className={styles.open}>
          {OPEN_THE_FIRST}
        </Link>
      }
    >
      <span className={styles.stripLine}>
        {notOfferedLine(notOffered)}
        <AdminsOnly />
      </span>
    </Notice>
  );
}
