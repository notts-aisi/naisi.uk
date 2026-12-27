"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import Select from "@/components/ui/Select";
import QuestionText from "@/components/answers/QuestionText";
import { safeReturnPath } from "@/lib/safeReturnPath";
import { QUESTION_MATHS_HINT } from "@/lib/answers/hints";
import { LINKS_HINT } from "@/lib/applications/linkedText";
import {
  CHOICE_TYPES,
  FORM_LIMITS,
  FORM_QUESTION_LABEL,
  FORM_QUESTION_TYPES,
  GOOGLE_ONLY_HINT,
  GOOGLE_ONLY_LABEL,
  WRITTEN_TYPES,
  type FormQuestionType,
} from "@/lib/applications/intakes/formModel";
import type { FormScreen, SectionView } from "@/lib/applications/intakes/formLoad";
import LinkedText from "@/features/applications/kit/LinkedText";
import { Chip, DialogFrame, SavedStatus, Tick, type SaveState } from "@/features/applications/editor/controls";
import { PlusIcon } from "@/features/applications/editor/Icons";
import shared from "@/features/applications/editor/editor.module.css";
import { BuilderError, makeSection, previewText, removeSection, saveSection } from "./formBuilderClient";
import {
  blankQuestion,
  canBeScored,
  countWords,
  inputOf,
  localOf,
  movedWords,
  rebuilt,
  sameSection,
  summaryOf,
  withType,
  type LocalQuestion,
} from "./builderModel";
import styles from "./FormBuilder.module.css";
import { HydratedButton } from "@/components/ui/Hydrated";

/**
 * The form builder for a per-course term, on two screens that share this one
 * component: the term's page (the SHARED sections, an admin's) and an
 * intake's Application form tab (the shared sections read-only, then the
 * course's own, a decider's).
 *
 * Nothing is read or saved from here except through the routes under
 * `/api/admissions/forms/<termId>/course-sets`. A question's maths is drawn
 * from segments the SERVER made: the ones sent with the page and the save, and,
 * once the text moves off what was drawn, ones the preview route makes for it.
 *
 * A locked scope says so in one sentence under the heading, and every field
 * is off (a question can still be opened, to be read). Typing that is not
 * saved is never thrown away silently: leaving the section, adding one or
 * leaving the page asks first.
 */

type Limits = { maxShared: number; maxOwn: number };

const LEAVE_WORDS = "You have changes to this section that are not saved. Leave without saving?";

export default function FormBuilder({ screen, limits, termPage }: { screen: FormScreen; limits: Limits; termPage: string }) {
  const router = useRouter();
  const onIntake = screen.intakeId !== null;
  const [sections, setSections] = useState<SectionView[]>(onIntake ? screen.own : screen.shared);
  const [openId, setOpenId] = useState<string | null>((onIntake ? screen.own : screen.shared)[0]?.id ?? null);
  const [hasGrid, setHasGrid] = useState(screen.hasGrid);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState<(() => void) | null>(null);
  const [said, setSaid] = useState("");
  const lockWhy = onIntake ? screen.intakeLockWhy : screen.sharedLockWhy;
  const locked = lockWhy !== null;
  const canEdit = (onIntake ? screen.canEditOwn : screen.canEditShared) && !locked;
  const cap = onIntake ? limits.maxOwn : limits.maxShared;
  const open = sections.find((section) => section.id === openId) ?? null;
  const nameId = useId();

  // Leaving with unsaved changes asks first: a reload or a closed tab by the
  // browser's own prompt, a link on this site by the dialog below.
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || event.defaultPrevented) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      // Only a path on this site is held back; anything else is the browser's own prompt.
      const path = safeReturnPath(link.getAttribute("href"));
      if (path === null) return;
      event.preventDefault();
      event.stopPropagation();
      setAsking(() => () => router.push(path));
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, router]);

  /** Run an action that would leave the open section, asking first when it has unsaved changes. */
  const guard = (action: () => void) => {
    if (dirty) setAsking(() => action);
    else action();
  };

  async function add() {
    const name = newName.trim();
    if (!name) {
      setProblem("Give the section a name.");
      return;
    }
    try {
      const made = await makeSection(screen.termId, name, screen.intakeId);
      setSections(made.sections);
      setHasGrid(made.hasGrid);
      setOpenId(made.id);
      setNewName("");
      setAdding(false);
      setProblem(null);
      setDirty(false);
    } catch (err) {
      setProblem(err instanceof BuilderError ? err.message : "That did not save. Try again.");
    }
  }

  const onDirty = useCallback((next: boolean) => setDirty(next), []);

  return (
    <div className={styles.builder}>
      {lockWhy && (
        <p role="status" className={styles.locked}>
          {lockWhy}
        </p>
      )}
      <p role="status" className={styles.visuallyHidden}>
        {said}
      </p>
      <DialogFrame
        open={asking !== null}
        title="Leave without saving?"
        width="sm"
        onClose={() => setAsking(null)}
        actions={
          <>
            <HydratedButton type="button" className={`${shared.btn} ${shared.btnQuiet}`} onClick={() => setAsking(null)}>
              Stay here
            </HydratedButton>
            <HydratedButton
              type="button"
              className={`${shared.btn} ${shared.btnCareful}`}
              onClick={() => {
                const go = asking;
                setAsking(null);
                setDirty(false);
                go?.();
              }}
            >
              Leave
            </HydratedButton>
          </>
        }
      >
        <p className={shared.dialogText}>{LEAVE_WORDS}</p>
      </DialogFrame>

      <section className={styles.rail} aria-label="Sections">
        <span className={styles.kicker}>
          {onIntake ? `${screen.intakeName ?? "Course"} · ${screen.termLabel} · Application form` : `${screen.termLabel} · Shared sections`}
        </span>
        <h2 className={styles.railTitle}>Sections</h2>
        <div className={styles.group}>SHARED · every course this term asks these, answered once</div>
        <ul className={styles.list}>
          <li className={styles.row}>
            <Chip>Fixed</Chip>
            <span className={styles.rowName}>About you</span>
            <span className={styles.rowNote}>Sign-up questions</span>
          </li>
          {(onIntake ? screen.shared : sections).map((section) => {
            const current = !onIntake && section.id === openId;
            return (
              <li key={section.id} className={`${styles.row} ${current ? styles.rowCurrent : ""}`}>
                <Chip tone="accent">Shared</Chip>
                {onIntake ? (
                  <span className={styles.rowName}>{section.label}</span>
                ) : (
                  <HydratedButton type="button" className={styles.rowButton} aria-current={current ? "true" : undefined} onClick={() => guard(() => setOpenId(section.id))}>
                    {section.label}
                  </HydratedButton>
                )}
                <span className={styles.rowNote}>{countWords(section.questions.length)}</span>
              </li>
            );
          })}
        </ul>
        {onIntake && (
          <>
            <div className={styles.group}>THIS COURSE ONLY</div>
            <ul className={styles.list}>
              {sections.map((section) => {
                const current = section.id === openId;
                return (
                  <li key={section.id} className={`${styles.row} ${current ? styles.rowCurrent : ""}`}>
                    <span className={styles.courseDot} aria-hidden="true" />
                    <HydratedButton type="button" className={styles.rowButton} aria-current={current ? "true" : undefined} onClick={() => guard(() => setOpenId(section.id))}>
                      {section.label}
                    </HydratedButton>
                    <span className={styles.rowNote}>{section.timeQuestion ? "Time question" : countWords(section.questions.length)}</span>
                  </li>
                );
              })}
              {sections.length === 0 && <li className={styles.rowNote}>No sections of its own yet.</li>}
            </ul>
          </>
        )}
        {canEdit && !adding && (
          <HydratedButton type="button" className={`${shared.btn} ${shared.btnDashed}`} disabled={sections.length >= cap} onClick={() => guard(() => setAdding(true))}>
            <PlusIcon />
            {onIntake ? "Add a section for this course" : "Add a shared section"}
          </HydratedButton>
        )}
        {canEdit && sections.length >= cap && (
          <p className={styles.note}>{onIntake ? `A course takes at most ${cap} sections of its own.` : `A term takes at most ${cap} shared sections.`}</p>
        )}
        {canEdit && adding && (
          <div className={styles.addBox}>
            <label htmlFor={nameId} className={shared.label}>
              Section name
            </label>
            <input id={nameId} className={shared.input} value={newName} maxLength={FORM_LIMITS.setLabel} onChange={(event) => setNewName(event.target.value)} />
            <div className={styles.addActions}>
              <HydratedButton type="button" className={`${shared.btn} ${shared.btnSm}`} onClick={add}>
                Add section
              </HydratedButton>
              <HydratedButton type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} onClick={() => setAdding(false)}>
                Cancel
              </HydratedButton>
            </div>
          </div>
        )}
        {problem && (
          <p role="alert" className={shared.problem}>
            {problem}
          </p>
        )}
        <p className={styles.note}>
          {onIntake ? (
            <>
              {/* The term's page is an admin's: anybody else is told where, with no way there that would turn them away. */}
              Shared sections are edited on the {screen.canEditShared ? <Link href={termPage}>term’s page</Link> : "term’s page"}, by admins, and
              change for every course that term.
              Questions lock for a course once someone has sent an application.
            </>
          ) : (
            <>Shared sections change for every course in the term. Each course adds its own sections on its own Application form tab.</>
          )}
        </p>
      </section>

      <section className={styles.main} aria-label="Section">
        {open ? (
          <SectionEditor
            key={open.id}
            termId={screen.termId}
            section={open}
            siblings={sections}
            onIntake={onIntake}
            canEdit={canEdit}
            readOnly={!canEdit}
            hasGridElsewhere={hasGrid && !open.questions.some((question) => question.type === "grid")}
            onDirty={onDirty}
            onSaid={setSaid}
            onSections={(next, nextHasGrid, nextOpen) => {
              setSections(next);
              setHasGrid(nextHasGrid);
              if (nextOpen !== undefined) setOpenId(nextOpen ?? next[0]?.id ?? null);
            }}
          />
        ) : (
          <div className={`${shared.card} ${shared.empty}`}>
            <h2 className={shared.cardTitle}>No section open</h2>
            <p className={shared.cardNote}>{canEdit ? "Add a section, then add its questions." : "There is nothing to edit here."}</p>
          </div>
        )}
      </section>
    </div>
  );
}

function SectionEditor({
  termId,
  section,
  siblings,
  onIntake,
  canEdit,
  readOnly,
  hasGridElsewhere,
  onDirty,
  onSaid,
  onSections,
}: {
  termId: string;
  section: SectionView;
  siblings: SectionView[];
  onIntake: boolean;
  canEdit: boolean;
  readOnly: boolean;
  hasGridElsewhere: boolean;
  onDirty: (dirty: boolean) => void;
  onSaid: (words: string) => void;
  onSections: (sections: SectionView[], hasGrid: boolean, open?: string | null) => void;
}) {
  const ids = useId();
  const [label, setLabel] = useState(section.label);
  const [intro, setIntro] = useState(section.intro);
  const [timeQuestion, setTimeQuestion] = useState(section.timeQuestion);
  const [questions, setQuestions] = useState<LocalQuestion[]>(() => section.questions.map(localOf));
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [state, setState] = useState<SaveState>("saved");
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const focusMove = useRef<string | null>(null);
  const dragging = useRef<string | null>(null);
  const dirty = !sameSection(section, label, intro, questions, timeQuestion);
  const at = siblings.findIndex((each) => each.id === section.id);
  const timeHeldByOther = siblings.some((other) => other.id !== section.id && other.timeQuestion);

  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);

  // Focus stays on the button that was pressed once a move has reordered the list.
  useEffect(() => {
    if (!focusMove.current) return;
    document.querySelector<HTMLButtonElement>(`button[data-move="${focusMove.current}"]`)?.focus();
    focusMove.current = null;
  }, [questions]);

  const touch = () => {
    setState("waiting");
    setProblem("Not saved yet.");
  };

  async function save() {
    setState("saving");
    setProblem(null);
    const openAt = openKey === null ? null : questions.findIndex((question) => question.key === openKey);
    try {
      const saved = await saveSection(termId, section.id, {
        label,
        intro,
        questions: questions.map(inputOf),
        ...(onIntake ? { timeQuestion } : {}),
      });
      // The questions are rebuilt from what came back, so each carries the id it was given.
      const fresh = saved.sections.find((each) => each.id === section.id);
      if (fresh) {
        const next = rebuilt(fresh, openAt === -1 ? null : openAt);
        setQuestions(next.questions);
        setOpenKey(next.openKey);
        setLabel(fresh.label);
        setIntro(fresh.intro);
        setTimeQuestion(fresh.timeQuestion);
      }
      setState("saved");
      onSections(saved.sections, saved.hasGrid);
    } catch (err) {
      setState("problem");
      setProblem(err instanceof BuilderError ? err.message : "That did not save. Try again.");
    }
  }

  async function moveSection(to: "up" | "down") {
    try {
      const saved = await saveSection(termId, section.id, { move: to });
      onSections(saved.sections, saved.hasGrid);
      const now = saved.sections.findIndex((each) => each.id === section.id) + 1;
      onSaid(movedWords(`Section ${section.label}`, to, now, saved.sections.length));
    } catch (err) {
      setState("problem");
      setProblem(err instanceof BuilderError ? err.message : "That did not save. Try again.");
    }
  }

  async function remove() {
    setRemoving(false);
    try {
      const saved = await removeSection(termId, section.id);
      onSections(saved.sections, saved.hasGrid, null);
    } catch (err) {
      setState("problem");
      setProblem(err instanceof BuilderError ? err.message : "That did not save. Try again.");
    }
  }

  const change = (key: string, patch: Partial<LocalQuestion>) => {
    setQuestions((all) => all.map((q) => (q.key === key ? { ...q, ...patch } : q)));
    touch();
  };
  /** Segments the server made for a question's text: carried onto the question without making the section unsaved. */
  const carry = useCallback((key: string, patch: Partial<LocalQuestion>) => {
    setQuestions((all) => all.map((q) => (q.key === key ? { ...q, ...patch } : q)));
  }, []);
  const shift = (position: number, by: -1 | 1) => {
    const to = position + by;
    if (to < 0 || to >= questions.length) return;
    const next = [...questions];
    [next[position], next[to]] = [next[to], next[position]];
    setQuestions(next);
    focusMove.current = `${questions[position].key}:${by === -1 ? "up" : "down"}`;
    onSaid(movedWords(`Question ${position + 1}`, by === -1 ? "up" : "down", to + 1, questions.length));
    touch();
  };
  const dropOn = (targetKey: string) => {
    const from = dragging.current;
    dragging.current = null;
    if (!from || from === targetKey) return;
    const moving = questions.find((q) => q.key === from);
    if (!moving) return;
    const rest = questions.filter((q) => q.key !== from);
    const place = rest.findIndex((q) => q.key === targetKey);
    const was = questions.findIndex((q) => q.key === from);
    rest.splice(place, 0, moving);
    setQuestions(rest);
    onSaid(movedWords(`Question ${was + 1}`, place < was ? "up" : "down", place + 1, questions.length));
    touch();
  };
  const addQuestion = () => {
    const made = blankQuestion();
    setQuestions((all) => [...all, made]);
    setOpenKey(made.key);
    touch();
  };

  return (
    <div className={styles.editor}>
      <DialogFrame
        open={removing}
        title="Delete this section?"
        width="sm"
        onClose={() => setRemoving(false)}
        actions={
          <>
            <HydratedButton type="button" className={`${shared.btn} ${shared.btnQuiet}`} onClick={() => setRemoving(false)}>
              Keep it
            </HydratedButton>
            <HydratedButton type="button" className={`${shared.btn} ${shared.btnCareful}`} onClick={remove}>
              Delete section
            </HydratedButton>
          </>
        }
      >
        <p className={shared.dialogText}>
          “{section.label}” and its {section.questions.length === 1 ? "question" : "questions"} will be removed.
        </p>
      </DialogFrame>

      <div className={styles.editorHead}>
        <h2 className={styles.editorTitle}>{section.label}</h2>
        {canEdit && (
          <div className={styles.editorTools}>
            <HydratedButton type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} disabled={at <= 0} onClick={() => moveSection("up")} aria-label={`Move ${section.label} up`}>
              Move up
            </HydratedButton>
            <HydratedButton type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} disabled={at === siblings.length - 1} onClick={() => moveSection("down")} aria-label={`Move ${section.label} down`}>
              Move down
            </HydratedButton>
            <HydratedButton type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnCareful}`} onClick={() => setRemoving(true)}>
              Delete section
            </HydratedButton>
          </div>
        )}
      </div>

      <div className={shared.field}>
        <label htmlFor={`${ids}-name`} className={shared.label}>
          Section name
        </label>
        <input id={`${ids}-name`} className={shared.input} value={label} disabled={readOnly} maxLength={FORM_LIMITS.setLabel} onChange={(event) => { setLabel(event.target.value); touch(); }} />
      </div>
      <div className={shared.field}>
        <label htmlFor={`${ids}-intro`} className={shared.label}>
          Section intro (shown above the questions) <span className={shared.optional}>(optional)</span>
        </label>
        <textarea id={`${ids}-intro`} rows={2} className={shared.textarea} value={intro} disabled={readOnly} maxLength={FORM_LIMITS.setIntro} onChange={(event) => { setIntro(event.target.value); touch(); }} aria-describedby={`${ids}-intro-hint`} />
        <p id={`${ids}-intro-hint`} className={shared.hint}>
          {LINKS_HINT}
        </p>
        {intro.trim() && (
          <p className={styles.seen}>
            <span className={styles.seenLabel}>Applicants see</span>
            <LinkedText text={intro} />
          </p>
        )}
      </div>
      {onIntake && (
        <div>
          <Tick
            label="This is the course’s time question: shown in the shared “Time and availability” step, under the grid, and not as a step of its own"
            checked={timeQuestion}
            disabled={readOnly || (timeHeldByOther && !timeQuestion)}
            onChange={(next) => { setTimeQuestion(next); touch(); }}
          />
          {timeHeldByOther && !timeQuestion && <p className={shared.hint}>Another section of this course is already its time question.</p>}
        </div>
      )}

      <ol className={styles.questions}>
        {questions.map((question, position) => {
          const isOpen = openKey === question.key;
          return (
            <li
              key={question.key}
              className={`${styles.question} ${isOpen ? styles.questionOpen : ""}`}
              draggable={canEdit && !isOpen}
              onDragStart={() => { dragging.current = question.key; }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => dropOn(question.key)}
            >
              {isOpen ? (
                <QuestionFields
                  termId={termId}
                  question={question}
                  position={position + 1}
                  count={questions.length}
                  readOnly={readOnly}
                  inCourseSection={onIntake}
                  hasGridElsewhere={hasGridElsewhere}
                  onChange={(patch) => change(question.key, patch)}
                  onCarry={(patch) => carry(question.key, patch)}
                  onMove={(by) => shift(position, by)}
                  onDone={() => setOpenKey(null)}
                  onDelete={() => { setQuestions((all) => all.filter((q) => q.key !== question.key)); setOpenKey(null); touch(); }}
                />
              ) : (
                <div className={styles.questionClosed}>
                  {canEdit && (
                    <span className={styles.grip} aria-hidden="true" title="Drag to reorder">
                      ⋮⋮
                    </span>
                  )}
                  <div className={styles.questionLine}>
                    <strong className={styles.questionTitle}>{summaryOf(question, position + 1)}</strong>
                    <span className={styles.questionText}>
                      {question.text.trim() ? <QuestionText segments={question.segmentsFor === question.text ? question.segments : [{ kind: "text", text: question.text }]} /> : "A question with no text yet"}
                    </span>
                  </div>
                  <div className={styles.questionChips}>
                    <Chip>{FORM_QUESTION_LABEL[question.type]}</Chip>
                    {question.required ? <Chip tone="accent">Required</Chip> : <Chip>Optional</Chip>}
                  </div>
                  <div className={styles.questionTools}>
                    {canEdit && (
                      <>
                        <HydratedButton type="button" data-move={`${question.key}:up`} className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} onClick={() => shift(position, -1)} disabled={position === 0} aria-label={`Move question ${position + 1} up`}>
                          ↑
                        </HydratedButton>
                        <HydratedButton type="button" data-move={`${question.key}:down`} className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} onClick={() => shift(position, 1)} disabled={position === questions.length - 1} aria-label={`Move question ${position + 1} down`}>
                          ↓
                        </HydratedButton>
                      </>
                    )}
                    <HydratedButton type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} onClick={() => setOpenKey(question.key)} aria-label={`${canEdit ? "Edit" : "Read"} question ${position + 1}`}>
                      {canEdit ? "Edit" : "Read"}
                    </HydratedButton>
                  </div>
                  {canEdit && position === 0 && <span className={styles.hintRight}>Drag a row, or use ↑ ↓</span>}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {canEdit && (
        <div className={styles.footer}>
          <HydratedButton type="button" className={`${shared.btn} ${shared.btnDashed}`} disabled={questions.length >= FORM_LIMITS.maxQuestionsPerSet} onClick={addQuestion}>
            <PlusIcon />
            Add a question
          </HydratedButton>
          {questions.length >= FORM_LIMITS.maxQuestionsPerSet && <p className={shared.hint}>A section holds at most {FORM_LIMITS.maxQuestionsPerSet} questions.</p>}
          <div className={styles.saveRow}>
            <HydratedButton type="button" className={shared.btn} disabled={!dirty || state === "saving"} onClick={save}>
              Save section
            </HydratedButton>
            <SavedStatus state={dirty && state === "saved" ? "waiting" : state} problem={problem} />
          </div>
        </div>
      )}
    </div>
  );
}

function QuestionFields({
  termId,
  question,
  position,
  count,
  readOnly,
  inCourseSection,
  hasGridElsewhere,
  onChange,
  onCarry,
  onMove,
  onDone,
  onDelete,
}: {
  termId: string;
  question: LocalQuestion;
  position: number;
  count: number;
  readOnly: boolean;
  inCourseSection: boolean;
  hasGridElsewhere: boolean;
  onChange: (patch: Partial<LocalQuestion>) => void;
  onCarry: (patch: Partial<LocalQuestion>) => void;
  onMove: (by: -1 | 1) => void;
  onDone: () => void;
  onDelete: () => void;
}) {
  const ids = useId();
  const written = WRITTEN_TYPES.includes(question.type);
  const choices = CHOICE_TYPES.includes(question.type);
  const [previewFailed, setPreviewFailed] = useState(false);

  // The preview asks the server for the text's segments once typing pauses,
  // and carries them onto the question so the closed row draws them too.
  // Until it answers the text is drawn plain: maths is never drawn here. A
  // failure says so and tries again on the next change.
  const text = question.text;
  const drawnFor = question.segmentsFor;
  useEffect(() => {
    if (text === drawnFor) return;
    let current = true;
    const timer = window.setTimeout(() => {
      previewText(termId, text)
        .then((made) => {
          if (!current) return;
          setPreviewFailed(false);
          onCarry({ segments: made.segments, segmentsFor: text });
        })
        .catch(() => {
          if (current) setPreviewFailed(true);
        });
    }, 350);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [text, drawnFor, termId, onCarry]);

  const shown = drawnFor === text ? question.segments : [{ kind: "text" as const, text }];
  const number = (value: string) => {
    const digits = value.replace(/\D/g, "");
    return digits ? Number(digits) : null;
  };
  const options = question.options;

  return (
    <div className={styles.fields}>
      <div className={styles.fieldsHead}>
        <strong>Question {position}</strong>
        <span className={styles.hintRight}>{readOnly ? "Locked: you can read it here" : "Close the question to drag it, or use Move up and Move down"}</span>
      </div>
      <div className={shared.field}>
        <label htmlFor={`${ids}-text`} className={shared.label}>
          Question
        </label>
        <textarea id={`${ids}-text`} rows={3} className={`${shared.textarea} ${styles.mono}`} value={question.text} disabled={readOnly} maxLength={FORM_LIMITS.questionText} autoFocus onChange={(event) => onChange({ text: event.target.value })} />
      </div>
      <div className={styles.seenBox}>
        <span className={styles.seenLabel}>Applicants see</span>
        {question.text.trim() ? <QuestionText segments={shown} /> : <span className={styles.rowNote}>Nothing yet</span>}
      </div>
      {previewFailed && (
        <p role="status" className={shared.problem}>
          The preview did not load. Your text is kept as typed.
        </p>
      )}
      <p className={shared.hint}>{QUESTION_MATHS_HINT}</p>

      <div className={styles.grid}>
        <div className={shared.field}>
          <label htmlFor={`${ids}-type`} className={shared.label}>
            Type
          </label>
          <Select id={`${ids}-type`} className={shared.select} value={question.type} disabled={readOnly} onChange={(event) => onChange(withType(question, event.target.value as FormQuestionType))}>
            {FORM_QUESTION_TYPES.filter((type) => type !== "grid" || !inCourseSection || question.type === "grid").map((type) => (
              <option key={type} value={type} disabled={type === "grid" && hasGridElsewhere && question.type !== "grid"}>
                {FORM_QUESTION_LABEL[type]}
              </option>
            ))}
          </Select>
          {hasGridElsewhere && question.type !== "grid" && !inCourseSection && <p className={shared.hint}>This term already has its availability grid.</p>}
        </div>
        {written && (
          <>
            <div className={shared.field}>
              <label htmlFor={`${ids}-min`} className={shared.label}>
                At least (words)
              </label>
              <input id={`${ids}-min`} inputMode="numeric" className={shared.input} value={question.minWords === null ? "" : String(question.minWords)} disabled={readOnly} maxLength={4} onChange={(event) => onChange({ minWords: number(event.target.value) })} />
            </div>
            <div className={shared.field}>
              <label htmlFor={`${ids}-max`} className={shared.label}>
                At most (words)
              </label>
              <input id={`${ids}-max`} inputMode="numeric" className={shared.input} value={question.maxWords === null ? "" : String(question.maxWords)} disabled={readOnly} maxLength={4} onChange={(event) => onChange({ maxWords: number(event.target.value) })} />
            </div>
          </>
        )}
        <div className={styles.ticks}>
          <Tick label="Required" checked={question.required} disabled={readOnly} onChange={(required) => onChange({ required })} />
          {canBeScored(question.type) && <Tick label="Scored, 1 to 5" checked={question.scored} disabled={readOnly} onChange={(scored) => onChange({ scored })} />}
          {question.type === "link" && <Tick label={GOOGLE_ONLY_LABEL} checked={question.googleOnly === true} disabled={readOnly} onChange={(googleOnly) => onChange({ googleOnly })} />}
        </div>
        {question.type === "link" && <p className={shared.hint}>{GOOGLE_ONLY_HINT}</p>}
      </div>

      <div className={shared.field}>
        <label htmlFor={`${ids}-help`} className={shared.label}>
          Help text <span className={shared.optional}>(optional)</span>
        </label>
        <input id={`${ids}-help`} className={shared.input} value={question.help} disabled={readOnly} maxLength={FORM_LIMITS.questionHelp} onChange={(event) => onChange({ help: event.target.value })} aria-describedby={`${ids}-help-hint`} />
        <p id={`${ids}-help-hint`} className={shared.hint}>
          {LINKS_HINT}
        </p>
      </div>

      {choices && (
        <fieldset className={shared.fieldset}>
          <legend className={shared.label}>Options</legend>
          <ol className={styles.options}>
            {options.map((option, at) => (
              <li key={at} className={styles.option}>
                <input className={shared.input} aria-label={`Option ${at + 1}`} value={option} disabled={readOnly} maxLength={FORM_LIMITS.optionText} onChange={(event) => onChange({ options: options.map((each, index) => (index === at ? event.target.value : each)) })} />
                {!readOnly && (
                  <HydratedButton type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} disabled={options.length <= FORM_LIMITS.minOptions} onClick={() => onChange({ options: options.filter((_, index) => index !== at) })} aria-label={`Remove option ${at + 1}`}>
                    Remove
                  </HydratedButton>
                )}
              </li>
            ))}
          </ol>
          {!readOnly && (
            <HydratedButton type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} disabled={options.length >= FORM_LIMITS.maxOptions} onClick={() => onChange({ options: [...options, ""] })}>
              <PlusIcon />
              Add an option
            </HydratedButton>
          )}
          <p className={shared.hint}>
            {options.length >= FORM_LIMITS.maxOptions
              ? `A choice question takes at most ${FORM_LIMITS.maxOptions} options.`
              : options.length <= FORM_LIMITS.minOptions
                ? `A choice question needs at least ${FORM_LIMITS.minOptions} options.`
                : `A choice question takes ${FORM_LIMITS.minOptions} to ${FORM_LIMITS.maxOptions} options.`}
          </p>
        </fieldset>
      )}

      <div className={styles.fieldsFoot}>
        <HydratedButton type="button" className={`${shared.btn} ${shared.btnSm}`} onClick={onDone}>
          Done
        </HydratedButton>
        {!readOnly && (
          <>
            <HydratedButton type="button" data-move={`${question.key}:up`} className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} disabled={position === 1} onClick={() => onMove(-1)}>
              Move up
            </HydratedButton>
            <HydratedButton type="button" data-move={`${question.key}:down`} className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} disabled={position === count} onClick={() => onMove(1)}>
              Move down
            </HydratedButton>
            <HydratedButton type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnCareful}`} onClick={onDelete}>
              Delete question
            </HydratedButton>
          </>
        )}
      </div>
    </div>
  );
}
