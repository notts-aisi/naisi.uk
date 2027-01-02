import Link from "next/link";
import type { CSSProperties } from "react";
import ProgrammeMark from "@/components/ProgrammeMark";
import { CONTACT_EMAIL } from "@/content/socials";
import Arrow from "@/features/programmes/Arrow";
import ClosingBand from "@/features/programmes/ClosingBand";
import ProgrammeHero from "@/features/programmes/ProgrammeHero";
import Section from "@/features/programmes/Section";
import SectionHead from "@/features/programmes/SectionHead";
import shared from "@/features/programmes/programme.module.css";
import type { PublicIntake } from "@/lib/applications/intakes/public";
import { londonDateKey } from "@/lib/courses/weekPlan";
import type { PublicCoursePage } from "@/lib/firestore/coursePages";
import CourseFaq from "../CourseFaq";
import { ThemeList } from "../WeeklyThemes";
import ApplyBlock from "./ApplyBlock";
import { applyView, closingWords, type MyApplication } from "./applyState";
import { coursePath, factsOf, invitationBox, invitationLabelOf, kindWord } from "./intakeWords";
import FactsLine from "./FactsLine";
import PastFellows from "./PastFellows";
import Timeline, { type TimelineCircle } from "./Timeline";
import { colourOfWeek, currentWeekOf, legendOf, orderedWeeks } from "./timelineWords";
import styles from "./perCourse.module.css";

/**
 * A COURSE'S PAGE, WHEN ITS CURRENT INTAKE IS OF A TERM WHOSE COURSES EACH TAKE
 * THEIR OWN APPLICATIONS. A Server Component, drawn from three kinds of
 * record and with no word about any one course in it:
 *
 *  - the intake as the public reader projects it (dates, timeline, join mode);
 *  - the course's page (`coursePages/{courseId}`): its headline, its three
 *    paragraphs, its questions and how its weeks are drawn, and five parts
 *    more, each as its lead typed it (Sessions, Weekly hours, Membership,
 *    How we select and Week by week);
 *  - the person's own application, when there is one (`mine`), for the
 *    Apply button's third and fourth states. Nothing hands it one yet.
 *
 * What a record leaves empty the page leaves out, so a course with nothing
 * written still draws a clean page: a head, the Apply button and a closing
 * band.
 *
 * THE FIVE PARTS, in that order. The first four are cards after the three,
 * each under the name the form gives it; How we select is left out of the
 * cards where it already stands under the label of a course by invitation
 * that invites from no other course. Week by week is a section of its own
 * after the cards: one row a week, its title and its blurb, and no link to a
 * week's page, since this page reads no published week. It is drawn only
 * when the intake's own timeline has no weeks: the timeline starts as a copy
 * of the same themes, so where it has weeks it is the one list of weeks, and
 * the page never lists the weeks twice. The page's sample
 * week and its journey (How the term goes) are drawn by the older drawing
 * alone.
 *
 * The page for an intake by invitation is the same page without any Apply
 * button: "By invitation only" stands in its place (or the course page's own
 * words for it), and a way to the course it invites from or back to the list
 * of courses, and no row of what past fellows said (`PastFellows` is
 * drawn only on a course people apply to).
 *
 * The page hands its client component (the circles) plain fields, never a
 * document: every prop of a client component is written into the HTML.
 */

type Props = {
  intake: PublicIntake;
  /** The course's title; the name the intake was added under when the course has none. */
  title: string;
  /** The line under the title: the page's headline, else the course's tagline. */
  lede: string;
  page: PublicCoursePage;
  /** The person's own application, or null for a visitor with none. */
  mine: MyApplication | null;
  now: Date;
};

export default function PerCoursePage({ intake, title, lede, page, mine, now }: Props) {
  const view = applyView({
    stage: intake.stage,
    termId: intake.termId,
    intakeId: intake.intakeId,
    courseId: intake.courseId,
    opensAt: intake.opensAt,
    applyBy: intake.applyBy,
    resultsBy: intake.resultsBy,
    invitationLabel: invitationLabelOf(intake),
    mine,
    now,
  });
  // The resolver's answer, already chosen by the public reader.
  const shownCrest = intake.crest;
  const invited = view.kind === "invitation";
  const weeks = orderedWeeks(intake.timeline.weeks);
  const facts = factsOf(intake, page.formatText);
  const colourStyle = {
    "--course-colour": intake.colour ? `var(--programme-${intake.colour})` : "var(--color-accent)",
  } as CSSProperties;

  const lastWeek = weeks.length > 0 ? weeks[weeks.length - 1].number : 0;
  // A timeline with a week 0 starts a week before week 1's date.
  const firstWeek = weeks.length > 0 ? weeks[0].number : 1;
  const current = weeks.length > 0 ? currentWeekOf(intake.week1, lastWeek, londonDateKey(now), firstWeek) : null;
  const currentWeek = weeks.some((week) => week.number === current) ? current : null;
  const circles: TimelineCircle[] = weeks.map((week) => ({
    number: week.number,
    title: week.title,
    summary: week.summary,
    phaseName: intake.timeline.phases.find((phase) => phase.id === week.phaseId)?.name ?? null,
    colour: colourOfWeek(week, intake.timeline.phases),
  }));
  const legend = legendOf(intake.timeline.phases, weeks).map((row) => ({
    id: row.id,
    label: row.label,
    colour: row.colour,
  }));

  const intro = page.timelineIntro.trim();
  const cards = invited
    ? [
        { key: "who", title: "Who gets invited", body: page.whoItIsFor },
        { key: "how", title: "What you do", body: page.howItWorks },
        { key: "leave", title: "What you leave with", body: page.whatYouLeaveWith },
        {
          key: "invited",
          title: "Already invited?",
          body: "Your invitation is on your Home page once you sign in.",
        },
      ]
    : [
        { key: "who", title: "Who it’s for", body: page.whoItIsFor },
        { key: "how", title: "How it works", body: page.howItWorks },
        { key: "leave", title: "What you leave with", body: page.whatYouLeaveWith },
      ];
  const whoGetsInvited = page.howSelectionWorks.trim();
  // On a course by invitation that invites from no other course, How we select already stands under its label.
  const selectionInHero = invited && !intake.invitesFrom;
  const parts = [
    { key: "sessions", title: "Sessions", body: page.sessionsText },
    { key: "hours", title: "Weekly hours", body: page.weeklyHoursText },
    { key: "membership", title: "Membership", body: page.membershipExpectation },
    ...(selectionInHero ? [] : [{ key: "select", title: "How we select", body: page.howSelectionWorks }]),
  ];
  // The closing card of a course by invitation stays last.
  const allCards = invited ? [...cards.slice(0, -1), ...parts, ...cards.slice(-1)] : [...cards, ...parts];
  const drawnCards = allCards.filter((card) => card.body.trim().length > 0);
  // Week by week only when the intake's own timeline has no weeks: the timeline starts as a copy of these themes, so
  // a timeline with weeks is the page's one list of weeks. Each title and blurb trimmed, a week left with neither out.
  const themes =
    weeks.length > 0
      ? []
      : page.weeklyThemes
          .map((theme) => ({ ...theme, title: theme.title.trim(), blurb: theme.blurb.trim() }))
          .filter((theme) => theme.title.length > 0 || theme.blurb.length > 0);
  const aboutId = weeks.length > 0 || drawnCards.length > 0 || themes.length > 0 ? "about" : null;
  const invitation = intake.invitesFrom ? invitationBox(title, intake.invitesFrom, page) : null;
  const closing = view.kind === "action" ? closingWords(view) : null;

  return (
    <article style={colourStyle} className={styles.page}>
      <ProgrammeHero crumb>
        <Link href="/courses" className={shared.crumb}>
          <Arrow back />
          All courses
        </Link>

        <div className={styles.hero}>
          <header className={styles.heroMain}>
            {/* The small crest is for the widths where the large one is not
                drawn. Its own box is hidden, never the mark: a mark carries its
                own inline display. */}
            <div className={styles.crestSmall}>
              <ProgrammeMark shown={shownCrest} size={64} />
            </div>
            <p className={styles.eyebrow}>
              <span className={styles.eyebrowDot} aria-hidden="true" />
              {[kindWord(intake.kind), intake.termLabel].filter(Boolean).join(" · ")}
            </p>
            <h1 className={shared.pageTitle}>{title}</h1>
            {lede ? <p className={shared.pageLede}>{lede}</p> : null}
            <FactsLine facts={facts} className={styles.facts} />

            {invited ? (
              <div className={styles.invitation}>
                <ApplyBlock view={view} placement="hero" />
                {intake.invitesFrom ? (
                  <>
                    <p className={styles.invitationBody}>{invitation?.body}</p>
                    <Link
                      href={coursePath(intake.invitesFrom.id)}
                      className={`${shared.btn} ${shared.btnLg} ${shared.btnPrimary} ${styles.invitationLink}`}
                    >
                      {invitation?.button}
                    </Link>
                  </>
                ) : (
                  <>
                    {whoGetsInvited ? <p className={styles.invitationBody}>{whoGetsInvited}</p> : null}
                    <Link href="/courses" className={`${shared.btn} ${shared.btnLg} ${shared.btnPrimary} ${styles.invitationLink}`}>
                      See all courses
                    </Link>
                  </>
                )}
              </div>
            ) : (
              <>
                <ApplyBlock view={view} placement="hero" />
                {aboutId ? (
                  <a href={`#${aboutId}`} className={styles.readFirst}>
                    Read about the course first <span aria-hidden="true">↓</span>
                  </a>
                ) : null}
              </>
            )}
          </header>
          <div className={styles.crestBig}>
            <ProgrammeMark shown={shownCrest} size={200} />
          </div>
        </div>
      </ProgrammeHero>

      {weeks.length > 0 ? (
        <Section tone="raised" rule={false} id={aboutId ?? undefined} labelledBy="timeline-heading">
          <SectionHead
            id="timeline-heading"
            eyebrow="The weeks"
            title={weeks.length === 1 ? "How the week runs" : `How the ${weeks.length} weeks run`}
            lede={
              <>
                {intro ? <>{intro} </> : null}
                {page.timelineStyle === "list" ? (
                  <span>Pick a week to see more.</span>
                ) : (
                  <>
                    <span className={styles.hintWide}>Pick a week to see more.</span>
                    <span className={styles.hintPhone}>Swipe along the weeks. Tap one to see more.</span>
                  </>
                )}
              </>
            }
            space="tight"
          />
          <Timeline
            drawing={page.timelineStyle}
            weeks={circles}
            legend={legend}
            currentWeek={currentWeek}
          />
        </Section>
      ) : null}

      {drawnCards.length > 0 ? (
        <Section tone="raised" id={weeks.length === 0 ? (aboutId ?? undefined) : undefined} labelledBy="cards-heading">
          <h2 id="cards-heading" className="visually-hidden">
            About the course
          </h2>
          <div className={styles.cards}>
            {drawnCards.map((card) => (
              <div key={card.key} className={styles.card}>
                <h3 className={styles.cardTitle}>{card.title}</h3>
                <p className={styles.cardBody}>{card.body}</p>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {themes.length > 0 ? (
        <Section tone="raised" id={weeks.length === 0 && drawnCards.length === 0 ? (aboutId ?? undefined) : undefined} labelledBy="week-by-week-heading">
          <SectionHead id="week-by-week-heading" eyebrow="Week by week" space="tight" />
          <ThemeList themes={themes} courseId={intake.courseId} />
        </Section>
      ) : null}

      {/* The drifting row of what past fellows said: a course people apply to,
          and only for a course found published. It draws nothing with none. */}
      {invited ? null : <PastFellows courseId={intake.courseId} />}

      {page.faq.length > 0 ? (
        <Section tone="raised" labelledBy="course-faq-heading">
          <CourseFaq items={page.faq} eyebrow="Questions" title="Before you apply." />
        </Section>
      ) : null}

      {closing ? (
        <ClosingBand labelledBy="per-course-closing-heading">
          <div className={styles.closing}>
            <h2 id="per-course-closing-heading" className={shared.bandTitle}>
              {closing.title}
            </h2>
            <p className={shared.bandSub}>{closing.sub}</p>
            <ApplyBlock view={view} placement="foot" courseName={title} />
            <p className={styles.contact}>
              Questions? Email{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className={styles.contactLink}>
                {CONTACT_EMAIL}
              </a>
              .
            </p>
          </div>
        </ClosingBand>
      ) : null}

      <div className={styles.barSlot}>
        <ApplyBlock view={view} placement="bar" courseName={title} />
      </div>
    </article>
  );
}
