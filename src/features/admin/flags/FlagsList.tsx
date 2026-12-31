"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import AdminsOnly from "@/components/ui/AdminsOnly";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Chip from "@/components/ui/Chip";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import EmptyState from "@/components/ui/EmptyState";
import InitialsChip from "@/components/ui/InitialsChip";
import Notice from "@/components/ui/Notice";
import PageHead from "@/components/ui/PageHead";
import StaffNameText from "@/components/StaffNameText";
import {
  FLAG_KINDS,
  FLAG_KIND_WORDS,
  flagDayWords,
  flagToday,
  type FlagKind,
  type FlagListRow,
} from "@/lib/firestore/memberConductFlags";
import {
  AdminFilterPill,
  AdminListFooter,
  AdminLoadingBar,
  AdminPage,
  AdminSearch,
  AdminTable,
  useClientPagination,
} from "../adminList";
import { openList, removeFlag } from "./flagCalls";
import { FLAG_TONES } from "./flagTones";
import { recordFromFlags } from "./flagViews";
import styles from "./FlagsList.module.css";

/** A person's record, reached from this page: its crumb leads back here (`./flagViews.ts`, shared with the page's second view). */
export { recordFromFlags };

const dayOf = (iso: string | null) => (iso ? flagDayWords(flagToday(new Date(iso))) : "");

/**
 * THE FLAGS PAGE, under People, for admins: every flag, whose it is, its
 * kind, what it is about, who set it and when, and which are due a second
 * look. It never shows a reason: reading one means opening the person's
 * record, which is recorded.
 *
 * Drawing it is an opening of every record on it, recorded by the route
 * before it answers (`POST /api/admin/flags/open`): once each time the page
 * is drawn, and again on Refresh. The filters and the search work on what was
 * drawn and ask the server nothing.
 *
 * A flag on an account that has been deleted (left behind by a deletion that
 * failed part way) has no name and no record page: its row says the account
 * has been deleted, and offers the one thing left to do, removing it.
 *
 * `views`, when the page hands it, is drawn under the heading: the links to
 * the page's views. The list itself is the same with or without it.
 */
export default function FlagsList({ views }: { views?: ReactNode } = {}) {
  const [rows, setRows] = useState<FlagListRow[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [kind, setKind] = useState<FlagKind | "all">("all");
  const [dueOnly, setDueOnly] = useState(false);
  const [query, setQuery] = useState("");
  // One drawing per visit to the page: a development build runs an effect
  // twice, and each drawing is an opening of everybody on it.
  const drawn = useRef(false);
  // A flag on an account that has been deleted, being removed from here.
  const [removing, setRemoving] = useState<FlagListRow | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeProblem, setRemoveProblem] = useState<string | null>(null);

  async function draw(refresh: boolean) {
    if (refresh) setRefreshing(true);
    try {
      const answer = await openList();
      setRows(answer.rows);
      setProblem(null);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Could not open the list of flags.");
    } finally {
      if (refresh) setRefreshing(false);
    }
  }

  useEffect(() => {
    if (drawn.current) return;
    drawn.current = true;
    void draw(false);
  }, []);

  const counts = useMemo(() => {
    const out = { all: 0, due: 0, prioritise: 0, deprioritise: 0, record: 0 };
    for (const row of rows ?? []) {
      out.all += 1;
      out[row.kind] += 1;
      if (row.due) out.due += 1;
    }
    return out;
  }, [rows]);

  const shownRows = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("en-GB");
    return (rows ?? []).filter(
      (row) =>
        (kind === "all" || row.kind === kind) &&
        (!dueOnly || row.due) &&
        (!needle || `${row.name} ${row.goBy ?? ""}`.toLocaleLowerCase("en-GB").includes(needle)),
    );
  }, [rows, kind, dueOnly, query]);

  const { shown, hasMore, loadMore, total, shownCount } = useClientPagination(shownRows, 20);
  const firstDue = rows?.find((row) => row.due) ?? null;

  return (
    <AdminPage wide>
      <PageHead
        crumb="People"
        title="Flags"
        badges={<AdminsOnly />}
        description="Who to consider first next time, who to consider after others, and facts worth keeping."
      />
      {views}

      {problem && (
        <Card padding="md">
          <div className={styles.problemRow}>
            <p className={styles.problem} role="alert">
              {problem}
            </p>
            <Button variant="secondary" onClick={() => void draw(rows !== null)}>
              Try again
            </Button>
          </div>
        </Card>
      )}

      {rows === null && !problem && (
        <Card padding="md">
          <AdminLoadingBar label="Opening the flags…" />
        </Card>
      )}

      {rows !== null && counts.due > 0 && firstDue && (
        <Notice
          tone="warning"
          title={`${counts.due} ${counts.due === 1 ? "flag is" : "flags are"} due a second look.`}
          actions={
            <Link href={recordFromFlags(firstDue.uid)} className={styles.noticeLink}>
              Open the first
            </Link>
          }
        >
          Keep, change or remove each one on the person&apos;s record.
        </Notice>
      )}

      {rows !== null && rows.length === 0 && (
        <Card padding="md">
          <EmptyState size="card" title="No flags yet." body="A flag added on a person's record shows here, with who set it and when." />
        </Card>
      )}

      {rows !== null && rows.length > 0 && (
        <div className={styles.panel}>
          <div className={styles.toolbar}>
            <div className={styles.filters} role="group" aria-label="Which flags to show">
              <AdminFilterPill pressed={kind === "all"} onToggle={() => setKind("all")}>
                All <span className={styles.count}>{counts.all}</span>
              </AdminFilterPill>
              {FLAG_KINDS.map((each) => (
                <AdminFilterPill key={each} pressed={kind === each} onToggle={() => setKind(kind === each ? "all" : each)}>
                  {FLAG_KIND_WORDS[each]} <span className={styles.count}>{counts[each]}</span>
                </AdminFilterPill>
              ))}
              <span className={styles.divider} aria-hidden="true" />
              <AdminFilterPill pressed={dueOnly} onToggle={() => setDueOnly((on) => !on)}>
                Due a second look <span className={styles.count}>{counts.due}</span>
              </AdminFilterPill>
            </div>
            <AdminSearch label="Find a person" value={query} onChange={(e) => setQuery(e.target.value)} className={styles.search} />
          </div>

          <p className={styles.quiet}>To read a reason, open the person&apos;s record. Each opening is recorded.</p>

          {shownRows.length === 0 ? (
            <EmptyState size="card" title="No flags match." body="Choose All, or clear the search." />
          ) : (
            <AdminTable caption="Flags" minWidth="56rem" stackOnPhone>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "24%" }}>
                    Person
                  </th>
                  <th scope="col">Flag</th>
                  <th scope="col" style={{ width: "24%" }}>
                    About
                  </th>
                  <th scope="col">Set by</th>
                  <th scope="col">Set on</th>
                  <th scope="col">Look again on</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <tr key={`${row.uid}-${row.entryId}`}>
                    <td className={styles.personCell}>
                      {row.accountGone ? (
                        <div className={styles.gone}>
                          <span className={styles.goneWords}>This account has been deleted.</span>
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => {
                              setRemoveProblem(null);
                              setRemoving(row);
                            }}
                          >
                            Remove the flag
                          </Button>
                        </div>
                      ) : (
                        <div className={styles.person}>
                          <InitialsChip name={row.name} uid={row.uid} size="lg" />
                          <Link href={recordFromFlags(row.uid)} className={styles.name}>
                            <StaffNameText name={{ name: row.name, goBy: row.goBy, apart: null, note: null }} />
                          </Link>
                        </div>
                      )}
                    </td>
                    <td data-label="Flag">
                      <Chip tone={FLAG_TONES[row.kind]} size="sm">
                        {FLAG_KIND_WORDS[row.kind]}
                      </Chip>
                    </td>
                    <td data-label="About" className={styles.about}>
                      {row.about}
                    </td>
                    <td data-label="Set by">{row.setByName}</td>
                    <td data-label="Set on" className={styles.day}>
                      {dayOf(row.setAt)}
                    </td>
                    <td data-label="Look again on">
                      <div className={styles.lookAgain}>
                        <span className={styles.day}>{flagDayWords(row.lookAgainOn)}</span>
                        {row.due && (
                          <Chip tone="warning" size="sm">
                            Due now
                          </Chip>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </AdminTable>
          )}

          <p className={styles.quiet}>Those due a second look come first, then the newest.</p>
          <ConfirmDialog
            open={removing !== null}
            onClose={() => setRemoving(null)}
            title="Remove this flag?"
            body="The account it is about has been deleted, so this is the only place the flag can be removed."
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
              const row = removing;
              if (!row) return;
              setRemoveBusy(true);
              setRemoveProblem(null);
              removeFlag(row.uid, row.entryId)
                .then(() => {
                  close();
                  void draw(true);
                })
                .catch((err: unknown) => setRemoveProblem(err instanceof Error ? err.message : "Could not remove the flag."))
                .finally(() => setRemoveBusy(false));
            }}
          />
          <AdminListFooter
            shownCount={shownCount}
            total={total}
            hasMore={hasMore}
            onLoadMore={loadMore}
            onRefresh={() => void draw(true)}
            refreshing={refreshing}
            noun="flags"
            moreLabel="Show more"
          />
        </div>
      )}
    </AdminPage>
  );
}
