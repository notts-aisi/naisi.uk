import Link from "next/link";
import FacilitatorGuideLoader from "@/features/courses/facilitatorGuide/FacilitatorGuideLoader";
import { GUIDE_READERS_LINE } from "@/lib/courses/facilitatorGuide/words";
import { dayWords } from "@/lib/courses/sessionChange/words";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { seeAsPath } from "@/lib/courses/seeItAs/roles";
import { SEE_IT_AS } from "@/lib/courses/seeItAs/words";
import type { WeekPage } from "@/lib/courses/weeksTab/weekPage";
import {
  GUIDE_LABEL,
  SAVE_DRAFT,
  SETTINGS_TITLE,
  noPageWords,
  notPublishedWords,
  partlyOnlineWords,
  readyLineWords,
  readySendsEmailShown,
  readySendsEmailWords,
} from "@/lib/courses/weeksTab/words";
import type { WeekEditorView } from "@/lib/courses/weekEdit/editor";
import { weekHistoryPath } from "@/lib/courses/weeksTab/paths";
import { GroupWeekPaste, WeekModeField, WeekOwnerField, WeekPaste, WeekReady } from "./WeekControls";
import HowItLanded from "./HowItLanded";
import WeekPublished from "./WeekPublished";
import WeekSettingsFields from "./WeekSettingsFields";
import EditWeekView from "./edit/EditWeekView";
import WeekEditProvider from "./edit/WeekEditProvider";
import styles from "./weeks.module.css";

/**
 * ONE WEEK'S PAGE ON A PROGRAMME'S WEEKS TAB: drawn under the list of weeks with this one marked current.
 *
 * In order: the week's title and its seven days; "Paste the week, then check
 * it" (the paste box, Read it, what we found, the things to check, the
 * answers a paste would take out, Save draft, and Copy as Markdown for a week
 * written as blocks); "This week’s settings" (Owner, This week is In person or
 * Online, then the title, the summary, the pitching week tick and the
 * questions to think about, the facilitator guide box, and "Save the week’s
 * settings", which saves those four together); "Published", and taking the
 * week back while nobody has started it; "How it landed", staff only; then
 * "See it as" (the week drawn for a participant, `/see-as/...`) and Mark
 * ready, and the line about when written work is due.
 *
 * A week of the plan with no page yet shows the paste box with a line above
 * it, as its first save makes the page; Mark ready waits for a week with
 * something in it, and marking a week ready publishes it (Zach, 26 October
 * 2026).
 *
 * A WEEK WRITTEN AS BLOCKS reads first as it reads for people, each block
 * with what people have done beside it, and a source, a text, a reflection
 * or a written answer is changed where it stands (`./edit/EditWeekView`),
 * one editor at a time, with a history of every save. The paste stays below
 * it for the whole week, sharing the same lock (`./edit/WeekEditProvider`)
 * and showing what a paste changes before it replaces anything.
 *
 * NOT BUILT: adding, moving or removing a block in place, and "a different
 * reading": both are done by pasting the week.
 */
export default function WeekPageView({
  page,
  runId,
  roundId,
  programmeId,
  editor,
  programme,
  stays = null,
  pitchingWeek = null,
  weekOneOpen = false,
  perCourse = false,
  readyEmails = [],
}: {
  page: WeekPage;
  runId: string;
  roundId: string;
  programmeId: string;
  /** Who is looking. Both see the same page: Mark ready publishes the week. */
  viewer: "admin" | "lead";
  /** The week as the in-place editor reads it (`loadWeekEditor`), or null when it could not be read. */
  editor: WeekEditorView | null;
  /** The programme's short name. */
  programme: string;
  /** The unpublish route's sentence for a week in use (`readWeekInUse`), or null while nobody has started it. */
  stays?: string | null;
  /** The week the pitching pages treat as pitching week, or null. */
  pitchingWeek?: number | null;
  /** Week 1 is open early to everybody holding a place: unpublishing it closes it, and Start here and the Glossary, to them. */
  weekOneOpen?: boolean;
  /** The week is of an intake of a per-course term, where a ready week opens to everybody with a place: what Ready means says so. */
  perCourse?: boolean;
  /** On a course of a per-course term, the groups Mark ready would email at the next check: said beside the press. */
  readyEmails?: readonly string[];
}) {
  const { week } = page;
  const heading = page.title ? `Week ${week.weekNumber} · ${page.title}` : `Week ${week.weekNumber}`;
  const partlyOnline = page.groups.filter((group) => group.online).map((group) => group.name);
  const guide = page.guide ? (
    <div className={styles.setting}>
      <p className={styles.settingLabel}>{GUIDE_LABEL}</p>
      {page.guide.slots && <FacilitatorGuideLoader courseId={page.courseId} slots={page.guide.slots} />}
      <p className={styles.muted}>
        {GUIDE_READERS_LINE}{" "}
        <Link href={page.guide.href} className={styles.inlineLink}>
          {`Open week ${week.weekNumber} of the facilitator guide`}
        </Link>
      </p>
    </div>
  ) : null;
  return (
    <section className={styles.weekPage} aria-labelledby="week-page-title">
      <header className={styles.weekHead}>
        <h2 id="week-page-title" className={styles.heading}>
          {heading}
        </h2>
        {week.range && <p className={styles.range}>{week.range}</p>}
      </header>

      {!page.hasPage && <p className={styles.panelNote}>{noPageWords(week.weekNumber)}</p>}
      {editor ? (
        <WeekEditProvider view={editor} programme={programme} roundId={roundId} programmeId={programmeId}>
          <EditWeekView historyHref={weekHistoryPath(roundId, programmeId, week.weekId)} dayBeforeTime={page.dayBeforeTime} />
          <div id="paste-the-week" className={styles.pasteAnchor}>
            <WeekPaste runId={runId} weekId={week.weekId} weekNumber={week.weekNumber} blockWeek={page.blockWeek} saveLabel={SAVE_DRAFT} />
          </div>
        </WeekEditProvider>
      ) : (
        <WeekPaste runId={runId} weekId={week.weekId} weekNumber={week.weekNumber} blockWeek={page.blockWeek} saveLabel={SAVE_DRAFT} />
      )}

      <section className={styles.panel} aria-labelledby="week-settings-title">
        <h3 id="week-settings-title" className={styles.subheading}>
          {SETTINGS_TITLE}
        </h3>
        {page.hasPage && page.owners.length > 0 && (
          <WeekOwnerField
            runId={runId}
            weekId={week.weekId}
            owners={page.owners}
            value={(page.owners.find((owner) => owner.uid === page.ownerUid) ?? page.owners.find((owner) => owner.lead) ?? page.owners[0]).uid}
          />
        )}
        <WeekModeField
          runId={runId}
          weekId={week.weekId}
          state={week.online}
          partly={week.online === "some" ? partlyOnlineWords(partlyOnline) : null}
        />
        {page.hasPage ? (
          <WeekSettingsFields
            runId={runId}
            weekId={week.weekId}
            weekNumber={week.weekNumber}
            stored={{ title: page.title, summary: page.summary, pitching: page.pitching, questions: page.questions }}
            base={page.settingsBase}
            pitchingWeek={pitchingWeek}
          >
            {guide}
          </WeekSettingsFields>
        ) : (
          guide
        )}
      </section>

      {page.hasPage && (
        <WeekPublished runId={runId} weekId={week.weekId} weekNumber={week.weekNumber} published={page.published} stays={stays} weekOneOpen={weekOneOpen} />
      )}
      {page.hasPage && page.sourceIds.length > 0 && <HowItLanded runId={runId} weekNumber={week.weekNumber} sourceIds={page.sourceIds} />}

      <div className={styles.actions}>
        {page.hasPage && page.blockWeek && (
          <Link href={seeAsPath(runId, "participant", { kind: "week", weekNumber: week.weekNumber })} className={styles.button}>
            {SEE_IT_AS}
          </Link>
        )}
        {page.hasPage && !page.empty && <WeekReady runId={runId} weekId={week.weekId} ready={page.ready} />}
        {readySendsEmailShown(page, perCourse, readyEmails) && (
          <p className={styles.note}>{readySendsEmailWords(week.weekNumber, readyEmails)}</p>
        )}
      </div>
      {page.hasPage && !page.published && !page.empty && (
        <p className={styles.muted}>{notPublishedWords(week.weekNumber)}</p>
      )}
      {page.ready && <p className={styles.done}>{readyLineWords(week.weekNumber, perCourse)}</p>}
      <p className={styles.muted}>{`Due dates come from each group’s day: the written answer ${page.due} its session.`}</p>

      {page.hasPage && (
        <GroupWeekPaste
          runId={runId}
          weekId={week.weekId}
          weekNumber={week.weekNumber}
          runBlockWeek={page.blockWeek}
          previewHref={seeAsPath(runId, "participant", { kind: "week", weekNumber: week.weekNumber })}
          groups={page.groups.map((group) => ({
            id: group.id,
            name: group.name,
            when: group.when,
            copy: group.copy ? { since: group.copy.since ? dayWords(londonDateKey(group.copy.since)) : null, blockWeek: group.copy.blockWeek } : null,
          }))}
        />
      )}
    </section>
  );
}
