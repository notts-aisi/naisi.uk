"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import Chip from "@/components/ui/Chip";
import InitialsChip from "@/components/ui/InitialsChip";
import { FlagColumnHeading, FlagMarkCell, FlagsProblem, usePeopleFlags } from "@/features/admin/flags/CourseFlags";
import { FLAG_COLUMN, FOR_NEXT_TIME, chooseWords, flaggedWords } from "@/features/admin/flags/courseFlagWords";
import ForNextTimeBar from "@/features/admin/flags/ForNextTime";
import { ADDED_BY_HAND } from "@/lib/applications/intakes/byHand/words";
import { useHydrated } from "@/hooks/useHydrated";
import { openedOn, rowMatches, rowMatchesSearch } from "@/lib/applications/people/filters";
import { rowMenuOf } from "@/lib/applications/people/rowMenu";
import { PEOPLE_FILTERS, type PeopleFilter, type PeopleView, type PersonRow } from "@/lib/applications/people/views";
import {
  COLUMNS,
  FILTERS_LABEL,
  NOBODY_HERE,
  NOT_IN_A_GROUP,
  PAGE_SIZE,
  SEARCH_LABEL,
  SEARCH_NAMES_LABEL,
  SHOW_MORE,
  TABLE_CAPTION,
  WHO_SEES,
  comingWords,
  filterLabelWords,
  freeWords,
  invitedUntilWords,
  moreForWords,
  showingWords,
  someoneLeftOf,
  statusWords,
} from "@/lib/applications/people/words";
import RowMenu from "./RowMenu";
import styles from "./ProgrammePeople.module.css";

/**
 * A PROGRAMME'S PEOPLE TAB, drawn from what the server
 * worked out (`loadProgrammePeople`): the filters with their counts, the
 * sentence, the search, the table and "Show more".
 *
 * Everything here is the server's: each row's words, each filter's count. The
 * browser only chooses which rows to draw, with the one function the server
 * counted with (`rowMatches`), so a filter's number is always the number of
 * rows it shows. The search narrows by name and degree line.
 *
 * BEFORE IT IS LIVE the filters, the search and the buttons are drawn and not
 * pressable, since nothing would be listening; the first twelve people are
 * on the page from the start. A word typed into the search before then is
 * kept: the box is uncontrolled, and is read when the page comes alive.
 *
 * ON A PHONE the table is drawn a card a row (the board is a laptop board):
 * the person and the More button side by side, then group, reply, when they
 * are free and status, each with its column's word, so nothing is behind a
 * sideways scroll.
 *
 * "More" offers what the viewer may already open about the person: their
 * application on this programme's review screen, and, for somebody holding a
 * place, People in groups, where they are put in a group or moved.
 *
 * AN INTAKE OF A PER-COURSE TERM (`view.perCourse`) is drawn with no "When
 * they’re free" column or filter, a search for names alone, and no line about
 * what a lead is shown: see `PeopleView.perCourse`.
 *
 * FOR AN ADMIN ALONE on an intake (`flags`, which the page hands nobody
 * else): a last column "Flag", each person's kinds as pills and nothing else,
 * read by its own POST once the table is drawn
 * (`@/features/admin/flags/CourseFlags`). For anybody else it is neither
 * drawn nor asked for.
 *
 * ONCE THE COURSE IS OVER (`flags.forNextTime`, by the run's own record, on
 * an intake and on a programme of a combined form alike): the column is "For
 * next time", each row but the admin's own gains a tick, and ticking anybody
 * brings the bar that flags them all at once (`ForNextTime.tsx`); the column
 * is read again after it. A combined form's course still running is handed
 * nothing, so its tab is exactly as it was.
 */

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={styles.searchIcon}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" />
    </svg>
  );
}

function InfoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={styles.whoIcon}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5M12 8v.5" />
    </svg>
  );
}

function TickIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={styles.tick}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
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

/** The Status cell: the chip, then the reason or the line under it, then the day. */
function StatusCell({ row }: { row: PersonRow }) {
  const { status } = row;
  const tone =
    status.kind === "gave-back" || status.kind === "left"
      ? styles.chipWarn
      : status.kind === "invited"
        ? styles.chipAccent
        : styles.chipPlain;
  const line =
    status.kind === "gave-back"
      ? status.reason
      : status.kind === "invited" && status.until
        ? invitedUntilWords(status.until)
        : null;
  const day = status.kind === "holding" ? null : status.on;
  return (
    <>
      <span className={`${styles.chip} ${tone}`}>{statusWords(status)}</span>
      {line && <span className={styles.statusLine}>{line}</span>}
      {day && <span className={styles.statusDay}>{day}</span>}
    </>
  );
}

export default function ProgrammePeople({
  view,
  person = null,
  flags,
}: {
  view: PeopleView;
  person?: string | null;
  /**
   * Handed by the page to an admin alone, where the tab draws the admins' flag column: whether the course is over
   * ("For next time", with ticks and the bar), and the admin's own uid, whose row takes no tick.
   */
  flags?: { forNextTime: boolean; self: string };
}) {
  const live = useHydrated();
  const adminFlags = usePeopleFlags(flags ? { roundId: view.roundId, programmeId: view.programmeId } : null);
  const forNextTime = flags?.forNextTime === true;
  /** The people ticked for "For next time", and what the last press did. */
  const [chosen, setChosen] = useState<string[]>([]);
  const [flagged, setFlagged] = useState<string | null>(null);
  const chosenRows = view.rows.filter((row) => chosen.includes(row.uid)).map((row) => ({ uid: row.uid, firstName: row.firstName }));
  const toggle = (uid: string) => setChosen((was) => (was.includes(uid) ? was.filter((each) => each !== uid) : [...was, uid]));
  // Opened on one person's row (`?person=`, from search): the filter, the search and the pages set so it is drawn.
  const [opened] = useState(() => openedOn(view.rows, person, PAGE_SIZE));
  const [filter, setFilter] = useState<PeopleFilter>(opened?.filter ?? "everyone");
  const [search, setSearch] = useState(opened?.search ?? "");
  const [shown, setShown] = useState(opened?.shown ?? PAGE_SIZE);
  /** The row whose More menu is open, and the button that opened it. */
  const [openUid, setOpenUid] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const menuRow = useRef<HTMLTableRowElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const menuIdBase = useId();

  // A word typed before the page came alive is kept, and read now.
  useEffect(() => {
    const typed = searchBox.current?.value ?? "";
    if (typed) setSearch(typed);
  }, []);

  // An open menu closes on Escape, giving focus back to its button, and on a
  // press anywhere outside it and its button.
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

  // An intake's week is not read for staff: no column and no filter for it.
  const asksFree = view.perCourse !== true;
  const filters = asksFree ? PEOPLE_FILTERS : PEOPLE_FILTERS.filter((each) => each !== "not-said-free");
  const columns = (asksFree ? 6 : 5) + (flags ? 1 : 0) + (forNextTime ? 1 : 0);
  const searchLabel = asksFree ? SEARCH_LABEL : SEARCH_NAMES_LABEL;
  const matching = view.rows.filter((row) => rowMatches(row, filter) && rowMatchesSearch(row, search));
  // "Gave their place back or left" once somebody under it left the run, as the sentence says them apart.
  const someoneLeft = someoneLeftOf(view.rows);
  const drawn = matching.slice(0, shown);

  const choose = (next: PeopleFilter) => {
    setFilter(next);
    setShown(PAGE_SIZE);
    setOpenUid(null);
  };

  return (
    <div className={styles.page}>
      <div role="group" aria-label={FILTERS_LABEL} className={styles.filters}>
        {filters.map((each) => {
          const pressed = filter === each;
          return (
            <button
              key={each}
              type="button"
              aria-pressed={pressed}
              disabled={!live}
              className={`${styles.filter} ${pressed ? styles.filterOn : ""}`}
              onClick={() => choose(each)}
            >
              {filterLabelWords(each, someoneLeft)}
              <span className={styles.filterCount}>{view.counts[each]}</span>
            </button>
          );
        })}
      </div>
      <p className={styles.sentence}>{view.sentence}</p>
      {view.confirm ? (
        <p className={view.confirm.overdue ? `${styles.sentence} ${styles.overdue}` : styles.sentence}>{view.confirm.sentence}</p>
      ) : null}

      <div className={styles.tools}>
        <label className={styles.search}>
          <span className={styles.srOnly}>{searchLabel}</span>
          <SearchIcon />
          <input
            ref={searchBox}
            type="search"
            className={styles.searchInput}
            placeholder={searchLabel}
            defaultValue={opened?.search ?? ""}
            onInput={(event) => {
              setSearch(event.currentTarget.value);
              setShown(PAGE_SIZE);
              setOpenUid(null);
            }}
          />
        </label>
        {asksFree ? (
          <p className={styles.who}>
            <InfoIcon />
            <span>{WHO_SEES}</span>
          </p>
        ) : null}
      </div>
      {flags && adminFlags.problem ? (
        <div className={styles.flagsProblem}>
          <FlagsProblem problem={adminFlags.problem} onRetry={() => void adminFlags.draw()} />
        </div>
      ) : null}

      <section className={styles.card} aria-label={TABLE_CAPTION}>
        <div className={styles.scroll}>
          <table className={styles.table}>
            <caption className={styles.srOnly}>{TABLE_CAPTION}</caption>
            <thead className={styles.thead}>
              <tr>
                {forNextTime ? (
                  <th scope="col" className={`${styles.th} ${styles.colTick}`}>
                    <span className={styles.srOnly}>Choose</span>
                  </th>
                ) : null}
                <th scope="col" className={`${styles.th} ${styles.colName}`}>
                  {COLUMNS.name}
                </th>
                <th scope="col" className={`${styles.th} ${styles.colGroup}`}>
                  {COLUMNS.group}
                </th>
                <th scope="col" className={`${styles.th} ${styles.colComing}`}>
                  {COLUMNS.coming}
                </th>
                {asksFree ? (
                  <th scope="col" className={`${styles.th} ${styles.colFree}`}>
                    {COLUMNS.free}
                  </th>
                ) : null}
                <th scope="col" className={`${styles.th} ${styles.colStatus}`}>
                  {COLUMNS.status}
                </th>
                {flags ? (
                  <th scope="col" className={`${styles.th} ${styles.colFlag}`}>
                    <FlagColumnHeading words={forNextTime ? FOR_NEXT_TIME : FLAG_COLUMN} />
                  </th>
                ) : null}
                <th scope="col" className={`${styles.th} ${styles.colMore}`}>
                  <span className={styles.srOnly}>{COLUMNS.more}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {drawn.map((row) => {
                const items = rowMenuOf(row);
                const open = openUid === row.uid;
                const menuId = `${menuIdBase}-${row.uid}`;
                return (
                  <Fragment key={row.uid}>
                    <tr className={`${styles.row} ${open ? styles.rowOpen : ""}`}>
                      {flags && forNextTime ? (
                        <td className={`${styles.td} ${styles.cellTick}`}>
                          {row.uid !== flags.self ? (
                            <label className={styles.tickBox}>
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
                      <td className={`${styles.td} ${styles.cellPerson}`}>
                        <div className={styles.person}>
                          <span className={styles.avatar}>
                            <InitialsChip name={row.name} uid={row.uid} size="lg" />
                          </span>
                          <div className={styles.personText}>
                            <div className={styles.name}>
                              <Link href={row.personHref} className={styles.nameLink}>
                                {row.name}
                              </Link>
                              {/* Put on the course by hand, with no application: the outline mark. */}
                              {row.addedByHand ? (
                                <>
                                  {" "}
                                  <Chip tone="outline" size="sm">
                                    {ADDED_BY_HAND}
                                  </Chip>
                                </>
                              ) : null}
                            </div>
                            {row.detail && <div className={styles.detail}>{row.detail}</div>}
                          </div>
                        </div>
                      </td>
                      <td className={`${styles.td} ${styles.cellGroup}`}>
                        <span className={styles.cellWord} aria-hidden="true">
                          {COLUMNS.group}
                        </span>
                        {row.group ? (
                          <span className={styles.group}>{row.group}</span>
                        ) : (
                          <span className={styles.muted}>{NOT_IN_A_GROUP}</span>
                        )}
                      </td>
                      <td className={`${styles.td} ${styles.cellComing}`}>
                        <span className={styles.cellWord} aria-hidden="true">
                          {COLUMNS.coming}
                        </span>
                        {row.coming.kind === "yes" ? (
                          <span className={styles.yes}>
                            <TickIcon />
                            {comingWords(row.coming)}
                          </span>
                        ) : (
                          <span className={styles.muted}>{comingWords(row.coming)}</span>
                        )}
                      </td>
                      {asksFree ? (
                        <td className={`${styles.td} ${styles.cellFree}`}>
                          <span className={styles.cellWord} aria-hidden="true">
                            {COLUMNS.free}
                          </span>
                          {row.free.kind === "not-said" ? (
                            <span className={`${styles.chip} ${styles.chipWarn}`}>{freeWords(row.free)}</span>
                          ) : (
                            <span className={row.free.kind === "fits" ? styles.free : styles.muted}>{freeWords(row.free)}</span>
                          )}
                        </td>
                      ) : null}
                      <td className={`${styles.td} ${styles.cellStatus}`}>
                        <span className={styles.cellWord} aria-hidden="true">
                          {COLUMNS.status}
                        </span>
                        <span className={styles.statusStack}>
                          <StatusCell row={row} />
                        </span>
                      </td>
                      {flags ? (
                        <td className={`${styles.td} ${styles.cellFlag}`}>
                          {adminFlags.marks?.has(row.uid) ? (
                            <span className={styles.cellWord} aria-hidden="true">
                              {forNextTime ? FOR_NEXT_TIME : FLAG_COLUMN}
                            </span>
                          ) : null}
                          <FlagMarkCell mark={adminFlags.marks?.get(row.uid)} />
                        </td>
                      ) : null}
                      <td className={`${styles.td} ${styles.cellMore}`}>
                        {items.length > 0 && (
                          <button
                            type="button"
                            className={`${styles.moreButton} ${open ? styles.moreButtonOpen : ""}`}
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
                        )}
                      </td>
                    </tr>
                    {open && (
                      // The menu opens in a row of its own under the person's,
                      // as the board draws it, so the card never clips it.
                      <tr ref={menuRow} className={styles.menuRow}>
                        <td colSpan={columns} className={styles.menuCell}>
                          <RowMenu id={menuId} label={moreForWords(row.name)} items={items} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {drawn.length === 0 && (
                <tr>
                  <td colSpan={columns} className={`${styles.td} ${styles.empty}`}>
                    {NOBODY_HERE}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className={styles.foot}>
          <p className={styles.showing} role="status">
            {showingWords(drawn.length, matching.length)}
          </p>
          {drawn.length < matching.length && (
            <button type="button" className={styles.showMore} disabled={!live} onClick={() => setShown((was) => was + PAGE_SIZE)}>
              {SHOW_MORE}
            </button>
          )}
        </div>
      </section>
      {flags && forNextTime && flagged ? (
        <p className={styles.sentence} role="status">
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
            // The column again, with the new flags: another recorded opening.
            void adminFlags.draw();
          }}
          onStopped={(done) => {
            // A press that stopped part way: those it dealt with are unticked, the rest stay ticked for a second press.
            setChosen((was) => was.filter((uid) => !done.includes(uid)));
            setFlagged(null);
            // The column again, with what was flagged before it stopped: another recorded opening.
            void adminFlags.draw();
          }}
        />
      ) : null}
    </div>
  );
}
