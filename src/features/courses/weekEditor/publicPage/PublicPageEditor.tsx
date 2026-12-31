"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import Card from "@/components/ui/Card";
import CountedTextarea from "@/components/ui/CountedTextarea";
import { CalmNotice } from "@/components/ui/EditorParts";
import { HydratedButton, HydratedUiButton } from "@/components/ui/Hydrated";
import { Field, Input } from "@/components/ui/Input";
import ResponsiveSelect, { type ResponsiveSelectOption } from "@/components/ui/ResponsiveSelect";
import { useHydrated } from "@/hooks/useHydrated";
import type { PublicPageEditorData, PublicPageFields } from "@/lib/courses/courseOwnPages/publicPage";
import { londonClockLabel } from "@/lib/courses/londonLabels";
import { isValidDateKey } from "@/lib/courses/weekPlan";
import { COURSE_OWN_PAGES_WORDS } from "@/lib/courses/weekEditor/words/courseDetails";
import { PUBLIC_PAGE_WORDS as W } from "@/lib/courses/weekEditor/words/publicPage";
import {
  COURSE_PAGE_LIMITS,
  sanitizeFaq,
  sanitizeJourney,
  sanitizeWeeklyThemes,
  type CoursePageJourneyStep,
  type TimelineStyle,
} from "@/lib/firestore/coursePages";
import { INVITATION_LABEL, invitationWords } from "../../perCourse/intakeWords";
import PageFrame from "../pageFrame/PageFrame";
import { pageSaveOutcomeOf, type PageSaveOutcome } from "../pageFrame/sendPageSave";
import styles from "./publicPageEditor.module.css";

/**
 * A COURSE'S PUBLIC PAGE IN THE EDITOR: the frame every editor page that is
 * not a week has (`PageFrame`: Weeks, the course and term, "The course’s own
 * pages · Public page", Save, and its own line under Save, since the course's
 * public page keeps its read of the page for a minute), and under it the
 * older public page editor's form as built, but the pitch and the cover
 * picture (with the artwork's seed beside it), which stay in that editor: one
 * line says so, with a link there for an admin, and tells anybody else that
 * an admin changes them.
 *
 * TWO DRAWINGS: a course a term shows is drawn from its intake, which leaves
 * out Sessions, Weekly hours, Membership, Week by week, the sample week and
 * How the term goes, and draws How we select for one kind of course alone.
 * Each of those parts says so in its hint (`hintThen`).
 *
 * THE DATES ARE DAYS: each step of How the term goes takes its date from the
 * kit's date field, stored as the same London day (`dateKey`) the public page
 * has always drawn; a step with no date has none, and a field left with part
 * of a day in it is refused before a request.
 *
 * THE OWNER'S RULE: an edit goes live on Save, never as it is typed. What is
 * typed is held in this page alone and sent only when Save is pressed, whole,
 * to the public page's Save (`PUT /api/courses/[courseId]/public-page`) with
 * the mark the page opened on, after the older form's own checks (a theme's
 * week, an answer with no question, a step with no label) and the same
 * sanitisers the route stores through, so what this page holds after a Save
 * is what is stored.
 *
 * Every field is shut until the page's script has taken it over
 * (`useHydrated`): a field is the page's own state, so anything typed into
 * the server's markup before then would be written over.
 */

/** React list keys. Not ids: nothing here is ever stored under one. */
let rowSeq = 0;
function rowKey(): string {
  rowSeq += 1;
  return `row-${rowSeq}`;
}

type ThemeRow = { key: string; weekNumber: string; title: string; blurb: string };
type FaqRow = { key: string; q: string; a: string };
/** `partDate`: the date field holds part of a day, which the field reads as no date at all. */
type JourneyRow = { key: string; label: string; detail: string; dateKey: string; partDate: boolean };

/** The five longer words of the page, each a counted box. */
type LongTextKey = "whoItIsFor" | "howSelectionWorks" | "howItWorks" | "whatYouLeaveWith" | "membershipExpectation";

/** What is typed, as the fields hold it. */
type Typed = {
  headline: string;
  whoItIsFor: string;
  howSelectionWorks: string;
  membershipExpectation: string;
  formatText: string;
  sessionsText: string;
  weeklyHoursText: string;
  timelineStyle: TimelineStyle;
  howItWorks: string;
  whatYouLeaveWith: string;
  timelineIntro: string;
  /** "" for none: a picker's value. */
  invitesFromCourseId: string;
  invitationLabel: string;
  invitationBody: string;
  invitationButton: string;
  themes: ThemeRow[];
  /** "" for no sample week: a picker's value. */
  sampleWeekNumber: string;
  faq: FaqRow[];
  journey: JourneyRow[];
};

function typedOf(page: PublicPageFields): Typed {
  return {
    headline: page.headline,
    whoItIsFor: page.whoItIsFor,
    howSelectionWorks: page.howSelectionWorks,
    membershipExpectation: page.membershipExpectation,
    formatText: page.formatText,
    sessionsText: page.sessionsText,
    weeklyHoursText: page.weeklyHoursText,
    timelineStyle: page.timelineStyle,
    howItWorks: page.howItWorks,
    whatYouLeaveWith: page.whatYouLeaveWith,
    timelineIntro: page.timelineIntro,
    invitesFromCourseId: page.invitesFromCourseId ?? "",
    invitationLabel: page.invitationLabel,
    invitationBody: page.invitationBody,
    invitationButton: page.invitationButton,
    themes: page.weeklyThemes.map((theme) => ({ key: rowKey(), weekNumber: String(theme.weekNumber), title: theme.title, blurb: theme.blurb })),
    sampleWeekNumber: page.sampleWeekNumber === null ? "" : String(page.sampleWeekNumber),
    faq: page.faq.map((entry) => ({ key: rowKey(), q: entry.q, a: entry.a })),
    journey: page.journey.map((step) => ({ key: rowKey(), label: step.label, detail: step.detail, dateKey: step.dateKey ?? "", partDate: false })),
  };
}

/** What is typed, without the rows' keys, which are made fresh each time rows are made from what is stored. */
function withoutKeys(typed: Typed): unknown {
  const strip = <T extends { key: string }>(rows: readonly T[]) => rows.map(({ key: _key, ...rest }) => rest);
  return { ...typed, themes: strip(typed.themes), faq: strip(typed.faq), journey: strip(typed.journey) };
}

const sameTyped = (a: Typed, b: Typed) => JSON.stringify(withoutKeys(a)) === JSON.stringify(withoutKeys(b));

/**
 * What is typed as the Save sends it: the older form's own checks first, then
 * the lists through the sanitisers the route stores them through, or the
 * first sentence that refuses it.
 */
function sentOf(typed: Typed): { page: PublicPageFields } | { error: string } {
  const themes: { weekNumber: number; title: string; blurb: string }[] = [];
  const seen = new Set<number>();
  for (const row of typed.themes) {
    const weekNumber = Number(row.weekNumber);
    if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > COURSE_PAGE_LIMITS.maxWeekNumber) {
      return { error: W.themeWeek(COURSE_PAGE_LIMITS.maxWeekNumber) };
    }
    // Checked here rather than left to the sanitiser, which drops the second silently.
    if (seen.has(weekNumber)) return { error: W.sameWeek(weekNumber) };
    seen.add(weekNumber);
    themes.push({ weekNumber, title: row.title, blurb: row.blurb });
  }
  // The same reasoning: a question-less row is dropped by the sanitiser.
  if (typed.faq.some((row) => row.a.trim() && !row.q.trim())) return { error: W.answerNoQuestion };
  const journey: CoursePageJourneyStep[] = [];
  for (let i = 0; i < typed.journey.length; i += 1) {
    const row = typed.journey[i];
    if (!row.label.trim()) return { error: W.stepNoLabel };
    if (row.partDate || (row.dateKey && !isValidDateKey(row.dateKey))) return { error: W.partDate(i + 1) };
    // ABSENT, never empty or null, when the step has no date.
    journey.push(row.dateKey ? { label: row.label, detail: row.detail, dateKey: row.dateKey } : { label: row.label, detail: row.detail });
  }
  return {
    page: {
      headline: typed.headline,
      whoItIsFor: typed.whoItIsFor,
      howSelectionWorks: typed.howSelectionWorks,
      membershipExpectation: typed.membershipExpectation,
      formatText: typed.formatText,
      sessionsText: typed.sessionsText,
      weeklyHoursText: typed.weeklyHoursText,
      timelineStyle: typed.timelineStyle,
      howItWorks: typed.howItWorks,
      whatYouLeaveWith: typed.whatYouLeaveWith,
      timelineIntro: typed.timelineIntro,
      invitesFromCourseId: typed.invitesFromCourseId || null,
      invitationLabel: typed.invitationLabel,
      invitationBody: typed.invitationBody,
      invitationButton: typed.invitationButton,
      weeklyThemes: sanitizeWeeklyThemes(themes),
      sampleWeekNumber: typed.sampleWeekNumber ? Number(typed.sampleWeekNumber) : null,
      faq: sanitizeFaq(typed.faq.map((row) => ({ q: row.q, a: row.a }))),
      journey: sanitizeJourney(journey),
    },
  };
}

/** One row moved by one place, or the rows as they were at either end. */
function moved<T>(rows: readonly T[], index: number, by: -1 | 1): T[] {
  const target = index + by;
  if (target < 0 || target >= rows.length) return [...rows];
  const next = [...rows];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

const DRAWINGS: ResponsiveSelectOption[] = [
  { value: "circles", label: W.circles },
  { value: "list", label: W.list },
];

/** The one write the page makes: the page's fields, to the public page's Save, only when Save is pressed. */
function useSendPublicPageSave(courseId: string): (body: Record<string, unknown>) => Promise<PageSaveOutcome> {
  return useCallback(
    async (body: Record<string, unknown>) => {
      try {
        const res = await fetch(`/api/courses/${encodeURIComponent(courseId)}/public-page`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          cache: "no-store",
        });
        return pageSaveOutcomeOf(res.status, await res.json().catch(() => ({})), W.pageName);
      } catch {
        return pageSaveOutcomeOf(null, null, W.pageName, typeof navigator === "undefined" ? true : navigator.onLine);
      }
    },
    [courseId],
  );
}

/**
 * A part's hint, then the line about the page of a course in a term of its
 * own on a line of its own after it (or that line alone, for a part with no
 * hint): which parts carry which line is held against the two drawings of the
 * course's public page by `tests/course-public-page-editor.test.mjs`.
 */
function hintThen(hint: string | null, line: string): ReactNode {
  if (!hint) return line;
  return (
    <>
      {hint} <span className={styles.hintLine}>{line}</span>
    </>
  );
}

/** A row's three presses: earlier, later, and out. */
function RowControls({ index, count, shut, names, onMove, onRemove }: {
  index: number;
  count: number;
  shut: boolean;
  names: { earlier: string; later: string; remove: string };
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <div className={styles.controls}>
      <HydratedButton type="button" className={styles.iconBtn} onClick={() => onMove(-1)} disabled={shut || index === 0} aria-label={names.earlier} title={W.earlier}>
        ▲
      </HydratedButton>
      <HydratedButton type="button" className={styles.iconBtn} onClick={() => onMove(1)} disabled={shut || index === count - 1} aria-label={names.later} title={W.later}>
        ▼
      </HydratedButton>
      <HydratedButton type="button" className={`${styles.iconBtn} ${styles.iconBtnDanger}`} onClick={onRemove} disabled={shut} aria-label={names.remove} title={W.remove}>
        ✕
      </HydratedButton>
    </div>
  );
}

export default function PublicPageEditor({ data }: { data: PublicPageEditorData }) {
  const [stored, setStored] = useState(data.stored);
  const [typed, setTyped] = useState<Typed>(() => typedOf(data.stored));
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const send = useSendPublicPageSave(data.courseId);
  const hydrated = useHydrated();
  const shut = saving || !hydrated;
  const unsaved = !sameTyped(typed, typedOf(stored));
  const set = (patch: Partial<Typed>) => setTyped((now) => ({ ...now, ...patch }));
  const setText = (key: LongTextKey) => (event: { target: { value: string } }) => setTyped((now) => ({ ...now, [key]: event.target.value }) as Typed);
  const setTheme = (index: number, patch: Partial<ThemeRow>) =>
    setTyped((now) => ({ ...now, themes: now.themes.map((row, i) => (i === index ? { ...row, ...patch } : row)) }));
  const setStep = (index: number, patch: Partial<JourneyRow>) =>
    setTyped((now) => ({ ...now, journey: now.journey.map((row, i) => (i === index ? { ...row, ...patch } : row)) }));
  const setQuestion = (index: number, patch: Partial<FaqRow>) =>
    setTyped((now) => ({ ...now, faq: now.faq.map((row, i) => (i === index ? { ...row, ...patch } : row)) }));

  const inviteOptions = useMemo<ResponsiveSelectOption[]>(
    () => [{ value: "", label: W.none }, ...data.inviteFrom.map((course) => ({ value: course.id, label: course.title || W.untitled }))],
    [data.inviteFrom],
  );
  // What the public page says about the invitation with nothing typed, for the three hints. Null with no course chosen.
  const invitedFrom = data.inviteFrom.find((course) => course.id === typed.invitesFromCourseId) ?? null;
  const usual = invitedFrom ? invitationWords(data.courseTitle || "this course", invitedFrom.title || W.untitled, invitedFrom.kind) : null;

  // One choice per theme row, and the stored week as its own choice when no row claims it, so the picker never reads empty while the page still shows it.
  const sampleOptions = useMemo<ResponsiveSelectOption[]>(() => {
    const weeks = typed.themes.map((row) => Number(row.weekNumber)).filter((n) => Number.isInteger(n) && n >= 1);
    const chosen = Number(typed.sampleWeekNumber);
    const orphan = typed.sampleWeekNumber !== "" && Number.isInteger(chosen) && chosen >= 1 && !weeks.includes(chosen);
    const rows = [...new Set(weeks)].map((n) => ({ n, label: W.sampleWeek(n) }));
    if (orphan) rows.push({ n: chosen, label: W.sampleOrphan(chosen) });
    rows.sort((a, b) => a.n - b.n);
    return [{ value: "", label: W.noSample }, ...rows.map((row) => ({ value: String(row.n), label: row.label }))];
  }, [typed.themes, typed.sampleWeekNumber]);

  const addTheme = () => {
    if (typed.themes.length >= COURSE_PAGE_LIMITS.maxWeeklyThemes) return;
    // The next week number, so five rows added are weeks one to five and not five week ones.
    const used = typed.themes.map((row) => Number(row.weekNumber)).filter((n) => Number.isFinite(n));
    const next = used.length > 0 ? Math.max(...used) + 1 : 1;
    set({ themes: [...typed.themes, { key: rowKey(), weekNumber: String(next), title: "", blurb: "" }] });
  };
  // Themes move by swapping their week numbers: the list is stored, and drawn, in week order.
  const moveTheme = (index: number, by: -1 | 1) => {
    const target = index + by;
    if (target < 0 || target >= typed.themes.length) return;
    const rows = [...typed.themes];
    const [a, b] = [rows[index], rows[target]];
    rows[index] = { ...b, weekNumber: a.weekNumber };
    rows[target] = { ...a, weekNumber: b.weekNumber };
    set({ themes: rows });
  };
  const dateTyped = (index: number) => (event: { target: HTMLInputElement }) =>
    setStep(index, { dateKey: event.target.value, partDate: event.target.validity?.badInput === true });

  const save = async () => {
    if (saving || !unsaved) return;
    const sent = sentOf(typed);
    if ("error" in sent) {
      setSaid(sent.error);
      return;
    }
    setSaving(true);
    const outcome = await send({ mark: stored.mark, ...sent.page });
    setSaving(false);
    if (outcome.kind === "refused") {
      setSaid(outcome.problem);
      return;
    }
    setSaid(null);
    setStored({ ...sent.page, mark: outcome.mark });
    setTyped(typedOf(sent.page));
    if (outcome.kind === "saved") setSavedAt(londonClockLabel(new Date()));
  };

  // The older page is open to an admin alone, who is handed its address; anybody else is told who changes the two.
  const older = data.olderHref ? (
    <>
      {W.older.before}
      <Link href={data.olderHref} target="_blank" rel="noreferrer">
        {W.older.link}
      </Link>
      {W.older.after}
    </>
  ) : (
    W.olderForLead
  );

  return (
    <PageFrame
      data={data}
      pageName={W.pageName}
      crumb={COURSE_OWN_PAGES_WORDS.title}
      unsaved={unsaved}
      saving={saving}
      savedAt={savedAt}
      onSave={() => void save()}
      saveNote={W.saveNote}
      seeItAsHref={null}
      menu={[]}
      notices={said ? <CalmNotice tone="warn" words={said} /> : null}
    >
      <h1 className={styles.title}>{W.pageName}</h1>
      <p className={styles.lede}>{W.lede}</p>

      <Card padding="lg">
        <section className={styles.section} aria-labelledby="public-page-pitch">
          <h2 id="public-page-pitch" className={styles.sectionTitle}>
            {W.pitch}
          </h2>
          <Field id="public-page-headline" label={W.headline} hint={W.headlineHint}>
            <Input
              id="public-page-headline"
              value={typed.headline}
              maxLength={COURSE_PAGE_LIMITS.headline}
              onChange={(event) => set({ headline: event.target.value })}
              placeholder={W.headlinePlaceholder}
              disabled={shut}
            />
          </Field>
          <p className={styles.hint}>{older}</p>
        </section>
      </Card>

      <Card padding="lg">
        <section className={styles.section} aria-labelledby="public-page-essentials">
          <h2 id="public-page-essentials" className={styles.sectionTitle}>
            {W.essentials}
          </h2>
          <p className={styles.hint}>{W.essentialsHint}</p>
          <div className={styles.grid}>
            <Field id="public-page-format" label={W.format} hint={W.formatHint}>
              <Input id="public-page-format" value={typed.formatText} maxLength={COURSE_PAGE_LIMITS.formatText} onChange={(event) => set({ formatText: event.target.value })} disabled={shut} />
            </Field>
            <Field id="public-page-sessions" label={W.sessions} hint={hintThen(W.sessionsHint, W.notShownThere)}>
              <Input id="public-page-sessions" value={typed.sessionsText} maxLength={COURSE_PAGE_LIMITS.sessionsText} onChange={(event) => set({ sessionsText: event.target.value })} disabled={shut} />
            </Field>
            <Field id="public-page-hours" label={W.weeklyHours} hint={hintThen(W.weeklyHoursHint, W.notShownThere)}>
              <Input id="public-page-hours" value={typed.weeklyHoursText} maxLength={COURSE_PAGE_LIMITS.weeklyHoursText} onChange={(event) => set({ weeklyHoursText: event.target.value })} disabled={shut} />
            </Field>
          </div>
          {(
            [
              ["whoItIsFor", "public-page-who", W.who, null, W.whoPlaceholder, 5],
              ["howSelectionWorks", "public-page-selection", W.selection, W.selectionShownThere, W.selectionPlaceholder, 5],
              ["howItWorks", "public-page-how-it-works", W.howItWorks, W.cardHint, W.howItWorksPlaceholder, 4],
              ["whatYouLeaveWith", "public-page-leave-with", W.leaveWith, W.cardHint, W.leaveWithPlaceholder, 4],
              ["membershipExpectation", "public-page-membership", W.membership, W.notShownThere, W.membershipPlaceholder, 4],
            ] as const
          ).map(([key, id, label, hint, placeholder, rows]) => (
            <Field key={key} id={id} label={label} hint={hint ?? undefined}>
              <CountedTextarea
                id={id}
                rows={rows}
                value={typed[key]}
                max={COURSE_PAGE_LIMITS[key]}
                onChange={setText(key)}
                placeholder={placeholder}
                disabled={shut}
              />
            </Field>
          ))}
        </section>
      </Card>

      <Card padding="lg">
        <section className={styles.section} aria-labelledby="public-page-themes">
          <div className={styles.sectionHead}>
            <h2 id="public-page-themes" className={styles.sectionTitle}>
              {W.themes}
            </h2>
            <HydratedUiButton variant="secondary" size="sm" onClick={addTheme} disabled={shut || typed.themes.length >= COURSE_PAGE_LIMITS.maxWeeklyThemes}>
              {W.addWeek}
            </HydratedUiButton>
          </div>
          <p className={styles.hint}>{hintThen(W.themesHint, W.notShownThere)}</p>
          {typed.themes.length === 0 && <p className={styles.empty}>{W.noThemes}</p>}
          <ol className={styles.rows}>
            {typed.themes.map((row, i) => (
              <li key={row.key}>
                <Card padding="md">
                  <div className={styles.rowHead}>
                    <div className={styles.weekField}>
                      <label className={styles.rowLabel} htmlFor={`theme-week-${row.key}`}>
                        {W.week}
                      </label>
                      <Input
                        id={`theme-week-${row.key}`}
                        type="number"
                        min={1}
                        max={COURSE_PAGE_LIMITS.maxWeekNumber}
                        value={row.weekNumber}
                        onChange={(event) => setTheme(i, { weekNumber: event.target.value })}
                        disabled={shut}
                      />
                    </div>
                    <RowControls
                      index={i}
                      count={typed.themes.length}
                      shut={shut}
                      names={{ earlier: W.moveThemeEarlier(i + 1), later: W.moveThemeLater(i + 1), remove: W.removeTheme(i + 1) }}
                      onMove={(by) => moveTheme(i, by)}
                      onRemove={() => set({ themes: typed.themes.filter((each) => each.key !== row.key) })}
                    />
                  </div>
                  <Field id={`theme-title-${row.key}`} label={W.title}>
                    <Input id={`theme-title-${row.key}`} value={row.title} maxLength={COURSE_PAGE_LIMITS.themeTitle} onChange={(event) => setTheme(i, { title: event.target.value })} disabled={shut} />
                  </Field>
                  <Field id={`theme-blurb-${row.key}`} label={W.blurb}>
                    <CountedTextarea id={`theme-blurb-${row.key}`} rows={3} value={row.blurb} max={COURSE_PAGE_LIMITS.themeBlurb} onChange={(event) => setTheme(i, { blurb: event.target.value })} disabled={shut} />
                  </Field>
                </Card>
              </li>
            ))}
          </ol>
          <Field id="public-page-sample" label={W.sample} hint={hintThen(W.sampleHint, W.notShownThere)}>
            <ResponsiveSelect
              id="public-page-sample"
              value={typed.sampleWeekNumber}
              onChange={(sampleWeekNumber) => set({ sampleWeekNumber })}
              options={sampleOptions}
              ariaLabel={W.sample}
              disabled={shut}
            />
          </Field>
        </section>
      </Card>

      <Card padding="lg">
        <section className={styles.section} aria-labelledby="public-page-drawn">
          <h2 id="public-page-drawn" className={styles.sectionTitle}>
            {W.drawn}
          </h2>
          <p className={styles.hint}>{W.drawnHint}</p>
          <Field id="public-page-drawing" label={W.drawing} hint={W.drawingHint}>
            <ResponsiveSelect
              id="public-page-drawing"
              value={typed.timelineStyle}
              onChange={(style) => set({ timelineStyle: style === "list" ? "list" : "circles" })}
              options={DRAWINGS}
              ariaLabel={W.drawn}
              disabled={shut}
            />
          </Field>
          <Field id="public-page-intro" label={W.intro} hint={W.introHint}>
            <CountedTextarea
              id="public-page-intro"
              rows={3}
              value={typed.timelineIntro}
              max={COURSE_PAGE_LIMITS.timelineIntro}
              onChange={(event) => set({ timelineIntro: event.target.value })}
              placeholder={W.introPlaceholder}
              disabled={shut}
            />
          </Field>
        </section>
      </Card>

      <Card padding="lg">
        <section className={styles.section} aria-labelledby="public-page-invitation">
          <h2 id="public-page-invitation" className={styles.sectionTitle}>
            {W.invitation}
          </h2>
          <Field id="public-page-invites-from" label={W.invitesFrom} hint={W.invitesFromHint}>
            <ResponsiveSelect
              id="public-page-invites-from"
              value={typed.invitesFromCourseId}
              onChange={(invitesFromCourseId) => set({ invitesFromCourseId })}
              options={inviteOptions}
              ariaLabel={W.invitesFromName}
              disabled={shut}
            />
          </Field>
          {usual ? (
            <>
              <Field id="public-page-invitation-label" label={W.label} hint={W.labelHint(INVITATION_LABEL)}>
                <Input
                  id="public-page-invitation-label"
                  value={typed.invitationLabel}
                  maxLength={COURSE_PAGE_LIMITS.invitationLabel}
                  onChange={(event) => set({ invitationLabel: event.target.value })}
                  disabled={shut}
                />
              </Field>
              <Field id="public-page-invitation-body" label={W.says} hint={W.saysHint(usual.body)}>
                <CountedTextarea
                  id="public-page-invitation-body"
                  rows={3}
                  value={typed.invitationBody}
                  max={COURSE_PAGE_LIMITS.invitationBody}
                  onChange={(event) => set({ invitationBody: event.target.value })}
                  disabled={shut}
                />
              </Field>
              <Field id="public-page-invitation-button" label={W.button} hint={W.buttonHint(usual.button)}>
                <Input
                  id="public-page-invitation-button"
                  value={typed.invitationButton}
                  maxLength={COURSE_PAGE_LIMITS.invitationButton}
                  onChange={(event) => set({ invitationButton: event.target.value })}
                  disabled={shut}
                />
              </Field>
            </>
          ) : null}
        </section>
      </Card>

      <Card padding="lg">
        <section className={styles.section} aria-labelledby="public-page-journey">
          <div className={styles.sectionHead}>
            <h2 id="public-page-journey" className={styles.sectionTitle}>
              {W.journey}
            </h2>
            <HydratedUiButton
              variant="secondary"
              size="sm"
              onClick={() => set({ journey: [...typed.journey, { key: rowKey(), label: "", detail: "", dateKey: "", partDate: false }] })}
              disabled={shut || typed.journey.length >= COURSE_PAGE_LIMITS.maxJourney}
            >
              {W.addStep}
            </HydratedUiButton>
          </div>
          <p className={styles.hint}>{hintThen(W.journeyHint, W.notShownThere)}</p>
          <ol className={styles.rows}>
            {typed.journey.map((row, i) => (
              <li key={row.key}>
                <Card padding="md">
                  <div className={styles.rowHead}>
                    <span className={styles.rowIndex}>{i + 1}</span>
                    <RowControls
                      index={i}
                      count={typed.journey.length}
                      shut={shut}
                      names={{ earlier: W.moveStepEarlier(i + 1), later: W.moveStepLater(i + 1), remove: W.removeStep(i + 1) }}
                      onMove={(by) => set({ journey: moved(typed.journey, i, by) })}
                      onRemove={() => set({ journey: typed.journey.filter((each) => each.key !== row.key) })}
                    />
                  </div>
                  <div className={styles.grid}>
                    <Field id={`journey-label-${row.key}`} label={W.step}>
                      <Input
                        id={`journey-label-${row.key}`}
                        value={row.label}
                        maxLength={COURSE_PAGE_LIMITS.journeyLabel}
                        onChange={(event) => setStep(i, { label: event.target.value })}
                        placeholder={W.stepPlaceholder}
                        disabled={shut}
                      />
                    </Field>
                    <Field id={`journey-date-${row.key}`} label={W.date}>
                      <Input id={`journey-date-${row.key}`} type="date" value={row.dateKey} onChange={dateTyped(i)} onBlur={dateTyped(i)} disabled={shut} />
                    </Field>
                  </div>
                  <Field id={`journey-detail-${row.key}`} label={W.detail}>
                    <Input
                      id={`journey-detail-${row.key}`}
                      value={row.detail}
                      maxLength={COURSE_PAGE_LIMITS.journeyDetail}
                      onChange={(event) => setStep(i, { detail: event.target.value })}
                      placeholder={W.detailPlaceholder}
                      disabled={shut}
                    />
                  </Field>
                </Card>
              </li>
            ))}
          </ol>
        </section>
      </Card>

      <Card padding="lg">
        <section className={styles.section} aria-labelledby="public-page-faq">
          <div className={styles.sectionHead}>
            <h2 id="public-page-faq" className={styles.sectionTitle}>
              {W.faq}
            </h2>
            <HydratedUiButton
              variant="secondary"
              size="sm"
              onClick={() => set({ faq: [...typed.faq, { key: rowKey(), q: "", a: "" }] })}
              disabled={shut || typed.faq.length >= COURSE_PAGE_LIMITS.maxFaq}
            >
              {W.addQuestion}
            </HydratedUiButton>
          </div>
          <ol className={styles.rows}>
            {typed.faq.map((row, i) => (
              <li key={row.key}>
                <Card padding="md">
                  <div className={styles.rowHead}>
                    <span className={styles.rowIndex}>{i + 1}</span>
                    <RowControls
                      index={i}
                      count={typed.faq.length}
                      shut={shut}
                      names={{ earlier: W.moveQuestionEarlier(i + 1), later: W.moveQuestionLater(i + 1), remove: W.removeQuestion(i + 1) }}
                      onMove={(by) => set({ faq: moved(typed.faq, i, by) })}
                      onRemove={() => set({ faq: typed.faq.filter((each) => each.key !== row.key) })}
                    />
                  </div>
                  <Field id={`faq-q-${row.key}`} label={W.question}>
                    <Input id={`faq-q-${row.key}`} value={row.q} maxLength={COURSE_PAGE_LIMITS.faqQuestion} onChange={(event) => setQuestion(i, { q: event.target.value })} disabled={shut} />
                  </Field>
                  <Field id={`faq-a-${row.key}`} label={W.answer}>
                    <CountedTextarea id={`faq-a-${row.key}`} rows={4} value={row.a} max={COURSE_PAGE_LIMITS.faqAnswer} onChange={(event) => setQuestion(i, { a: event.target.value })} disabled={shut} />
                  </Field>
                </Card>
              </li>
            ))}
          </ol>
        </section>
      </Card>
    </PageFrame>
  );
}
