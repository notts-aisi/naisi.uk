"use client";

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Chip from "@/components/ui/Chip";
import InitialsChip from "@/components/ui/InitialsChip";
import { FlagColumnHeading, FlagMarkCell, FlagsProblem, usePeopleFlags } from "@/features/admin/flags/CourseFlags";
import { FLAG_COLUMN, FOR_NEXT_TIME, chooseWords, flaggedWords } from "@/features/admin/flags/courseFlagWords";
import ForNextTimeBar from "@/features/admin/flags/ForNextTime";
import { useHydrated } from "@/hooks/useHydrated";
import type { AddRoles } from "@/lib/applications/intakes/byHand/dialog";
import {
  FILTER_WORDS,
  LIST_WORDS,
  ROLE_FILTER_KEYS,
  STATUS_FILTER_KEYS,
  listOpenedOn,
  listRowMatches,
  type IntakeListView,
  type ListFilter,
  type ListRow,
} from "@/lib/applications/people/intakeListView";
import { hasRoleLines, type RoleAction } from "@/lib/applications/people/roleActions";
import { rowMenuOf, type RowMenuItem } from "@/lib/applications/people/rowMenu";
import type { PeopleView } from "@/lib/applications/people/views";
import { PAGE_SIZE, SHOW_MORE, moreForWords, showingWords } from "@/lib/applications/people/words";
import { panelHeadingId } from "@/lib/courses/personPage/panel";
import { RoleDialog, RoleMenuItems } from "./RoleActions";
import table from "./ProgrammePeople.module.css";
import styles from "./IntakePeople.module.css";

/**
 * AN INTAKE'S PEOPLE LIST: everybody on the course, one row each, with the
 * pills of what they are on it, worked out on the server (`intakeListView`,
 * from the list of everybody on the course). "People {n}", "Find a person",
 * "Add somebody" (handed in as its children), the filters by role and by where a place
 * stands with their counts, then the list and "Show more". A combined form's
 * programme keeps today's table (`ProgrammePeople`); this is an intake's alone.
 *
 * A NAME opens the person's panel beside the list on a laptop (`?person=`,
 * read on the server), and their page on a phone, where the panel is a page:
 * the link is to their page, and a press where the panel sits beside the list
 * (`WIDE`) goes to the panel instead, keeping the page's scroll. Below that
 * width the page opens at its top, with its panel in view, however far down
 * the list the name was. Somebody with no place on the course has no page,
 * so their name opens the panel on either. The list is drawn once and stays:
 * an address with `?person=` seeds its first load (`listOpenedOn`), and a
 * press, a close, Back and a role changed leave its filter, its search, the
 * rows shown and the scroll as they were. Focus goes to the panel's heading
 * when a name opens it, and back to that name when it closes. A row's More menu offers what the viewer may already open
 * (`rowMenuOf`, from the tab's own rows: their application, People in groups,
 * Move and a one-week swap) and the roles given and taken from People
 * (`RoleMenuItems`), whose question the list holds (`RoleDialog`), so it
 * outlives the menu.
 *
 * FOR AN ADMIN ALONE (`flags`, which the page hands nobody else): the Flag
 * column, last before the menu, read by its own POST once the list is drawn,
 * and once the course is over "For next time", with a tick on each row of
 * somebody holding a place or who gave it back (the rows the flag routes read)
 * but the admin's own, and the bar that flags them all at once. For anybody
 * else it is neither drawn nor asked for.
 *
 * ON A PHONE each row is two lines: the name and its pills, then the group in
 * the phone's own words (`phoneGroup`: "No group", "Not placed · reply by
 * {day}", "Left {day} · was in {group}"); the filters scroll inside their own
 * row and the page never moves sideways.
 */

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={table.searchIcon}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" />
    </svg>
  );
}

function DotsIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="5" cy="12" r="1.3" />
      <circle cx="12" cy="12" r="1.3" />
      <circle cx="19" cy="12" r="1.3" />
    </svg>
  );
}

/** One link or words line of the menu, as the tab's own menu draws it. */
function MenuLine({ item }: { item: RowMenuItem }) {
  return (
    <li role="none">
      {item.kind === "link" ? (
        <Link href={item.href} role="menuitem" className={table.menuItem}>
          {item.label}
        </Link>
      ) : (
        <span role="menuitem" aria-disabled="true" className={`${table.menuItem} ${table.menuNote}`}>
          {item.label}
        </span>
      )}
    </li>
  );
}

function Pills({ row }: { row: ListRow }) {
  return (
    <span className={styles.pills}>
      <span className={styles.pillRow}>
        {row.pills.map((pill) => (
          <Chip key={pill.label} tone={pill.tone} size="sm">
            {pill.label}
          </Chip>
        ))}
      </span>
      {/* On a phone the row's second line says this, beside the group. */}
      {row.under ? <span className={`${styles.under} ${styles.wideOnly}`}>{row.under}</span> : null}
    </span>
  );
}

/** Where the panel sits beside the list (`PeopleWithPanel.module.css`, two columns above 60rem): a name opens it there. */
const WIDE = "(min-width: 60.01rem)";

/** Focus an element without the page jumping, scrolling only when it is out of sight. */
function focusInPlace(element: HTMLElement | null | undefined) {
  if (!element) return;
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: "nearest" });
}

export default function IntakePeople({
  view,
  list,
  person = null,
  flags,
  roles = null,
  children = null,
}: {
  /** The tab's own rows: each menu's links come from them, and the flag column's course. */
  view: PeopleView;
  list: IntakeListView;
  /** `?person=`: the row the list opens on, whose panel the page draws beside it. */
  person?: string | null;
  /** Handed by the page to an admin alone: the Flag column, and whether the course is over. */
  flags?: { forNextTime: boolean; self: string };
  /** What giving a role needs (`loadAddDialog`'s), for an admin and the intake's leads. */
  roles?: AddRoles | null;
  /** "Add somebody", drawn in the list's head. */
  children?: ReactNode;
}) {
  const live = useHydrated();
  const router = useRouter();
  const adminFlags = usePeopleFlags(flags ? { roundId: view.roundId, programmeId: view.programmeId } : null);
  const forNextTime = flags?.forNextTime === true;
  const [chosen, setChosen] = useState<string[]>([]);
  const [flagged, setFlagged] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  // The first load alone: an address that arrives with `?person=` reaches that row. Never read again.
  const [opened] = useState(() => listOpenedOn(list.rows, person, PAGE_SIZE));
  const [filter, setFilter] = useState<ListFilter>(opened?.filter ?? "everybody");
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(opened?.shown ?? PAGE_SIZE);
  const [openUid, setOpenUid] = useState<string | null>(null);
  /** The role question open, and about whom: held here so it outlives the menu that opened it. */
  const [asking, setAsking] = useState<{ action: RoleAction; row: ListRow } | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const menuRow = useRef<HTMLTableRowElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const listRoot = useRef<HTMLDivElement>(null);
  const shownPerson = useRef(person);
  const menuIdBase = useId();

  const tabRow = new Map(view.rows.map((row) => [row.uid, row] as const));
  const peoplePath = `/admin/admissions/forms/${encodeURIComponent(view.roundId)}/programmes/${encodeURIComponent(view.programmeId)}/people`;
  const chosenRows = list.rows.filter((row) => chosen.includes(row.uid)).map((row) => ({ uid: row.uid, firstName: row.firstName }));
  const toggle = (uid: string) => setChosen((was) => (was.includes(uid) ? was.filter((each) => each !== uid) : [...was, uid]));

  // A word typed before the page came alive is kept, and read now.
  useEffect(() => {
    const typed = searchBox.current?.value ?? "";
    if (typed) setSearch(typed);
  }, []);

  // The panel opened, changed or closed (a press, a close, Back): focus to its heading, or back to the name that
  // opened it. Not on the first load, which has no press to answer.
  useEffect(() => {
    const was = shownPerson.current;
    shownPerson.current = person;
    if (was === person) return;
    if (person) focusInPlace(document.getElementById(panelHeadingId(person)));
    else if (was) focusInPlace(listRoot.current?.querySelector<HTMLElement>(`[data-person="${CSS.escape(was)}"]`));
  }, [person]);

  // An open menu closes on Escape, giving focus back to its button, and on a press outside it and its button.
  useEffect(() => {
    if (openUid === null) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRow.current?.contains(target) || opener.current?.contains(target)) return;
      setOpenUid(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpenUid(null);
      opener.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [openUid]);

  const matching = list.rows.filter((row) => row.filters.includes(filter) && listRowMatches(row, search));
  const drawn = matching.slice(0, shown);
  const columns = 4 + (flags ? 1 : 0) + (forNextTime ? 1 : 0);

  const choose = (next: ListFilter) => {
    setFilter(next);
    setShown(PAGE_SIZE);
    setOpenUid(null);
  };

  const filterButton = (each: ListFilter) => {
    const pressed = filter === each;
    return (
      <button
        key={each}
        type="button"
        aria-pressed={pressed}
        disabled={!live}
        className={`${table.filter} ${pressed ? table.filterOn : ""}`}
        onClick={() => choose(each)}
      >
        {FILTER_WORDS[each]}
        <span className={table.filterCount}>{list.counts[each]}</span>
      </button>
    );
  };

  return (
    <div ref={listRoot} className={`${table.page} ${styles.page}`}>
      <div className={styles.head}>
        <h2 className={styles.title}>
          {LIST_WORDS.title} <span className={styles.total}>{list.counts.everybody}</span>
        </h2>
        <label className={`${table.search} ${styles.find}`}>
          <span className={table.srOnly}>{LIST_WORDS.find}</span>
          <SearchIcon />
          <input
            ref={searchBox}
            type="search"
            className={table.searchInput}
            placeholder={LIST_WORDS.find}
            onInput={(event) => {
              setSearch(event.currentTarget.value);
              setShown(PAGE_SIZE);
              setOpenUid(null);
            }}
          />
        </label>
        {children ? <div className={styles.add}>{children}</div> : null}
      </div>
      {said ? (
        <p className={styles.said} role="status">
          {said}
        </p>
      ) : null}

      <div role="group" aria-label={LIST_WORDS.filters} className={styles.filterRows}>
        <div className={styles.filterRow}>{ROLE_FILTER_KEYS.map(filterButton)}</div>
        <div className={styles.filterRow}>{STATUS_FILTER_KEYS.map(filterButton)}</div>
      </div>
      {flags && adminFlags.problem ? (
        <div className={table.flagsProblem}>
          <FlagsProblem problem={adminFlags.problem} onRetry={() => void adminFlags.draw()} />
        </div>
      ) : null}

      <section className={table.card} aria-label={LIST_WORDS.caption}>
        <div className={table.scroll}>
          <table className={styles.table}>
            <caption className={table.srOnly}>{LIST_WORDS.caption}</caption>
            <thead className={styles.thead}>
              <tr>
                {forNextTime ? (
                  <th scope="col" className={`${styles.th} ${styles.colTick}`}>
                    <span className={table.srOnly}>Choose</span>
                  </th>
                ) : null}
                <th scope="col" className={`${styles.th} ${styles.colName}`}>
                  {LIST_WORDS.columns.name}
                </th>
                <th scope="col" className={`${styles.th} ${styles.colAs}`}>
                  {LIST_WORDS.columns.as}
                </th>
                <th scope="col" className={`${styles.th} ${styles.colGroup}`}>
                  {LIST_WORDS.columns.group}
                </th>
                {/* No Sessions, Work or certificate column: nothing reads them for a whole intake yet. */}
                {flags ? (
                  <th scope="col" className={`${styles.th} ${styles.colFlag}`}>
                    <FlagColumnHeading words={forNextTime ? FOR_NEXT_TIME : FLAG_COLUMN} />
                  </th>
                ) : null}
                <th scope="col" className={`${styles.th} ${styles.colMore}`}>
                  <span className={table.srOnly}>{LIST_WORDS.columns.more}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {drawn.map((row) => {
                const tab = tabRow.get(row.uid) ?? null;
                const links = tab ? rowMenuOf(tab) : [];
                const hasRoles = roles !== null && hasRoleLines(roles, row.uid);
                const open = openUid === row.uid;
                const menuId = `${menuIdBase}-${row.uid}`;
                const panelHref = `${peoplePath}?person=${encodeURIComponent(row.uid)}`;
                return (
                  <Fragment key={row.uid}>
                    <tr className={`${styles.row} ${open ? styles.rowOpen : ""} ${person === row.uid ? styles.rowShown : ""}`}>
                      {flags && forNextTime ? (
                        <td className={`${styles.td} ${styles.cellTick}`}>
                          {row.place && row.uid !== flags.self ? (
                            <label className={table.tickBox}>
                              <input
                                type="checkbox"
                                checked={chosen.includes(row.uid)}
                                disabled={!live}
                                onChange={() => toggle(row.uid)}
                                aria-label={chooseWords(row.name)}
                              />
                            </label>
                          ) : null}
                        </td>
                      ) : null}
                      <td className={`${styles.td} ${styles.cellName}`}>
                        <div className={styles.person}>
                          <span className={styles.avatar}>
                            <InitialsChip name={row.name} uid={row.uid} size="lg" />
                          </span>
                          {/* A phone opens the person's page, where there is one, at its top (Next's own scroll); a laptop
                              opens the panel beside the list, and the press keeps the list's scroll. */}
                          <Link
                            href={tab ? tab.personHref : panelHref}
                            scroll={tab ? undefined : false}
                            className={styles.nameLink}
                            data-person={row.uid}
                            onClick={(event) => {
                              if (!tab || event.metaKey || event.ctrlKey || event.shiftKey || !window.matchMedia(WIDE).matches) return;
                              event.preventDefault();
                              router.push(panelHref, { scroll: false });
                            }}
                          >
                            {row.name}
                          </Link>
                        </div>
                      </td>
                      <td className={`${styles.td} ${styles.cellAs}`}>
                        <Pills row={row} />
                      </td>
                      <td className={`${styles.td} ${styles.cellGroup}`}>
                        <span className={`${styles.pills} ${styles.wideOnly}`}>
                          <span className={row.group === LIST_WORDS.none || row.group === LIST_WORDS.notPlaced ? styles.muted : undefined}>{row.group}</span>
                          {row.groupUnder ? <span className={styles.under}>{row.groupUnder}</span> : null}
                        </span>
                        <span className={styles.phoneOnly}>{row.phoneGroup}</span>
                      </td>
                      {flags ? (
                        <td className={`${styles.td} ${styles.cellFlag}`}>
                          <FlagMarkCell mark={adminFlags.marks?.get(row.uid)} />
                        </td>
                      ) : null}
                      <td className={`${styles.td} ${styles.cellMore}`}>
                        {links.length > 0 || hasRoles ? (
                          <button
                            type="button"
                            className={`${table.moreButton} ${open ? table.moreButtonOpen : ""}`}
                            aria-label={moreForWords(row.name)}
                            aria-haspopup="menu"
                            aria-expanded={open}
                            aria-controls={open ? menuId : undefined}
                            disabled={!live}
                            onClick={(event) => {
                              opener.current = event.currentTarget;
                              setOpenUid(open ? null : row.uid);
                            }}
                          >
                            <DotsIcon />
                          </button>
                        ) : null}
                      </td>
                    </tr>
                    {open ? (
                      <tr ref={menuRow} className={styles.menuRow}>
                        <td colSpan={columns} className={styles.menuCell}>
                          <ul id={menuId} role="menu" aria-label={moreForWords(row.name)} className={table.menu}>
                            {links.map((item) => (
                              <MenuLine key={item.label} item={item} />
                            ))}
                            {roles ? (
                              <RoleMenuItems
                                roles={roles}
                                person={row}
                                itemClassName={`${table.menuItem} ${styles.menuButton}`}
                                noteClassName={`${table.menuItem} ${table.menuNote}`}
                                onPick={(action) => {
                                  setAsking({ action, row });
                                  setOpenUid(null);
                                }}
                              />
                            ) : null}
                          </ul>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
              {drawn.length === 0 ? (
                <tr>
                  <td colSpan={columns} className={`${styles.td} ${styles.empty}`}>
                    {LIST_WORDS.nobody}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <div className={table.foot}>
          <p className={table.showing} role="status">
            {showingWords(drawn.length, matching.length)}
          </p>
          {drawn.length < matching.length ? (
            <button type="button" className={table.showMore} disabled={!live} onClick={() => setShown((was) => was + PAGE_SIZE)}>
              {SHOW_MORE}
            </button>
          ) : null}
        </div>
      </section>
      {roles && asking ? (
        <RoleDialog
          termId={view.roundId}
          intakeId={view.programmeId}
          roles={roles}
          person={asking.row}
          action={asking.action}
          onClose={() => setAsking(null)}
          onSaid={setSaid}
        />
      ) : null}
      {flags && forNextTime && flagged ? (
        <p className={table.sentence} role="status">
          {flagged}
        </p>
      ) : null}
      {flags && forNextTime && chosenRows.length > 0 ? (
        <ForNextTimeBar
          roundId={view.roundId}
          programmeId={view.programmeId}
          chosen={chosenRows}
          onClear={() => setChosen([])}
          onFlagged={(added, notAdded) => {
            setChosen([]);
            setFlagged(flaggedWords(added, notAdded));
            void adminFlags.draw();
          }}
          onStopped={(done) => {
            setChosen((was) => was.filter((uid) => !done.includes(uid)));
            setFlagged(null);
            void adminFlags.draw();
          }}
        />
      ) : null}
    </div>
  );
}
