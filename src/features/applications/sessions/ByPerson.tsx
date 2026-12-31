"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { SearchInput } from "@/components/ui/Input";
import { HydratedButton } from "@/components/ui/Hydrated";
import Select from "@/components/ui/Select";
import type { SessionsPersonRow } from "@/lib/courses/sessionsTab/build";
import {
  BY_PERSON,
  EVERY_GROUP,
  EVERYBODY,
  FIND_A_PERSON,
  GROUP_HEAD,
  IN_PERSON_HEAD,
  NAME_HEAD,
  NOBODY_HERE_YET,
  NOBODY_MATCHES,
  PERSON_FOOT,
  SESSIONS_TITLE,
  SO_FAR_HEAD,
  showAllWords,
  showingWords,
} from "@/lib/courses/sessionsTab/words";
import { TonePill } from "./TonePill";
import styles from "./SessionsTab.module.css";

/** How many people By person draws before "Show all". */
const PEOPLE_SHOWN = 20;

/**
 * BY PERSON: every participant this reader is shown, their group, one word a
 * week and how many sessions they came to so far, as the server worked them
 * out (`buildSessionsTab`). In the browser only for its filters: a group, a
 * name to find, and showing everybody. Every word that has a session leads
 * to its register. Plain data in, nothing read here.
 */
export default function ByPerson({
  columns,
  rows,
  groups,
  initialGroup,
}: {
  columns: { key: string; head: string; now: boolean }[];
  /** Swaps this week first, then by surname. */
  rows: SessionsPersonRow[];
  groups: { id: string; name: string }[];
  initialGroup: string;
}) {
  const [group, setGroup] = useState(groups.some((each) => each.id === initialGroup) ? initialGroup : "all");
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const matching = useMemo(() => {
    const words = query.trim().toLowerCase();
    return rows.filter((row) => (group === "all" || row.groupId === group) && (words === "" || row.name.toLowerCase().includes(words)));
  }, [rows, group, query]);
  const shown = all ? matching : matching.slice(0, PEOPLE_SHOWN);

  if (rows.length === 0) return <p className={styles.empty}>{NOBODY_HERE_YET}</p>;
  return (
    <>
      <div className={styles.tools}>
        <div className={styles.filters}>
          <span className={styles.everybody}>
            {EVERYBODY} <span>{rows.length}</span>
          </span>
          <Select className={styles.groupSelect} aria-label={GROUP_HEAD} value={group} onChange={(event) => setGroup(event.target.value)}>
            <option value="all">{EVERY_GROUP}</option>
            {groups.map((each) => (
              <option key={each.id} value={each.id}>
                {each.name}
              </option>
            ))}
          </Select>
        </div>
        <SearchInput className={styles.search} label={FIND_A_PERSON} value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      {matching.length === 0 ? (
        <p className={styles.empty}>{NOBODY_MATCHES}</p>
      ) : (
        <div className={styles.scroll} tabIndex={0} role="region" aria-label={`${SESSIONS_TITLE}, ${BY_PERSON.toLowerCase()}`}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col" className={`${styles.head} ${styles.first}`}>
                  {NAME_HEAD}
                </th>
                <th scope="col" className={styles.head}>
                  {GROUP_HEAD}
                </th>
                {columns.map((column) => (
                  <th key={column.key} scope="col" className={column.now ? `${styles.head} ${styles.nowCol}` : styles.head}>
                    {column.head}
                  </th>
                ))}
                <th scope="col" className={styles.head}>
                  {SO_FAR_HEAD}
                </th>
                <th scope="col" className={styles.head}>
                  {IN_PERSON_HEAD}
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.uid} className={styles.row}>
                  <th scope="row" className={`${styles.personHead} ${styles.first}`}>
                    {row.name}
                  </th>
                  <td className={styles.number}>{row.group}</td>
                  {row.weeks.map((week, index) => (
                    <td key={columns[index]?.key ?? index} className={columns[index]?.now ? `${styles.personCell} ${styles.nowCol}` : styles.personCell}>
                      {week.href ? (
                        <Link href={week.href} className={styles.wordLink}>
                          <TonePill tone={week.tone}>{week.word}</TonePill>
                        </Link>
                      ) : (
                        <span className={week.tone === "quiet" ? `${styles.wordText} ${styles.quiet}` : styles.wordText}>
                          <TonePill tone={week.tone}>{week.word}</TonePill>
                        </span>
                      )}
                    </td>
                  ))}
                  <td className={styles.number}>{row.soFar}</td>
                  <td className={styles.number}>{row.inPerson}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className={styles.listFoot}>
        {!all && matching.length > PEOPLE_SHOWN ? (
          <>
            <p className={styles.foot}>{showingWords(PEOPLE_SHOWN, matching.length)}</p>
            <HydratedButton type="button" className={styles.more} onClick={() => setAll(true)}>
              {showAllWords(matching.length)}
            </HydratedButton>
          </>
        ) : null}
      </div>
      <p className={styles.foot}>{PERSON_FOOT}</p>
    </>
  );
}
