"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import Select from "@/components/ui/Select";
import { overlayEntryOnTop } from "@/hooks/useHistoryDismiss";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import { asksForSection, copyIntoWeek, copyLanded, copySectionsOf } from "@/lib/courses/weekEditor/copy";
import { editWeekPath } from "@/lib/courses/weekEditor/paths";
import { editorReducer, openEditor, saveBodyOf, type StoredWeek } from "@/lib/courses/weekEditor/store";
import { COPY_WORDS } from "@/lib/courses/weekEditor/words/moves";
import type { CopyPage } from "./WeekDrag";
import styles from "./copy.module.css";
import { useSendSave } from "./sendSave";

/**
 * "COPY TO ANOTHER WEEK": the course's other week, and (when it has sections
 * and the block may sit in one) the section; Copy saves the copy into THAT
 * week at once, through that week's own Save, the way Save saves this one.
 *
 *  - The other week is read through the editor's own read of it, when it is
 *    chosen and again when Copy is pressed, so the Save is sent with that
 *    week's mark as it is now; its lock is the Save's to keep (refused with
 *    the lock's own sentence while somebody else has the week open).
 *  - The copy is the block as this page holds it, typed and unsaved
 *    included, every id inside it new (`copy.ts`), at the end of the section
 *    chosen, or of the week. A week that cannot take it there is said so in
 *    words before anything is sent, for each reason that week's own Save
 *    would refuse it (`copyIntoWeek`). A week open to the people taking part
 *    (its read's `openToPeople`, the one answer, `weekOpensTo`, asked by the
 *    route as the page's Opens line asks it) says so above Copy, in the
 *    dialog's own words (`COPY_WORDS.liveThere`): that week's history offers
 *    to tell people about the copy's Save, its newest.
 *  - An answer that never came back (a request that failed, or a 5xx): that
 *    week is read again, and a copy already there is said to be there
 *    (`copyLanded`), never sent twice; where it cannot be read, Copy looks
 *    first the next time it is pressed for that week, whatever is copied to
 *    another week in between.
 *  - A Save that saved nothing says so: nothing was saved.
 *  - This week is untouched, its unsaved typing too: nothing here goes
 *    through this page's store.
 *  - Afterwards: where it was copied, and "Open week N", which asks first
 *    when anything here is unsaved (the page's own question).
 *
 * Nobody is emailed. Drawn only while asked for, from the block's menu.
 */

type OtherWeek = StoredWeek & { weekNumber: number; openToPeople: boolean; olderWay: boolean };
/** The last week read, by its id: a week chosen and not read yet is being read. */
type Read = { weekId: string; state: "failed" } | { weekId: string; state: "read"; week: OtherWeek };

/** The editor's read of another week, as this dialog needs it; null when it could not be read. */
function otherWeekOf(raw: unknown, weekNumber: number): OtherWeek | null {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (typeof body.title !== "string" || typeof body.summary !== "string" || typeof body.mark !== "string" || !Array.isArray(body.blocks)) return null;
  return { title: body.title, summary: body.summary, mark: body.mark, blocks: body.blocks as WeekBlock[], weekNumber, openToPeople: body.openToPeople === true, olderWay: body.olderWay === true };
}

export default function CopyToWeek({ block, page, onClose }: { block: WeekBlock; page: CopyPage; onClose: () => void }) {
  const router = useRouter();
  const ids = useId();
  const weeks = [...page.weeks].filter((week) => week.weekId !== page.weekId).sort((a, b) => a.weekNumber - b.weekNumber);
  const first = weeks.find((week) => week.weekNumber > page.weekNumber) ?? weeks[0] ?? null;
  const [weekId, setWeekId] = useState<string | null>(first?.weekId ?? null);
  const [read, setRead] = useState<Read | null>(null);
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState<{ weekId: string; words: string; open: string } | null>(null);
  // Each week a copy was sent to whose answer never came back, and which could not then be read: what it was sent
  // against, by that week's id. Kept for that week until Copy looks there again.
  const [unsure, setUnsure] = useState<Readonly<Record<string, { before: readonly WeekBlock[]; sectionId: string | null }>>>({});
  /** That week looked at again: nothing left unsure about it. */
  const looked = (other: string) => setUnsure(({ [other]: _gone, ...rest }) => rest);
  const send = useSendSave(page.runId, weekId ?? page.weekId);
  const chosen = weeks.find((week) => week.weekId === weekId) ?? null;

  /** The other week as it is now: the editor's own read of it. */
  const readWeek = async (course: string, other: string, weekNumber: number): Promise<OtherWeek | null> => {
    try {
      const res = await fetch(`/api/courses/runs/${encodeURIComponent(course)}/weeks/${encodeURIComponent(other)}/editor`, { cache: "no-store" });
      if (!res.ok) return null;
      return otherWeekOf(await res.json().catch(() => null), weekNumber);
    } catch {
      return null;
    }
  };

  // The week chosen is read once it is chosen, for its sections and whether it can hold the copy.
  const runId = page.runId;
  const chosenNumber = chosen?.weekNumber ?? null;
  useEffect(() => {
    if (!weekId || chosenNumber === null) return;
    let over = false;
    void readWeek(runId, weekId, chosenNumber).then((week) => {
      if (over) return;
      setRead(week ? { weekId, state: "read", week } : { weekId, state: "failed" });
      const sections = week ? copySectionsOf(week.blocks) : [];
      setSectionId(sections[0]?.id ?? null);
    });
    return () => {
      over = true;
    };
  }, [runId, weekId, chosenNumber]);

  const week = read?.weekId === weekId && read.state === "read" ? read.week : null;
  const sections = week ? copySectionsOf(week.blocks) : [];
  const asks = week ? asksForSection(week.blocks, block) : false;
  const where = asks ? sectionId : null;
  const tried = week ? copyIntoWeek(week, block, where) : null;
  const refusal = week && tried && !tried.ok ? COPY_WORDS.cannotHold(week.weekNumber, tried.why) : null;
  // Open to the people taking part: a copy appears for them the moment it is saved.
  const openToPeople = week !== null && week.openToPeople;

  /** Copied: where it went in that week, and the way there. */
  const copiedInto = (other: string, weekNumber: number, into: string | null, blocks: readonly WeekBlock[]) => {
    const number = copySectionsOf(blocks).find((section) => section.id === into)?.number ?? null;
    setCopied({ weekId: other, words: number !== null ? COPY_WORDS.copiedToSection(weekNumber, number) : COPY_WORDS.copiedToWeek(weekNumber), open: COPY_WORDS.open(weekNumber) });
  };

  const copyNow = async () => {
    if (!weekId || !chosen) return;
    setBusy(true);
    setProblem(null);
    // Read afresh, so the Save goes with that week's mark as it is now.
    const now = await readWeek(page.runId, weekId, chosen.weekNumber);
    if (!now) {
      setBusy(false);
      setProblem(COPY_WORDS.couldNotOpen(chosen.weekNumber));
      return;
    }
    // A copy sent before whose answer never came back, and there now: said so, and not sent again.
    const was = unsure[weekId];
    looked(weekId);
    if (was && copyLanded(was.before, now.blocks, block, was.sectionId)) {
      setBusy(false);
      setRead({ weekId, state: "read", week: now });
      copiedInto(weekId, now.weekNumber, was.sectionId, now.blocks);
      return;
    }
    setRead({ weekId, state: "read", week: now });
    // The section chosen; where none was (the first read failed), that week's first, as its read would have offered.
    const asks = asksForSection(now.blocks, block);
    const fresh = asks ? (sectionId ?? copySectionsOf(now.blocks)[0]?.id ?? null) : null;
    if (asks && sectionId === null) setSectionId(fresh);
    const made = copyIntoWeek(now, block, fresh);
    if (!made.ok) {
      setBusy(false);
      setProblem(COPY_WORDS.cannotHold(now.weekNumber, made.why));
      return;
    }
    const built = saveBodyOf(editorReducer(openEditor(now), { type: "replaceBlocks", blocks: made.blocks }));
    if (!built.ok) {
      setBusy(false);
      setProblem(COPY_WORDS.cannotHold(now.weekNumber, COPY_WORDS.aProblem(built.problems[0] ?? "")));
      return;
    }
    const outcome = await send(built.body);
    if (outcome.kind === "failed" || outcome.kind === "offline") {
      // The answer never came back, so the copy may be there: that week is read again before anything is said, or sent.
      const after = await readWeek(page.runId, weekId, chosen.weekNumber);
      setBusy(false);
      if (after && copyLanded(now.blocks, after.blocks, block, fresh)) {
        setRead({ weekId, state: "read", week: after });
        copiedInto(weekId, after.weekNumber, fresh, after.blocks);
      } else if (after) {
        setRead({ weekId, state: "read", week: after });
        setProblem(outcome.kind === "offline" ? COPY_WORDS.offline : COPY_WORDS.failed);
      } else {
        setUnsure((all) => ({ ...all, [weekId]: { before: now.blocks, sectionId: fresh } }));
        setProblem(COPY_WORDS.notSure(now.weekNumber));
      }
      return;
    }
    setBusy(false);
    if (outcome.kind === "saved") {
      copiedInto(weekId, now.weekNumber, fresh, outcome.answer.blocks);
      return;
    }
    if (outcome.kind === "asks") setProblem(outcome.question);
    else if (outcome.kind === "held" || outcome.kind === "stale" || outcome.kind === "refused" || outcome.kind === "stopped") setProblem(outcome.error);
    // The Save answered that it saved nothing (never so for a copy today, which always adds a block): said so.
    else setProblem(COPY_WORDS.failed);
  };

  /** "Open week N", once this dialog's own entry is off the history: the page's question first when anything here is unsaved. */
  const openIt = (otherId: string) => {
    const href = editWeekPath(page.runId, otherId);
    // While anything here is unsaved the page's own entry is on the history, so leaving replaces it.
    const go = () => page.leave(() => (page.unsaved ? router.replace(href) : router.push(href)));
    if (overlayEntryOnTop()) window.addEventListener("popstate", () => window.setTimeout(go, 0), { once: true });
    else go();
  };

  const body = copied ? (
    <p className={styles.done} role="status">
      {copied.words}
    </p>
  ) : weeks.length === 0 ? (
    <p>{COPY_WORDS.noOtherWeek}</p>
  ) : (
    <div className={styles.fields}>
      <div className={styles.field}>
        <label htmlFor={`${ids}-week`}>{COPY_WORDS.week}</label>
        <Select id={`${ids}-week`} value={weekId ?? ""} disabled={busy} onChange={(event) => setWeekId(event.target.value || null)}>
          {weeks.map((each) => (
            <option key={each.weekId} value={each.weekId}>
              {COPY_WORDS.weekOption(each.weekNumber)}
            </option>
          ))}
        </Select>
      </div>
      {read?.weekId !== weekId && chosen && <p className={styles.quiet}>{COPY_WORDS.reading(chosen.weekNumber)}</p>}
      {read?.weekId === weekId && read.state === "failed" && chosen && <p className={styles.quiet}>{COPY_WORDS.couldNotOpen(chosen.weekNumber)}</p>}
      {asks && (
        <div className={styles.field}>
          <label htmlFor={`${ids}-section`}>{COPY_WORDS.section}</label>
          <Select id={`${ids}-section`} value={sectionId ?? ""} disabled={busy} onChange={(event) => setSectionId(event.target.value || null)}>
            {sections.map((section) => (
              <option key={section.id} value={section.id}>
                {COPY_WORDS.sectionOption(section.number, section.title)}
              </option>
            ))}
          </Select>
        </div>
      )}
      {week && !refusal && <p className={styles.quiet}>{asks ? COPY_WORDS.atSectionEnd : COPY_WORDS.atWeekEnd}</p>}
      {week && !refusal && openToPeople && <p className={styles.live}>{COPY_WORDS.liveThere(week.weekNumber)}</p>}
      {refusal && (
        <p className={styles.refusal} role="status">
          {refusal}
        </p>
      )}
    </div>
  );

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={COPY_WORDS.copyToAnotherWeek}
      body={body}
      confirmLabel={copied ? copied.open : weeks.length === 0 ? null : COPY_WORDS.copy}
      cancelLabel={copied ? COPY_WORDS.close : COPY_WORDS.cancel}
      // Copy waits for the week chosen to be read, and is off where it can't hold the copy; a week that could not be read is read again by Copy.
      ready={copied !== null || (week !== null && refusal === null) || (read?.weekId === weekId && read.state === "failed")}
      // Copy stays open while it is sent, to say what came of it; Open week N closes first, then leaves.
      closeOnConfirm={copied !== null}
      busy={busy}
      busyLabel={COPY_WORDS.copying}
      problem={problem}
      onConfirm={() => (copied ? openIt(copied.weekId) : void copyNow())}
    />
  );
}
