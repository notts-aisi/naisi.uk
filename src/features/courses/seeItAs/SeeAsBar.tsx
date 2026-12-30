"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Select from "@/components/ui/Select";
import { useHydrated } from "@/hooks/useHydrated";
import { GLOSSARY, START_HERE } from "@/lib/courses/guide/words";
import { SEE_AS_ROLES, readsAsAGroup, seeAsPath, type SeeAsPage, type SeeAsRole } from "@/lib/courses/seeItAs/roles";
import { BACK_TO_MY_VIEW, COURSE_HOME, GROUP_CHOICE, PAGES_NAV, ROLE_CHOICE_WORDS, SEE_IT_AS_WHO, seeingAsWords } from "@/lib/courses/seeItAs/words";
import styles from "./seeAs.module.css";

/**
 * THE BAR ACROSS THE TOP OF A "SEE IT AS" PAGE: who the page is drawn for
 * and that nothing typed is saved, "Back to my view",
 * then the choice of reader, the choice of group (for a reader in a group,
 * on a course with groups), and the ways between the course home, the week
 * pages, Start here and the Glossary. Every choice is a link to the same page for the other
 * reader, group or page, so the page is drawn again from nothing: what was
 * typed is gone, as it is on reload. Staff lines, each one sentence, sit
 * under the first line. When the reader or the group is changed from here,
 * focus goes to the first line, which names the new reader, so a keyboard or
 * a screen reader is not left at the top of a page drawn again.
 */

/** Whether the reader or the group was just changed from the bar: read once by the bar the page draws next. */
let readerChanged = false;

export type SeeAsBarProps = {
  runId: string;
  role: SeeAsRole;
  page: SeeAsPage;
  /** The group the page reads as, or null. */
  groupId: string | null;
  /** The same page as the staff member reads it. */
  backHref: string;
  /** The run's live groups, the first to start first, each as the choice names it. */
  groups: Array<{ id: string; label: string }>;
  /** The run's taught weeks, in order. */
  weeks: number[];
  guide: { startHere: boolean; glossary: boolean };
  /** One sentence each, for staff, under the first line. */
  staffLines: string[];
};

export default function SeeAsBar({ runId, role, page, groupId, backHref, groups, weeks, guide, staffLines }: SeeAsBarProps) {
  const router = useRouter();
  const hydrated = useHydrated();
  const lineRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!readerChanged) return;
    readerChanged = false;
    lineRef.current?.focus();
  }, [role, groupId]);
  const keepGroup = (next: SeeAsRole) => (readsAsAGroup(next) ? groupId : null);
  const samePage = (a: SeeAsPage, b: SeeAsPage) => a.kind === b.kind && (a.kind !== "week" || (b.kind === "week" && a.weekNumber === b.weekNumber));
  const pages: Array<{ key: string; page: SeeAsPage; label: string }> = [
    { key: "home", page: { kind: "home" }, label: COURSE_HOME },
    ...(guide.startHere ? [{ key: "start-here", page: { kind: "start-here" } as const, label: START_HERE }] : []),
    ...weeks.map((weekNumber) => ({ key: `week-${weekNumber}`, page: { kind: "week", weekNumber } as const, label: `Week ${weekNumber}` })),
    ...(guide.glossary ? [{ key: "glossary", page: { kind: "glossary" } as const, label: GLOSSARY }] : []),
  ];
  return (
    <section className={styles.bar} aria-label={SEE_IT_AS_WHO}>
      <div className={styles.lineRow}>
        <p ref={lineRef} className={styles.line} role="status" tabIndex={-1}>
          {seeingAsWords(role)}
        </p>
        <Link href={backHref} className={styles.back}>
          {BACK_TO_MY_VIEW}
        </Link>
      </div>
      {staffLines.map((line) => (
        <p key={line} className={styles.staffLine}>
          {line}
        </p>
      ))}
      <div className={styles.controls}>
        <div className={styles.field}>
          <span className={styles.label} id="see-as-who">
            {SEE_IT_AS_WHO}
          </span>
          <ul className={styles.choices} role="list" aria-labelledby="see-as-who">
            {SEE_AS_ROLES.map((each) => (
              <li key={each}>
                <Link
                  href={seeAsPath(runId, each, page, keepGroup(each))}
                  className={styles.choice}
                  aria-current={each === role ? "page" : undefined}
                  onClick={() => {
                    readerChanged = each !== role;
                  }}
                >
                  {ROLE_CHOICE_WORDS[each]}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        {readsAsAGroup(role) && groups.length > 0 && (
          <label className={styles.field}>
            <span className={styles.label}>{GROUP_CHOICE}</span>
            <Select
              className={styles.groupSelect}
              value={groupId ?? groups[0].id}
              disabled={!hydrated}
              onChange={(event) => {
                readerChanged = true;
                router.push(seeAsPath(runId, role, page, event.currentTarget.value));
              }}
            >
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.label}
                </option>
              ))}
            </Select>
          </label>
        )}
      </div>
      {pages.length > 0 && (
        <nav aria-label={PAGES_NAV}>
          <ul className={styles.pages} role="list">
            {pages.map((each) => (
              <li key={each.key}>
                <Link
                  href={seeAsPath(runId, role, each.page, keepGroup(role))}
                  className={styles.page}
                  aria-current={samePage(each.page, page) ? "page" : undefined}
                >
                  {each.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </section>
  );
}
