"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Chip from "@/components/ui/Chip";
import InitialsChip from "@/components/ui/InitialsChip";
import Notice from "@/components/ui/Notice";
import PageHead from "@/components/ui/PageHead";
import ResponsiveSelect from "@/components/ui/ResponsiveSelect";
import { downloadCSV, toCSV } from "@/lib/csv";
import { AdminLoadingBar, AdminSearch } from "./adminList";
import {
  useSubscriptions,
  type SubscriptionRow,
  type SubscriptionDisplayStatus,
} from "./useSubscriptions";
import { useVerifiedEmails } from "./useVerifiedEmails";
import {
  useSubscriptionEvents,
  type SubscriptionEventEntry,
} from "./useSubscriptionEvents";
import styles from "./SubscriptionsTable.module.css";

type ChannelFilter = "all" | string;
type StatusFilter = "all" | SubscriptionDisplayStatus;
type AudienceFilter = "all" | "user" | "guest";

const PAGE_SIZE = 30;

/** How many people the "Find someone" card lists before it says to keep typing. */
const FIND_LIMIT = 6;

const STATUS_LABEL: Record<SubscriptionDisplayStatus, string> = {
  subscribed: "Subscribed",
  unsubscribed: "Unsubscribed",
  pending: "Pending",
  lapsed: "Lapsed",
};

const EVENT_LABEL: Record<SubscriptionEventEntry["type"], string> = {
  created: "Created",
  confirmed: "Confirmed",
  subscribed: "Subscribed",
  unsubscribed: "Unsubscribed",
};

/** Shared empty array so cells with no events don't churn a new ref. */
const NO_EVENTS: SubscriptionEventEntry[] = [];

/** Per-cell history shows this many events before the "Show all" toggle. */
const EVENT_PREVIEW_COUNT = 5;

function eventTypeClass(type: SubscriptionEventEntry["type"]): string {
  if (type === "confirmed") return styles.eventTypeConfirmed;
  if (type === "subscribed") return styles.eventTypeSubscribed;
  if (type === "unsubscribed") return styles.eventTypeUnsubscribed;
  return styles.eventTypeCreated;
}

/** Newsletter first, events second, anything else after, alphabetic. */
const channelRank = (c: string) =>
  c === "newsletter" ? 0 : c === "events" ? 1 : 2;

function titleCase(s: string): string {
  return s.length ? s[0].toUpperCase() + s.slice(1) : s;
}

function formatDate(d: Date | null): string {
  if (!d) return "Not set";
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function rowsToCSV(rows: SubscriptionRow[]): string {
  return toCSV(
    [
      "name",
      "email",
      "channel",
      "audience",
      "audienceId",
      "status",
      "confirmed",
      "subscribed",
      "source",
      "createdAt",
      "confirmedAt",
      "subscribedAt",
      "unsubscribedAt",
    ],
    rows.map((r) => [
      r.name,
      r.email,
      r.channel,
      r.audience,
      r.audienceId,
      r.displayStatus,
      r.confirmed,
      r.subscribed,
      r.source,
      r.createdAt?.toISOString() ?? "",
      r.confirmedAt?.toISOString() ?? "",
      r.subscribedAt?.toISOString() ?? "",
      r.unsubscribedAt?.toISOString() ?? "",
    ]),
  );
}

async function setRowSubscribed(id: string, subscribed: boolean): Promise<void> {
  const res = await fetch(`/api/admin/subscriptions/${id}/set-status`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ subscribed }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Set-subscribed failed (${res.status})`);
  }
}

async function deleteRow(id: string): Promise<void> {
  const res = await fetch(`/api/admin/subscriptions/${id}`, { method: "DELETE" });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Delete failed (${res.status})`);
  }
}

type BackfillResult = {
  ok: true;
  usersScanned: number;
  usersWithNoEmail: number;
  memberRowsWritten: number;
  legacyRowsMigrated: number;
};

async function runBackfill(): Promise<BackfillResult> {
  const res = await fetch("/api/admin/backfill-subscriptions", { method: "POST" });
  const body = (await res.json().catch(() => null)) as BackfillResult | { error: string } | null;
  if (!res.ok || !body || "error" in body) {
    const msg =
      (body && "error" in body && body.error) || `Backfill failed (${res.status})`;
    throw new Error(msg);
  }
  return body;
}

/**
 * One recipient = one collapsed row. Members are grouped by their uid
 * (so multi-email members collapse to a single row), guests are grouped
 * by email (a guest is identified by their address). Within each group
 * the per-(email, channel) rows form a matrix the expanded view renders.
 */
type Recipient = {
  key: string;
  audience: "user" | "guest";
  audienceId: string;
  name: string;
  emails: string[];
  /** True iff at least one row for that email is confirmed. */
  emailConfirmed: Record<string, boolean>;
  /** [email][channel] -> row */
  cells: Record<string, Record<string, SubscriptionRow>>;
  /** Distinct channels seen across the group's rows. */
  channels: string[];
};

function groupRows(rows: SubscriptionRow[]): Recipient[] {
  const map = new Map<string, Recipient>();
  for (const r of rows) {
    const key = r.audience === "user" ? `u:${r.audienceId}` : `g:${r.email}`;
    let group = map.get(key);
    if (!group) {
      group = {
        key,
        audience: r.audience,
        audienceId: r.audienceId,
        name: r.name,
        emails: [],
        emailConfirmed: {},
        cells: {},
        channels: [],
      };
      map.set(key, group);
    }
    if (!group.name && r.name) group.name = r.name;
    if (!group.emails.includes(r.email)) group.emails.push(r.email);
    if (r.confirmed) group.emailConfirmed[r.email] = true;
    else if (group.emailConfirmed[r.email] === undefined) {
      group.emailConfirmed[r.email] = false;
    }
    if (!group.channels.includes(r.channel)) group.channels.push(r.channel);
    if (!group.cells[r.email]) group.cells[r.email] = {};
    group.cells[r.email][r.channel] = r;
  }
  for (const g of map.values()) {
    g.channels.sort((a, b) => {
      const ord = channelRank(a) - channelRank(b);
      return ord !== 0 ? ord : a.localeCompare(b);
    });
    g.emails.sort();
  }
  return Array.from(map.values());
}

/**
 * Emails on a recipient that are no longer valid: a member row whose
 * email is not in the owning user's current verified-email set, or any
 * member row whose owning user doc is gone. Guests are never stale (a
 * guest IS their email). Returns an empty set until the verified-email
 * index has loaded, so nothing is wrongly flagged mid-load.
 */
function getStaleEmails(
  recipient: Recipient,
  verifiedByUid: Map<string, Set<string>>,
  verifiedLoaded: boolean,
): Set<string> {
  const stale = new Set<string>();
  if (!verifiedLoaded || recipient.audience !== "user") return stale;
  const verified = verifiedByUid.get(recipient.audienceId);
  for (const email of recipient.emails) {
    if (!verified || !verified.has(email)) stale.add(email);
  }
  return stale;
}

function recipientHasMatchingCell(
  recipient: Recipient,
  channelFilter: ChannelFilter,
  statusFilter: StatusFilter,
  audienceFilter: AudienceFilter,
  needle: string,
): boolean {
  if (audienceFilter !== "all" && recipient.audience !== audienceFilter) return false;
  if (
    needle &&
    !recipient.name.toLowerCase().includes(needle) &&
    !recipient.emails.some((e) => e.toLowerCase().includes(needle))
  ) {
    return false;
  }
  if (channelFilter === "all" && statusFilter === "all") return true;
  for (const email of recipient.emails) {
    for (const channel of recipient.channels) {
      const cell = recipient.cells[email]?.[channel];
      if (!cell) continue;
      if (channelFilter !== "all" && cell.channel !== channelFilter) continue;
      if (statusFilter !== "all" && cell.displayStatus !== statusFilter) continue;
      return true;
    }
  }
  return false;
}

function cellMatchesActiveFilters(
  cell: SubscriptionRow,
  channelFilter: ChannelFilter,
  statusFilter: StatusFilter,
): boolean {
  if (channelFilter === "all" && statusFilter === "all") return false;
  if (channelFilter !== "all" && cell.channel !== channelFilter) return false;
  if (statusFilter !== "all" && cell.displayStatus !== statusFilter) return false;
  return true;
}

/**
 * Aggregate cell statuses across a recipient's emails on one channel.
 * Returns the dominant state for the closed-row pill.
 */
function rollupChannelState(
  recipient: Recipient,
  channel: string,
): {
  state: "subscribed" | "pending" | "unsubscribed" | "none";
  numerator: number;
  denominator: number;
} {
  let subscribed = 0;
  let pending = 0;
  let total = 0;
  for (const email of recipient.emails) {
    const cell = recipient.cells[email]?.[channel];
    if (!cell) continue;
    total += 1;
    if (cell.displayStatus === "subscribed") subscribed += 1;
    else if (cell.displayStatus === "pending") pending += 1;
  }
  if (total === 0) return { state: "none", numerator: 0, denominator: 0 };
  if (subscribed > 0) return { state: "subscribed", numerator: subscribed, denominator: total };
  if (pending > 0) return { state: "pending", numerator: pending, denominator: total };
  return { state: "unsubscribed", numerator: 0, denominator: total };
}

function pillTitle(
  channel: string,
  roll: ReturnType<typeof rollupChannelState>,
): string {
  if (roll.state === "none") return `${channel}: no rows on file`;
  if (roll.state === "subscribed")
    return `${channel}: ${roll.numerator} of ${roll.denominator} address(es) subscribed`;
  if (roll.state === "pending")
    return `${channel}: ${roll.numerator} of ${roll.denominator} pending confirmation`;
  return `${channel}: unsubscribed on all ${roll.denominator} address(es)`;
}

export default function SubscriptionsTable() {
  const { rows, loading, refreshing, error, reload } = useSubscriptions();
  const { verifiedByUid, verifiedLoaded } = useVerifiedEmails();
  const { eventsBySubId } = useSubscriptionEvents();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pinnedAudienceId = searchParams?.get("audienceId") ?? null;

  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [audienceFilter, setAudienceFilter] = useState<AudienceFilter>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  /** The recipient whose every row is being unsubscribed, at their request. */
  const [stoppingKey, setStoppingKey] = useState<string | null>(null);
  /** Whether the table of every row is open. `null` until somebody chooses:
   *  it then follows the address, open when the page was opened on one person. */
  const [showAllChoice, setShowAllChoice] = useState<boolean | null>(null);
  const everyRowId = useId();
  /** `${recipientKey}::${email}` while that stale column is being removed. */
  const [deletingEmail, setDeletingEmail] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [backfillState, setBackfillState] = useState<
    | { kind: "idle" }
    | { kind: "running" }
    | { kind: "done"; result: BackfillResult }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  const recipients = useMemo(() => groupRows(rows), [rows]);

  // Channel columns: every distinct channel across all rows, ordered.
  const channelColumns = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) set.add(r.channel);
    return Array.from(set).sort((a, b) => {
      const ord = channelRank(a) - channelRank(b);
      return ord !== 0 ? ord : a.localeCompare(b);
    });
  }, [rows]);

  // Stale email set per recipient, recomputed when rows or the verified
  // index change.
  const staleByKey = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const r of recipients) {
      m.set(r.key, getStaleEmails(r, verifiedByUid, verifiedLoaded));
    }
    return m;
  }, [recipients, verifiedByUid, verifiedLoaded]);

  // Auto-expand the pinned recipient (deep-link from the members tab). Run
  // during render once the pinned row appears in the loaded data, with a
  // guard so it fires only once per pin - the user can still collapse it
  // afterwards. Avoids a synchronous setState inside an effect.
  const [autoExpandedPin, setAutoExpandedPin] = useState<string | null>(null);
  if (pinnedAudienceId && pinnedAudienceId !== autoExpandedPin) {
    const target = recipients.find(
      (r) => r.audience === "user" && r.audienceId === pinnedAudienceId,
    );
    if (target) {
      setAutoExpandedPin(pinnedAudienceId);
      setExpanded((prev) => {
        if (prev.has(target.key)) return prev;
        const next = new Set(prev);
        next.add(target.key);
        return next;
      });
    }
  }

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return recipients.filter((r) => {
      if (pinnedAudienceId) {
        if (r.audience !== "user" || r.audienceId !== pinnedAudienceId) return false;
      }
      return recipientHasMatchingCell(
        r,
        channelFilter,
        statusFilter,
        audienceFilter,
        needle,
      );
    });
  }, [recipients, channelFilter, statusFilter, audienceFilter, search, pinnedAudienceId]);

  const onSearch = (v: string) => {
    setSearch(v);
    setPage(0);
  };
  const onChannel = (v: ChannelFilter) => {
    setChannelFilter(v);
    setPage(0);
  };
  const onStatus = (v: StatusFilter) => {
    setStatusFilter(v);
    setPage(0);
  };
  const onAudience = (v: AudienceFilter) => {
    setAudienceFilter(v);
    setPage(0);
  };

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageStart = safePage * PAGE_SIZE;
  const pageRecipients = filtered.slice(pageStart, pageStart + PAGE_SIZE);

  const counts = useMemo(() => {
    let subscribed = 0;
    let unsubscribed = 0;
    let pending = 0;
    let lapsed = 0;
    let guests = 0;
    let members = 0;
    for (const r of rows) {
      if (r.displayStatus === "subscribed") subscribed += 1;
      else if (r.displayStatus === "unsubscribed") unsubscribed += 1;
      else if (r.displayStatus === "pending") pending += 1;
      else lapsed += 1;
      if (r.audience === "user") members += 1;
      else guests += 1;
    }
    let stale = 0;
    for (const r of recipients) {
      const staleEmails = staleByKey.get(r.key);
      if (!staleEmails) continue;
      for (const email of staleEmails) {
        stale += Object.keys(r.cells[email] ?? {}).length;
      }
    }
    return { subscribed, unsubscribed, pending, lapsed, guests, members, stale };
  }, [rows, recipients, staleByKey]);

  // The four numbers at the top of the page. Each counts ADDRESSES, never rows:
  // one address on two lists is one person's inbox, and a row count would say
  // two.
  const reach = useMemo(() => {
    const all = new Set<string>();
    const noAccount = new Set<string>();
    const newsletter = new Set<string>();
    const events = new Set<string>();
    const unconfirmed = new Set<string>();
    for (const r of rows) {
      all.add(r.email);
      if (r.audience === "guest") noAccount.add(r.email);
      if (r.displayStatus === "subscribed" && r.channel === "newsletter") newsletter.add(r.email);
      if (r.displayStatus === "subscribed" && r.channel === "events") events.add(r.email);
      if (r.displayStatus === "pending") unconfirmed.add(r.email);
    }
    return {
      addresses: all.size,
      noAccount: noAccount.size,
      newsletter: newsletter.size,
      events: events.size,
      unconfirmed: unconfirmed.size,
    };
  }, [rows]);

  function clearPin() {
    router.replace("/admin/subscriptions");
  }

  function toggleExpand(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function onDownload() {
    const stamp = new Date().toISOString().slice(0, 10);
    // CSV exports the underlying per-(email, channel) rows for the
    // recipients currently in view. Not the closed-row aggregate.
    const csvRows: SubscriptionRow[] = [];
    for (const recipient of filtered) {
      for (const email of recipient.emails) {
        const channelMap = recipient.cells[email] ?? {};
        for (const ch of recipient.channels) {
          const cell = channelMap[ch];
          if (cell) csvRows.push(cell);
        }
      }
    }
    downloadCSV(`naisi-subscriptions-${stamp}.csv`, rowsToCSV(csvRows));
  }

  async function onToggleSubscribed(cell: SubscriptionRow) {
    const next = !cell.subscribed;
    setBusyId(cell.id);
    setActionError(null);
    try {
      await setRowSubscribed(cell.id, next);
    } catch (err) {
      console.error(err);
      setActionError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  }

  /**
   * Somebody asked us to stop emailing them. Every row of theirs that is still
   * switched on is switched off, one call each to the same route the single
   * Unsubscribe button uses, so each one is written to the history under the
   * admin's name. Then the list is read again, so the card shows what is
   * stored and not what was hoped for.
   */
  async function onUnsubscribeOnRequest(recipient: Recipient) {
    const live = liveCells(recipient);
    if (live.length === 0) return;
    setStoppingKey(recipient.key);
    setActionError(null);
    try {
      for (const cell of live) await setRowSubscribed(cell.id, false);
    } catch (err) {
      console.error(err);
      setActionError(
        err instanceof Error
          ? `Not every list was switched off: ${err.message}`
          : "Not every list was switched off.",
      );
    } finally {
      await reload();
      setStoppingKey(null);
    }
  }

  async function onDeleteEmailRows(recipient: Recipient, email: string) {
    const ids = Object.values(recipient.cells[email] ?? {}).map((c) => c.id);
    if (ids.length === 0) return;
    const message =
      recipient.audience === "guest"
        ? `Delete this guest subscriber (${email})? Removes their ${ids.length} subscription row(s) and history. They can sign up again later.`
        : `Delete ${ids.length} stale subscription row(s) for ${email}? This removes the ghost column. It does not touch any live subscription.`;
    if (!window.confirm(message)) return;
    setDeletingEmail(`${recipient.key}::${email}`);
    setActionError(null);
    try {
      await Promise.all(ids.map((id) => deleteRow(id)));
    } catch (err) {
      console.error(err);
      setActionError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingEmail(null);
    }
  }

  async function onRunBackfill() {
    if (backfillState.kind === "running") return;
    if (
      !window.confirm(
        "Run subscription backfill? Two passes: writes a row per (verified email, channel) for every user, then migrates any legacy-shape rows. Idempotent, safe to re-run.",
      )
    ) {
      return;
    }
    setBackfillState({ kind: "running" });
    try {
      const result = await runBackfill();
      setBackfillState({ kind: "done", result });
    } catch (err) {
      console.error(err);
      setBackfillState({
        kind: "error",
        message: err instanceof Error ? err.message : "Backfill failed",
      });
    }
  }

  if (loading) {
    return (
      <>
        <PageHead
          crumb="People"
          title="Mailing list"
          description="Who gets which emails. People choose for themselves, so only change someone’s when they ask."
        />
        <Card padding="md">
          <AdminLoadingBar label="Loading the mailing list…" />
        </Card>
      </>
    );
  }
  if (error) {
    return (
      <>
        <PageHead
          crumb="People"
          title="Mailing list"
          description="Who gets which emails. People choose for themselves, so only change someone’s when they ask."
        />
        <Card padding="md">
          <p style={{ color: "var(--color-danger-text)" }}>
            Couldn&apos;t load the mailing list: {error.message}
          </p>
        </Card>
      </>
    );
  }

  // Header + every collapsed row share this template so columns line up.
  const gridTemplate = `minmax(11rem, 1.7fr) 6rem 7rem repeat(${channelColumns.length}, minmax(8rem, 1fr)) 2.75rem`;
  const tableMinWidth = `${11 + 6 + 7 + channelColumns.length * 8 + 2.75 + 3}rem`;

  const finding = search.trim() !== "";
  const showAll = showAllChoice ?? pinnedAudienceId !== null;
  const found = finding ? filtered.slice(0, FIND_LIMIT) : [];

  return (
    <>
      <PageHead
        crumb="People"
        title="Mailing list"
        description="Who gets which emails. People choose for themselves, so only change someone’s when they ask."
        meta={
          <span>
            {reach.addresses} {reach.addresses === 1 ? "address" : "addresses"}, including{" "}
            {reach.noAccount} {reach.noAccount === 1 ? "person" : "people"} without an account.
          </span>
        }
        actions={
          <Button
            variant="secondary"
            onClick={onDownload}
            title="The rows for whoever is in view below: everybody, or whoever the search and the filters have left"
            leading={<DownloadMark />}
          >
            Export CSV
          </Button>
        }
      />

      <div className={styles.reach}>
        <ReachCard
          count={reach.newsletter}
          label="get the newsletter"
          note="Members and people without an account"
        />
        <ReachCard
          count={reach.events}
          label="get event emails"
          note="An email when a new event goes up"
        />
        <ReachCard
          count={reach.unconfirmed}
          label={reach.unconfirmed === 1 ? "hasn’t confirmed" : "haven’t confirmed"}
          note="They haven’t clicked the link in our email yet"
        />
      </div>

      <section className={styles.find} aria-labelledby="mailing-find">
        <div>
          <h2 id="mailing-find" className={styles.findTitle}>
            Find someone
          </h2>
          <p className={styles.findNote}>For when someone asks you to stop emailing them.</p>
        </div>
        <AdminSearch
          id="sub-search"
          label="Search by name or email"
          className={styles.findSearch}
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />

        {finding && (
          <p className={styles.findCount} role="status">
            {filtered.length} {filtered.length === 1 ? "match" : "matches"}
            {filtered.length > FIND_LIMIT
              ? `. The first ${FIND_LIMIT} are here: keep typing, or open every row below.`
              : ""}
          </p>
        )}

        {found.map((r) => {
          const live = liveCells(r);
          const displayName = r.name || "No name on file";
          return (
            <div key={r.key} className={styles.person}>
              <InitialsChip name={r.name || r.emails[0] || "?"} uid={r.audienceId} size="lg" />
              <div className={styles.personText}>
                <span className={styles.personName}>{displayName}</span>
                <span className={styles.personSub}>
                  {r.emails.join(", ")} ·{" "}
                  {r.audience === "user" ? (
                    <Link href={`/admin/members/${encodeURIComponent(r.audienceId)}`}>
                      has an account
                    </Link>
                  ) : (
                    "no account"
                  )}
                </span>
              </div>
              <div className={styles.personLists}>
                {r.channels.map((ch) => {
                  const roll = rollupChannelState(r, ch);
                  if (roll.state === "subscribed") return <Chip key={ch}>{titleCase(ch)}</Chip>;
                  if (roll.state === "pending") {
                    return (
                      <Chip key={ch} tone="warning" title="They haven’t clicked the link in our email yet">
                        {titleCase(ch)}, not confirmed
                      </Chip>
                    );
                  }
                  return null;
                })}
                {live.length === 0 && <span className={styles.personSub}>Gets no emails from us</span>}
              </div>
              {live.length > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={stoppingKey !== null}
                  onClick={() => onUnsubscribeOnRequest(r)}
                >
                  {stoppingKey === r.key ? "Unsubscribing…" : "Unsubscribe on request"}
                </Button>
              )}
            </div>
          );
        })}

        <p className={styles.findNote}>
          “Unsubscribe on request” stops every email to that person, at each of their addresses,
          and the history under each row records that an admin did it.
        </p>
      </section>

      <Notice
        tone="info"
        role="note"
        actions={
          <Link href="/admin/deliverability" className={styles.noticeLink}>
            See Email delivery
          </Link>
        }
      >
        Addresses that bounced or marked us as spam are never emailed.
      </Notice>

      {actionError && (
        <Card padding="sm">
          <p role="alert" style={{ color: "var(--color-danger-text)", margin: 0 }}>
            {actionError}
          </p>
        </Card>
      )}

      <section className={styles.every}>
        <button
          type="button"
          className={styles.everyToggle}
          aria-expanded={showAll}
          aria-controls={everyRowId}
          onClick={() => setShowAllChoice(!showAll)}
        >
          <span className={styles.everyTitle}>{showAll ? "Hide every row" : "Show every row"}</span>
          <span className={styles.everyCount}>
            {reach.addresses} {reach.addresses === 1 ? "address" : "addresses"}
          </span>
          <svg
            className={showAll ? `${styles.everyChevron} ${styles.everyChevronOpen}` : styles.everyChevron}
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>

        <div id={everyRowId} className={styles.everyBody} hidden={!showAll}>
          <div className={styles.minis}>
            <Mini count={recipients.length} label={recipients.length === 1 ? "Person" : "People"} />
            <Mini count={counts.subscribed} label="Subscribed rows" />
            <Mini count={counts.pending} label="Pending rows" />
            <Mini count={counts.unsubscribed} label="Unsubscribed rows" />
            <Mini count={counts.lapsed} label="Lapsed rows" />
            <Mini count={counts.members} label="Member rows" />
            <Mini count={counts.guests} label="Guest rows" />
            <Mini count={counts.stale} label="Stale rows" warn={counts.stale > 0} />
          </div>

          <div className={styles.toolbar}>
            <div className={styles.filterField}>
              <label className={styles.filterLabel} htmlFor="sub-channel">
                List
              </label>
              <ResponsiveSelect
                id="sub-channel"
                value={channelFilter}
                onChange={onChannel}
                options={[
                  { value: "all", label: "Every list" },
                  ...channelColumns.map((c) => ({ value: c, label: titleCase(c) })),
                ]}
                ariaLabel="List"
              />
            </div>
            <div className={styles.filterField}>
              <label className={styles.filterLabel} htmlFor="sub-status">
                Status
              </label>
              <ResponsiveSelect<StatusFilter>
                id="sub-status"
                value={statusFilter}
                onChange={onStatus}
                options={[
                  { value: "all", label: "Any status" },
                  { value: "subscribed", label: "Subscribed" },
                  { value: "pending", label: "Pending" },
                  { value: "unsubscribed", label: "Unsubscribed" },
                  { value: "lapsed", label: "Lapsed" },
                ]}
                ariaLabel="Status"
              />
            </div>
            <div className={styles.filterField}>
              <label className={styles.filterLabel} htmlFor="sub-audience">
                Who
              </label>
              <ResponsiveSelect<AudienceFilter>
                id="sub-audience"
                value={audienceFilter}
                onChange={onAudience}
                options={[
                  { value: "all", label: "Everybody" },
                  { value: "user", label: "People with an account" },
                  { value: "guest", label: "People without one" },
                ]}
                ariaLabel="Who"
              />
            </div>
            <div className={styles.toolbarActions}>
              <Button
                size="sm"
                variant="ghost"
                onClick={onRunBackfill}
                disabled={backfillState.kind === "running"}
                title="Two-pass migration: writes a row per (verified email, channel) for every user, then converts any legacy-shape rows to the new schema. Idempotent."
              >
                {backfillState.kind === "running" ? "Running…" : "Run backfill"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={reload}
                disabled={refreshing}
                title="Read the list again (it does not update by itself)."
              >
                {refreshing ? "Refreshing…" : "Refresh"}
              </Button>
            </div>
          </div>

          {pinnedAudienceId && (
            <div className={styles.pinnedRow}>
              <span className={styles.pinnedFilter}>
                Showing one person
                <button
                  type="button"
                  className={styles.pinnedFilterClear}
                  onClick={clearPin}
                  aria-label="Show everybody"
                >
                  ×
                </button>
              </span>
            </div>
          )}

          {backfillState.kind === "done" && (
            <p className={styles.toolbarNote}>
              Backfill complete. Scanned {backfillState.result.usersScanned} user
              {backfillState.result.usersScanned === 1 ? "" : "s"}, wrote{" "}
              {backfillState.result.memberRowsWritten} member row
              {backfillState.result.memberRowsWritten === 1 ? "" : "s"}, migrated{" "}
              {backfillState.result.legacyRowsMigrated} legacy row
              {backfillState.result.legacyRowsMigrated === 1 ? "" : "s"}
              {backfillState.result.usersWithNoEmail > 0
                ? `, skipped ${backfillState.result.usersWithNoEmail} user(s) without email`
                : ""}
              .
            </p>
          )}
          {backfillState.kind === "error" && (
            <p className={`${styles.toolbarNote} ${styles.toolbarNoteError}`}>
              {backfillState.message}
            </p>
          )}

          {filtered.length === 0 ? (
            <p className={styles.muted}>Nobody matches the search and the filters.</p>
          ) : (
            <>
              <div className={styles.tableScroll}>
                <div className={styles.tableInner} style={{ minWidth: tableMinWidth }}>
                  <div
                    className={styles.tableHeader}
                    style={{ gridTemplateColumns: gridTemplate }}
                  >
                    <span>Person</span>
                    <span>Account</span>
                    <span>Addresses</span>
                    {channelColumns.map((c) => (
                      <span key={c}>{titleCase(c)}</span>
                    ))}
                    <span aria-hidden />
                  </div>
                  <div className={styles.recipientList}>
                    {pageRecipients.map((r) => (
                      <RecipientRow
                        key={r.key}
                        recipient={r}
                        expanded={expanded.has(r.key)}
                        onToggle={() => toggleExpand(r.key)}
                        channelColumns={channelColumns}
                        channelFilter={channelFilter}
                        statusFilter={statusFilter}
                        busyId={busyId}
                        onToggleSubscribed={onToggleSubscribed}
                        staleEmails={staleByKey.get(r.key) ?? new Set()}
                        deletingEmail={deletingEmail}
                        onDeleteEmailRows={onDeleteEmailRows}
                        gridTemplate={gridTemplate}
                        eventsBySubId={eventsBySubId}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className={styles.pagination}>
                <span className={styles.paginationInfo}>
                  {filtered.length} {filtered.length === 1 ? "person" : "people"} · Showing{" "}
                  {pageStart + 1} to {Math.min(pageStart + PAGE_SIZE, filtered.length)}
                </span>
                <div className={styles.paginationActions}>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={safePage === 0}
                    onClick={() => setPage(safePage - 1)}
                  >
                    Previous
                  </Button>
                  <span className={styles.muted}>
                    Page {safePage + 1} of {pageCount}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={safePage >= pageCount - 1}
                    onClick={() => setPage(safePage + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </>
  );
}

/** The rows of one person that still send them something: switched on,
 *  whether or not the address has been confirmed yet. */
function liveCells(recipient: Recipient): SubscriptionRow[] {
  const live: SubscriptionRow[] = [];
  for (const email of recipient.emails) {
    for (const cell of Object.values(recipient.cells[email] ?? {})) {
      if (cell.subscribed) live.push(cell);
    }
  }
  return live;
}

function ReachCard({ count, label, note }: { count: number; label: string; note: string }) {
  return (
    <div className={styles.reachCard}>
      <span className={styles.reachCount}>{count}</span>
      <span className={styles.reachLabel}>{label}</span>
      <span className={styles.reachNote}>{note}</span>
    </div>
  );
}

function DownloadMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />
    </svg>
  );
}

function Mini({
  count,
  label,
  warn,
}: {
  count: number;
  label: string;
  warn?: boolean;
}) {
  return (
    <div>
      <div
        className={`${styles.miniCount} ${warn ? styles.miniCountWarn : ""}`}
      >
        {count}
      </div>
      <div className={styles.miniLabel}>{label}</div>
    </div>
  );
}

function RecipientRow({
  recipient,
  expanded,
  onToggle,
  channelColumns,
  channelFilter,
  statusFilter,
  busyId,
  onToggleSubscribed,
  staleEmails,
  deletingEmail,
  onDeleteEmailRows,
  gridTemplate,
  eventsBySubId,
}: {
  recipient: Recipient;
  expanded: boolean;
  onToggle: () => void;
  channelColumns: string[];
  channelFilter: ChannelFilter;
  statusFilter: StatusFilter;
  busyId: string | null;
  onToggleSubscribed: (cell: SubscriptionRow) => void;
  staleEmails: Set<string>;
  deletingEmail: string | null;
  onDeleteEmailRows: (recipient: Recipient, email: string) => void;
  gridTemplate: string;
  eventsBySubId: Map<string, SubscriptionEventEntry[]>;
}) {
  const filtersActive = channelFilter !== "all" || statusFilter !== "all";
  const hasStale = staleEmails.size > 0;

  return (
    <div
      className={`${styles.recipient} ${expanded ? styles.recipientExpanded : ""} ${
        hasStale ? styles.recipientStale : ""
      }`}
    >
      <button
        type="button"
        className={styles.summaryButton}
        style={{ gridTemplateColumns: gridTemplate }}
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <span className={styles.cellName}>
          <span
            className={`${styles.recipientName} ${
              recipient.name ? "" : styles.recipientNameMuted
            }`}
          >
            {recipient.name || "No name on file"}
          </span>
          {hasStale && (
            <span className={styles.staleChip} title="Has a stale orphan row">
              stale
            </span>
          )}
        </span>

        <span className={styles.cellAudience}>
          <Badge tone={recipient.audience === "user" ? "accent" : "neutral"}>
            {recipient.audience === "user" ? "Account" : "No account"}
          </Badge>
        </span>

        <span className={styles.cellEmails}>
          {recipient.emails.length} email{recipient.emails.length === 1 ? "" : "s"}
          {hasStale && (
            <span className={styles.cellEmailsStale}>
              {staleEmails.size} stale
            </span>
          )}
        </span>

        {channelColumns.map((ch) => {
          const roll = rollupChannelState(recipient, ch);
          if (roll.state === "none") {
            return (
              <span key={ch} className={styles.cellChannelEmpty} title={`${ch}: no rows`}>
                ·
              </span>
            );
          }
          const matched =
            filtersActive &&
            (channelFilter === "all" || channelFilter === ch) &&
            (statusFilter === "all" ||
              statusFilter === roll.state ||
              (statusFilter === "lapsed" && roll.state === "unsubscribed"));
          // The kit's pill: the tone repeats the words, the symbol before them
          // is decoration, and the full state is its title.
          const stateTone =
            roll.state === "subscribed"
              ? "success"
              : roll.state === "pending"
                ? "warning"
                : "neutral";
          const symbol =
            roll.state === "subscribed"
              ? "✓"
              : roll.state === "pending"
                ? "•"
                : "✗";
          return (
            <span key={ch} className={styles.cellChannel}>
              <Chip
                tone={stateTone}
                icon={symbol}
                className={matched ? styles.channelMatched : undefined}
                title={pillTitle(ch, roll)}
              >
                {roll.denominator > 1
                  ? `${roll.numerator}/${roll.denominator}`
                  : STATUS_LABEL[roll.state]}
              </Chip>
            </span>
          );
        })}

        <span
          aria-hidden
          className={`${styles.chevron} ${expanded ? styles.chevronOpen : ""}`}
        >
          ▾
        </span>
      </button>

      <div className={`${styles.panel} ${expanded ? styles.panelOpen : ""}`}>
        <div className={styles.panelInner}>
          <div className={styles.panelBody}>
            <RecipientMatrix
              recipient={recipient}
              channelFilter={channelFilter}
              statusFilter={statusFilter}
              busyId={busyId}
              onToggleSubscribed={onToggleSubscribed}
              staleEmails={staleEmails}
              deletingEmail={deletingEmail}
              onDeleteEmailRows={onDeleteEmailRows}
              eventsBySubId={eventsBySubId}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function RecipientMatrix({
  recipient,
  channelFilter,
  statusFilter,
  busyId,
  onToggleSubscribed,
  staleEmails,
  deletingEmail,
  onDeleteEmailRows,
  eventsBySubId,
}: {
  recipient: Recipient;
  channelFilter: ChannelFilter;
  statusFilter: StatusFilter;
  busyId: string | null;
  onToggleSubscribed: (cell: SubscriptionRow) => void;
  staleEmails: Set<string>;
  deletingEmail: string | null;
  onDeleteEmailRows: (recipient: Recipient, email: string) => void;
  eventsBySubId: Map<string, SubscriptionEventEntry[]>;
}) {
  const gridStyle = {
    gridTemplateColumns: `minmax(7rem, max-content) repeat(${recipient.emails.length}, minmax(12rem, 1fr))`,
  };

  return (
    <div className={styles.matrixWrap}>
      <div className={styles.matrix} style={gridStyle}>
        <div />
        {recipient.emails.map((email) => (
          <EmailHeader
            key={email}
            recipient={recipient}
            email={email}
            stale={staleEmails.has(email)}
            deleting={deletingEmail === `${recipient.key}::${email}`}
            onDeleteEmailRows={onDeleteEmailRows}
          />
        ))}

        {recipient.channels.map((ch) => (
          <RecipientMatrixChannelRow
            key={ch}
            recipient={recipient}
            channel={ch}
            channelFilter={channelFilter}
            statusFilter={statusFilter}
            busyId={busyId}
            onToggleSubscribed={onToggleSubscribed}
            staleEmails={staleEmails}
            eventsBySubId={eventsBySubId}
          />
        ))}
      </div>

      <div className={styles.matrixStacked}>
        {recipient.emails.map((email) => {
          const stale = staleEmails.has(email);
          return (
            <div
              key={email}
              className={`${styles.matrixStackedEmail} ${
                stale ? styles.matrixStackedEmailStale : ""
              }`}
            >
              <div className={styles.matrixStackedEmailHeader}>
                <strong>{email}</strong>
                <span className={styles.muted}>
                  {recipient.emailConfirmed[email] ? "Verified" : "Not verified"}
                </span>
                {stale && (
                  <StaleHeaderNote
                    recipient={recipient}
                    email={email}
                    deleting={deletingEmail === `${recipient.key}::${email}`}
                    onDeleteEmailRows={onDeleteEmailRows}
                  />
                )}
                {recipient.audience === "guest" && (
                  <GuestDeleteButton
                    recipient={recipient}
                    email={email}
                    deleting={deletingEmail === `${recipient.key}::${email}`}
                    onDeleteEmailRows={onDeleteEmailRows}
                  />
                )}
              </div>
              {recipient.channels.map((ch) => {
                const cell = recipient.cells[email]?.[ch];
                const matched =
                  cell && cellMatchesActiveFilters(cell, channelFilter, statusFilter);
                return (
                  <div key={ch} className={styles.matrixStackedRow}>
                    <span className={styles.matrixStackedRowLabel}>
                    {titleCase(ch)}
                  </span>
                    {cell ? (
                      <CellContents
                        cell={cell}
                        matched={Boolean(matched)}
                        busy={busyId === cell.id}
                        events={eventsBySubId.get(cell.id) ?? NO_EVENTS}
                        onToggleSubscribed={onToggleSubscribed}
                      />
                    ) : (
                      <span className={styles.matrixCellMissing}>No row</span>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function GuestDeleteButton({
  recipient,
  email,
  deleting,
  onDeleteEmailRows,
}: {
  recipient: Recipient;
  email: string;
  deleting: boolean;
  onDeleteEmailRows: (recipient: Recipient, email: string) => void;
}) {
  return (
    <div className={styles.matrixHeaderAction}>
      <Button
        size="sm"
        variant="ghost"
        disabled={deleting}
        onClick={() => onDeleteEmailRows(recipient, email)}
      >
        {deleting ? "Deleting…" : "Delete subscriber"}
      </Button>
    </div>
  );
}

function EmailHeader({
  recipient,
  email,
  stale,
  deleting,
  onDeleteEmailRows,
}: {
  recipient: Recipient;
  email: string;
  stale: boolean;
  deleting: boolean;
  onDeleteEmailRows: (recipient: Recipient, email: string) => void;
}) {
  return (
    <div
      className={`${styles.matrixHeader} ${stale ? styles.matrixHeaderStale : ""}`}
    >
      <span className={styles.matrixHeaderEmail}>{email}</span>
      <span className={styles.matrixHeaderMeta}>
        {recipient.emailConfirmed[email] ? "Verified" : "Not verified"}
      </span>
      {stale && (
        <StaleHeaderNote
          recipient={recipient}
          email={email}
          deleting={deleting}
          onDeleteEmailRows={onDeleteEmailRows}
        />
      )}
      {recipient.audience === "guest" && (
        <GuestDeleteButton
          recipient={recipient}
          email={email}
          deleting={deleting}
          onDeleteEmailRows={onDeleteEmailRows}
        />
      )}
    </div>
  );
}

function StaleHeaderNote({
  recipient,
  email,
  deleting,
  onDeleteEmailRows,
}: {
  recipient: Recipient;
  email: string;
  deleting: boolean;
  onDeleteEmailRows: (recipient: Recipient, email: string) => void;
}) {
  return (
    <div className={styles.staleNote}>
      <span className={styles.staleNoteText}>
        Not a verified email for this account. This column is a ghost left
        behind by an email change.
      </span>
      <Button
        size="sm"
        variant="ghost"
        disabled={deleting}
        onClick={() => onDeleteEmailRows(recipient, email)}
      >
        {deleting ? "Removing…" : "Remove ghost column"}
      </Button>
    </div>
  );
}

function RecipientMatrixChannelRow({
  recipient,
  channel,
  channelFilter,
  statusFilter,
  busyId,
  onToggleSubscribed,
  staleEmails,
  eventsBySubId,
}: {
  recipient: Recipient;
  channel: string;
  channelFilter: ChannelFilter;
  statusFilter: StatusFilter;
  busyId: string | null;
  onToggleSubscribed: (cell: SubscriptionRow) => void;
  staleEmails: Set<string>;
  eventsBySubId: Map<string, SubscriptionEventEntry[]>;
}) {
  return (
    <>
      <div className={styles.matrixChannel}>{titleCase(channel)}</div>
      {recipient.emails.map((email) => {
        const cell = recipient.cells[email]?.[channel];
        const stale = staleEmails.has(email);
        if (!cell) {
          return (
            <div key={email} className={styles.matrixCellMissing}>
              No row
            </div>
          );
        }
        const matched = cellMatchesActiveFilters(cell, channelFilter, statusFilter);
        return (
          <div
            key={email}
            className={`${styles.matrixCell} ${matched ? styles.matrixCellMatched : ""} ${
              stale ? styles.matrixCellStale : ""
            }`}
          >
            <CellContents
              cell={cell}
              matched={matched}
              busy={busyId === cell.id}
              events={eventsBySubId.get(cell.id) ?? NO_EVENTS}
              onToggleSubscribed={onToggleSubscribed}
            />
          </div>
        );
      })}
    </>
  );
}

function CellContents({
  cell,
  matched,
  busy,
  events,
  onToggleSubscribed,
}: {
  cell: SubscriptionRow;
  matched: boolean;
  busy: boolean;
  events: SubscriptionEventEntry[];
  onToggleSubscribed: (cell: SubscriptionRow) => void;
}) {
  const [showAllEvents, setShowAllEvents] = useState(false);
  const hasMoreEvents = events.length > EVENT_PREVIEW_COUNT;
  // History is sorted oldest-first; the preview keeps the most recent few.
  const visibleEvents =
    showAllEvents || !hasMoreEvents
      ? events
      : events.slice(-EVENT_PREVIEW_COUNT);
  const tone =
    cell.displayStatus === "subscribed"
      ? "success"
      : cell.displayStatus === "pending"
        ? "warning"
        : "neutral";
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
        <Badge tone={tone}>{STATUS_LABEL[cell.displayStatus]}</Badge>
        {matched && <span className={styles.matchTag}>match</span>}
      </div>
      <div className={styles.matrixCellAudit}>
        <span>Source: {cell.source || "unknown"}</span>
        <span>Created: {formatDate(cell.createdAt)}</span>
        <span>Confirmed: {formatDate(cell.confirmedAt)}</span>
        <span>Subscribed: {formatDate(cell.subscribedAt)}</span>
        <span>Unsubscribed: {formatDate(cell.unsubscribedAt)}</span>
      </div>
      <Button
        size="sm"
        variant={cell.subscribed ? "ghost" : "primary"}
        disabled={busy}
        onClick={() => onToggleSubscribed(cell)}
      >
        {busy ? "…" : cell.subscribed ? "Unsubscribe" : "Re-subscribe"}
      </Button>
      {events.length > 0 && (
        <div className={styles.eventLog}>
          <span className={styles.eventLogTitle}>History</span>
          <div
            className={`${styles.eventLogList} ${
              showAllEvents ? styles.eventLogScroll : ""
            }`}
          >
            {visibleEvents.map((e) => (
              <div key={e.id} className={styles.eventLine}>
                <span
                  className={`${styles.eventType} ${eventTypeClass(e.type)}`}
                >
                  {EVENT_LABEL[e.type]}
                </span>
                <span className={styles.eventActor}>{e.actorLabel}</span>
                <span className={styles.eventAt}>{formatDate(e.at)}</span>
              </div>
            ))}
          </div>
          {hasMoreEvents && (
            <button
              type="button"
              className={styles.eventLogToggle}
              onClick={() => setShowAllEvents((s) => !s)}
            >
              {showAllEvents ? "Show fewer" : `Show all ${events.length}`}
            </button>
          )}
        </div>
      )}
    </>
  );
}
