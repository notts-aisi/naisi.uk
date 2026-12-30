"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Chip from "@/components/ui/Chip";
import GuideLoader from "@/features/courses/GuideLoader";
import FacilitatorGuideLoader from "@/features/courses/facilitatorGuide/FacilitatorGuideLoader";
import { useHydrated } from "@/hooks/useHydrated";
import type { CourseDocumentRow, CourseDocuments as Documents } from "@/lib/courses/weeksTab/documents";
import { COURSE_PAGES_WORDS } from "@/lib/courses/weekEditor/words/coursePages";
import {
  DOCUMENTS_ADMINS,
  DOCUMENTS_LEAD,
  DOCUMENTS_LEDE_ADMIN,
  DOCUMENTS_TITLE,
  DOCUMENT_LOAD,
  DOCUMENT_REPLACE,
  documentLine,
} from "@/lib/courses/weeksTab/words";
import styles from "./weeks.module.css";
import own from "./weekSettings.module.css";
import pagesStyles from "./coursePages.module.css";

/**
 * "COURSE DOCUMENTS", first on a programme's Weeks tab: one row a document,
 * each saying whose it is and whether (and when) it is loaded, and Load or
 * Replace, which opens today's paste for it under the row: the run editor's
 * card for Start here and the Glossary (`GuideLoader`), the facilitator
 * guide's card for the Handbook and Printables (`FacilitatorGuideLoader`, on
 * that one place). Each card sends its own route, which decides who may. For
 * an admin; the programme's lead is drawn one line and no row
 * (`loadCourseDocuments`). Nothing here writes.
 *
 * ON A COURSE AN INTAKE NAMES it is "Course pages" instead (`documents.pages`),
 * for an admin and the intake's lead: `CoursePages` below.
 */
export default function CourseDocuments({ runId, courseId, documents }: { runId: string; courseId: string; documents: Documents }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [open, setOpen] = useState<CourseDocumentRow["key"] | null>(null);
  if (documents.pages) return <CoursePages runId={runId} courseId={courseId} documents={documents} pages={documents.pages} />;
  if (!documents.admin) {
    return (
      <section className={styles.card} aria-label={DOCUMENTS_TITLE}>
        <p className={styles.muted}>{DOCUMENTS_LEAD}</p>
      </section>
    );
  }
  return (
    <section className={styles.card} aria-labelledby="course-documents-title">
      <div className={own.headRow}>
        <h2 id="course-documents-title" className={styles.subheading}>
          {DOCUMENTS_TITLE}
        </h2>
        <Chip tone="neutral">{DOCUMENTS_ADMINS}</Chip>
      </div>
      <p className={styles.muted}>{DOCUMENTS_LEDE_ADMIN}</p>
      <ul className={own.landed}>
        {documents.rows.map((row) => (
          <li key={row.key} className={own.documentRow}>
            <div className={own.reading}>
              <div className={own.readingText}>
                <p className={own.readingName}>{row.name}</p>
                <p className={styles.muted}>{documentLine(row.whose, row.loaded, row.loadedOn)}</p>
              </div>
              <button
                type="button"
                className={styles.button}
                aria-expanded={open === row.key}
                onClick={() => setOpen(open === row.key ? null : row.key)}
                disabled={!hydrated}
              >
                {row.loaded ? DOCUMENT_REPLACE : DOCUMENT_LOAD}
              </button>
            </div>
            {open === row.key &&
              (row.whose === "run" ? (
                <GuideLoader runId={runId} doc={row.key === "glossary" ? "glossary" : "start-here"} onSaved={() => router.refresh()} />
              ) : (
                <FacilitatorGuideLoader courseId={courseId} slots={[{ key: row.key, label: row.name, loaded: row.title }]} />
              ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * "COURSE PAGES", under the weeks on an intake's Weeks tab (the tab's head,
 * then its weeks, then this card), for an admin and the intake's lead: "These belong to {term}.", then "For participants": Start
 * here and the Glossary, each with when and by whom it was last saved from
 * the editor; Start here with Edit, into the editor. The Glossary keeps
 * today's loader for an admin (Load or Replace), and the lead is told an
 * admin loads it. "For facilitators": the Handbook and Printables exactly as
 * on the card above, an admin's alone. An admin keeps Start here's Markdown
 * loader too, folded under "Load from Markdown". Nothing here writes.
 */
function CoursePages({ runId, courseId, documents, pages }: { runId: string; courseId: string; documents: Documents; pages: NonNullable<Documents["pages"]> }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [open, setOpen] = useState<CourseDocumentRow["key"] | null>(null);
  const { admin } = documents;
  const loader = (key: CourseDocumentRow["key"]) => documents.rows.find((row) => row.key === key) ?? null;
  const toggle = (key: CourseDocumentRow["key"]) => setOpen(open === key ? null : key);
  const facilitators = documents.rows.filter((row) => row.whose === "course");
  const startHere = loader("start-here");
  const glossary = loader("glossary");
  return (
    <section className={styles.card} aria-labelledby="course-pages-title">
      <h2 id="course-pages-title" className={styles.subheading}>
        {COURSE_PAGES_WORDS.title}
      </h2>
      {pages.term && <p className={styles.muted}>{COURSE_PAGES_WORDS.belongTo(pages.term)}</p>}
      <h3 className={pagesStyles.group}>{COURSE_PAGES_WORDS.forParticipants}</h3>
      <ul className={own.landed}>
        {pages.participants.map((page) => (
          <li key={page.key} className={own.documentRow}>
            <div className={own.reading}>
              <div className={own.readingText}>
                <p className={own.readingName}>{page.name}</p>
                <p className={styles.muted}>{page.line}</p>
                {page.key === "glossary" && !admin && <p className={styles.muted}>{COURSE_PAGES_WORDS.glossaryByAdmin}</p>}
              </div>
              {page.editHref ? (
                <Link className={styles.button} href={page.editHref} aria-label={COURSE_PAGES_WORDS.editLabel(page.name)}>
                  {COURSE_PAGES_WORDS.edit}
                </Link>
              ) : (
                admin &&
                glossary && (
                  <button type="button" className={styles.button} aria-expanded={open === "glossary"} onClick={() => toggle("glossary")} disabled={!hydrated}>
                    {glossary.loaded ? DOCUMENT_REPLACE : DOCUMENT_LOAD}
                  </button>
                )
              )}
            </div>
            {page.key === "glossary" && admin && open === "glossary" && <GuideLoader runId={runId} doc="glossary" onSaved={() => router.refresh()} />}
          </li>
        ))}
      </ul>
      {admin && facilitators.length > 0 && (
        <>
          <div className={own.headRow}>
            <h3 className={pagesStyles.group}>{COURSE_PAGES_WORDS.forFacilitators}</h3>
            <Chip tone="neutral">{DOCUMENTS_ADMINS}</Chip>
          </div>
          <ul className={own.landed}>
            {facilitators.map((row) => (
              <li key={row.key} className={own.documentRow}>
                <div className={own.reading}>
                  <div className={own.readingText}>
                    <p className={own.readingName}>{row.name}</p>
                    <p className={styles.muted}>{documentLine(row.whose, row.loaded, row.loadedOn)}</p>
                  </div>
                  <button type="button" className={styles.button} aria-expanded={open === row.key} onClick={() => toggle(row.key)} disabled={!hydrated}>
                    {row.loaded ? DOCUMENT_REPLACE : DOCUMENT_LOAD}
                  </button>
                </div>
                {open === row.key && <FacilitatorGuideLoader courseId={courseId} slots={[{ key: row.key, label: row.name, loaded: row.title }]} />}
              </li>
            ))}
          </ul>
        </>
      )}
      {admin && startHere && (
        <details className={pagesStyles.fromMarkdown}>
          <summary>{COURSE_PAGES_WORDS.loadFromMarkdown}</summary>
          <GuideLoader runId={runId} doc="start-here" onSaved={() => router.refresh()} />
        </details>
      )}
    </section>
  );
}
