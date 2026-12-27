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
 * The column is read once each time the list is drawn, through a POST that
 * records an opening naming everybody it answers a kind for before it
 * answers (`openCourseMarks`). Until it answers, the column is empty; when it
 * cannot be read, the screen says the route's own words and offers Try again.
 * Nothing in the list (a row, a count, an average, the order) waits for it or
 * changes with it.
 */

/** The course a list is of, handed to the hooks only when the reader is an admin. */
export type FlagCourseIds = { roundId: string; programmeId: string };

export type CourseFlags = {
  /** Each flagged person's mark, by account id, once answered; null before then. */
  marks: ReadonlyMap<string, FlagMarkView> | null;
  /** On All applications: the prioritised people still waiting for a decision to go out, or null. */
  notOffered: NotOfferedView | null;
  /** The route's words when the column could not be read, or null. */
  problem: string | null;
  /** Read the column again: another opening. */
  draw: () => Promise<void>;
};

function useCourseFlags(course: FlagCourseIds | null, list: CourseFlagList): CourseFlags {
  const roundId = course?.roundId ?? null;
  const programmeId = course?.programmeId ?? null;
  const [marks, setMarks] = useState<ReadonlyMap<string, FlagMarkView> | null>(null);
  const [notOffered, setNotOffered] = useState<NotOfferedView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // One drawing each time the list is drawn: a development build runs an effect twice, and each is an opening.
  const drawn = useRef(false);

  const draw = useCallback(async () => {
    if (!roundId || !programmeId) return;
    try {
      const answer = await openCourseMarks(roundId, programmeId, list);
      setMarks(new Map(answer.marks.map((mark) => [mark.uid, mark])));
      setNotOffered(answer.notOffered ?? null);
      setProblem(null);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Could not open the flags.");
    }
  }, [roundId, programmeId, list]);

  useEffect(() => {
    if (drawn.current || !roundId || !programmeId) return;
    drawn.current = true;
    void draw();
  }, [draw, roundId, programmeId]);

  return { marks, notOffered, problem, draw };
}

/** The flag column of an intake's All applications, for an admin: null for anybody else, and nothing is asked. */
export function useApplicationsFlags(course: FlagCourseIds | null): CourseFlags {
  return useCourseFlags(course, "applications");
}

/** The flag column of a course's People tab, for an admin: null for anybody else, and nothing is asked. */
export function usePeopleFlags(course: FlagCourseIds | null): CourseFlags {
  return useCourseFlags(course, "people");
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
 * Above All applications, when anybody prioritised is still waiting for a
 * decision to go out: how many, where they stand, and "Open the first", the
 * application sent longest ago.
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
