"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import Chip from "@/components/ui/Chip";
import InitialsChip from "@/components/ui/InitialsChip";
import { SearchInput } from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import { useHydrated } from "@/hooks/useHydrated";
import type { OfferPill, OffersView } from "@/lib/applications/intakes/decide/offers";
import { OFFER_COLUMNS, OFFERS_PAGE_SIZE, OFFERS_WORDS, showingOffers, type OfferColumn } from "@/lib/applications/intakes/decide/offersWords";
import { NOTHING_CHOSEN, offerRowShows, type OffersChosen } from "./offersFilter";
import OffersNeedsYou from "./OffersNeedsYou";
import styles from "./offers.module.css";

/**
 * AN INTAKE'S OFFERS, drawn from what the server worked out
 * (`loadOffersView`): Needs you above the table, with its buttons and their
 * dialogs (`OffersNeedsYou`), the head's sentence, "Find a person", a filter
 * for each of the four pills, the table in the order "what needs you first",
 * "Show more", and the waiting list under it.
 *
 * Everything here is the server's: each row's words, each pill's tone and
 * line, each filter's states. The browser only chooses which rows to draw: by
 * the four filters and by name. Needs you's buttons press the deciding
 * routes; a name and the waiting list's two buttons open the person's
 * application, where the decide panel and the interview dialog are.
 *
 * Until the page is live the filters and "Show more" are drawn and not
 * pressable, since nothing would be listening; a name typed into the search
 * before then is kept, and read when the page comes alive.
 *
 * Its controls are the kit's: the search box (`SearchInput`), the filters
 * (`Select`) and "Show more" (`Button`).
 *
 * ON A PHONE the table is drawn a card a row: the person and the line under
 * their name, then the four pills, each said with its column's name, so
 * nothing is behind a sideways scroll. Each name is a 44px target. The
 * filters scroll inside their own row. The page never scrolls sideways.
 */

/** One pill and the line under it, with its column's name for a screen reader (and shown on a phone). */
function PillCell({ pill, column }: { pill: OfferPill; column: string }) {
  return (
    <td className={styles.td}>
      <span className={styles.cellWord}>{column}</span>
      <span className={styles.stack}>
        <Chip tone={pill.tone} size="sm">
          {pill.label}
        </Chip>
        {pill.lead ? <span className={`${styles.line} ${styles.lineStrong}`}>{pill.lead}</span> : null}
        {pill.line ? <span className={pill.strong ? `${styles.line} ${styles.lineStrong}` : styles.line}>{pill.line}</span> : null}
        {pill.sub ? <span className={styles.line}>{pill.sub}</span> : null}
      </span>
    </td>
  );
}

export default function OffersScreen({ view }: { view: OffersView }) {
  const live = useHydrated();
  const [chosen, setChosen] = useState<OffersChosen>(NOTHING_CHOSEN);
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(OFFERS_PAGE_SIZE);
  const searchBox = useRef<HTMLInputElement>(null);

  // A name typed before the page came alive is kept, and read now.
  useEffect(() => {
    const typed = searchBox.current?.value ?? "";
    if (typed) setSearch(typed);
  }, []);

  const matching = view.rows.filter((row) => offerRowShows(row, chosen, search));
  const drawn = matching.slice(0, shown);
  const choose = (key: OfferColumn, value: string) => {
    setChosen((was) => ({ ...was, [key]: value }));
    setShown(OFFERS_PAGE_SIZE);
  };

  return (
    <div className={styles.page}>
      <OffersNeedsYou chase={view.chase} api={view.api} />
      <section className={styles.card} aria-labelledby="offers-title">
        <div className={styles.head}>
          <div className={styles.headText}>
            <h2 id="offers-title" className={styles.title}>
              {OFFERS_WORDS.title}
            </h2>
            <p className={styles.sentence}>{view.head}</p>
          </div>
          <SearchInput
            ref={searchBox}
            label={OFFERS_WORDS.find}
            className={styles.search}
            maxLength={200}
            onInput={(event) => {
              setSearch(event.currentTarget.value);
              setShown(OFFERS_PAGE_SIZE);
            }}
          />
        </div>

        <div className={styles.filters} role="group" aria-label={OFFERS_WORDS.filters}>
          {view.filters.map((filter) => (
            <label key={filter.key} className={styles.filter}>
              <span className={styles.filterLabel}>{filter.label}</span>
              <Select className={styles.filterSelect} value={chosen[filter.key]} disabled={!live} onChange={(event) => choose(filter.key, event.target.value)}>
                <option value="">{OFFERS_WORDS.any}</option>
                {filter.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </label>
          ))}
        </div>

        <div className={styles.scroll}>
          <table className={styles.table}>
            <caption className={styles.srOnly}>{OFFERS_WORDS.title}</caption>
            <thead>
              <tr>
                <th scope="col" className={`${styles.th} ${styles.colName}`}>
                  {OFFERS_WORDS.name}
                </th>
                {OFFER_COLUMNS.map((column) => (
                  <th key={column.key} scope="col" className={styles.th}>
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {drawn.map((row) => (
                <tr key={row.uid} className={styles.row}>
                  <td className={`${styles.td} ${styles.cellPerson}`}>
                    <div className={styles.person}>
                      <InitialsChip name={row.name} uid={row.uid} size="md" />
                      <div className={styles.personText}>
                        <Link href={row.href} className={styles.name}>
                          {row.name || "No name"}
                        </Link>
                        <span className={styles.nameLine}>{row.line}</span>
                        {/* Where a marker about the person will sit, beside the line under the name: nothing is drawn yet. */}
                      </div>
                    </div>
                  </td>
                  {OFFER_COLUMNS.map((column) => (
                    <PillCell key={column.key} pill={row.pills[column.key]} column={column.label} />
                  ))}
                </tr>
              ))}
              {drawn.length === 0 ? (
                <tr>
                  <td colSpan={1 + OFFER_COLUMNS.length} className={`${styles.td} ${styles.empty}`}>
                    {view.rows.length === 0 ? OFFERS_WORDS.nobody : OFFERS_WORDS.noMatch}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <div className={styles.foot}>
          <p className={styles.showing} role="status">
            {showingOffers(drawn.length, matching.length)} {OFFERS_WORDS.never}
          </p>
          {drawn.length < matching.length ? (
            <Button type="button" variant="ghost" disabled={!live} onClick={() => setShown((was) => was + OFFERS_PAGE_SIZE)}>
              {OFFERS_WORDS.showMore}
            </Button>
          ) : null}
        </div>
      </section>

      <section className={styles.card} aria-labelledby="waiting-list-title">
        <h2 id="waiting-list-title" className={styles.title}>
          {OFFERS_WORDS.waitingTitle} <Chip size="sm">{String(view.waiting.length)}</Chip>
        </h2>
        {view.waiting.length === 0 ? (
          <p className={styles.sentence}>{OFFERS_WORDS.waitingNobody}</p>
        ) : (
          <>
            <p className={styles.sentence}>{OFFERS_WORDS.waitingLede}</p>
            <ol className={styles.waitingList}>
              {view.waiting.map((row) => (
                <li key={row.uid} className={styles.waitingRow}>
                  <span className={styles.position} aria-hidden="true">
                    {row.position}
                  </span>
                  <InitialsChip name={row.name} uid={row.uid} size="md" />
                  <div className={styles.personText}>
                    <span className={styles.waitingName}>{row.name || "No name"}</span>
                    <span className={styles.nameLine}>{row.read}</span>
                  </div>
                  <div className={styles.waitingActions}>
                    <Link href={row.href} className={styles.action}>
                      {OFFERS_WORDS.inviteToInterview}
                      <span className={styles.srOnly}>{`: ${row.name}`}</span>
                    </Link>
                    <Link href={row.href} className={styles.action}>
                      {OFFERS_WORDS.offerAPlace}
                      <span className={styles.srOnly}>{`: ${row.name}`}</span>
                    </Link>
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </div>
  );
}
