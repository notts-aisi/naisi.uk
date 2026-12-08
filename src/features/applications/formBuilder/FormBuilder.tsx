"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import Select from "@/components/ui/Select";
import QuestionText from "@/components/answers/QuestionText";
import { QUESTION_MATHS_HINT } from "@/lib/answers/hints";
import { LINKS_HINT } from "@/lib/applications/linkedText";
import {
  CHOICE_TYPES,
  FORM_LIMITS,
  FORM_QUESTION_LABEL,
  FORM_QUESTION_TYPES,
  WRITTEN_TYPES,
  type FormQuestionType,
} from "@/lib/applications/intakes/formModel";
import type { FormScreen, SectionView } from "@/lib/applications/intakes/formLoad";
import LinkedText from "@/features/applications/kit/LinkedText";
import { Chip, SavedStatus, Tick, type SaveState } from "@/features/applications/editor/controls";
import { PlusIcon } from "@/features/applications/editor/Icons";
import shared from "@/features/applications/editor/editor.module.css";
import {
  BuilderError,
  makeSection,
  previewText,
  removeSection,
  saveSection,
} from "./formBuilderClient";
import {
  blankQuestion,
  canBeScored,
  countWords,
  inputOf,
  localOf,
  sameSection,
  summaryOf,
  withType,
  type LocalQuestion,
} from "./builderModel";
import styles from "./FormBuilder.module.css";

/**
 * The form builder for a per-course term, on two screens that share this one
 * component: the term's page (the SHARED sections, an admin's) and an
 * intake's Application form tab (the shared sections read-only, then the
 * course's own, a decider's).
 *
 * Nothing is read or saved from here except through the routes under
 * `/api/admissions/forms/<termId>/course-sets`. A question's maths is drawn
 * from segments the SERVER made: the ones sent with the page, and, once the
 * text moves off what was saved, ones the preview route makes for it.
 *
 * A locked scope says so in one sentence and every control is off.
 */

type Limits = { maxShared: number; maxOwn: number };

export default function FormBuilder({ screen, limits, termPage }: { screen: FormScreen; limits: Limits; termPage: string }) {
  const onIntake = screen.intakeId !== null;
  // The sections this screen edits: the term's shared ones on the term's page, the course's own on an intake's.
  const [sections, setSections] = useState<SectionView[]>(onIntake ? screen.own : screen.shared);
  const [openId, setOpenId] = useState<string | null>((onIntake ? screen.own : screen.shared)[0]?.id ?? null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const locked = onIntake ? screen.intakeLocked : screen.sharedLocked;
  const canEdit = (onIntake ? screen.canEditOwn : screen.canEditShared) && !locked;
  const cap = onIntake ? limits.maxOwn : limits.maxShared;
  const open = sections.find((section) => section.id === openId) ?? null;
  const nameId = useId();

  async function add() {
    const name = newName.trim();
    if (!name) {
      setProblem("Give the section a name.");
      return;
    }
    try {
      const made = await makeSection(screen.termId, name, screen.intakeId);
      setSections(made.sections);
      setOpenId(made.id);
      setNewName("");
      setAdding(false);
      setProblem(null);
    } catch (err) {
      setProblem(err instanceof BuilderError ? err.message : "That did not save. Try again.");
    }
  }

  return (
    <div className={styles.builder}>
      <section className={styles.rail} aria-label="Sections">
        <span className={styles.kicker}>
          {onIntake ? `${screen.intakeName ?? "Course"} · ${screen.termLabel} · Application form` : `${screen.termLabel} · Shared sections`}
        </span>
        <h2 className={styles.railTitle}>Sections</h2>
        <div className={styles.group}>
          {onIntake ? "SHARED · every course this term asks these, answered once" : "SHARED · every course this term asks these, answered once"}
        </div>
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
                  <button type="button" className={styles.rowButton} aria-current={current ? "true" : undefined} onClick={() => setOpenId(section.id)}>
                    {section.label}
                  </button>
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
                    <button type="button" className={styles.rowButton} aria-current={current ? "true" : undefined} onClick={() => setOpenId(section.id)}>
                      {section.label}
                    </button>
                    <span className={styles.rowNote}>{section.timeQuestion ? "Time question" : countWords(section.questions.length)}</span>
                  </li>
                );
              })}
              {sections.length === 0 && <li className={styles.rowNote}>No sections of its own yet.</li>}
            </ul>
          </>
        )}
        {canEdit && !adding && (
          <button type="button" className={`${shared.btn} ${shared.btnDashed}`} disabled={sections.length >= cap} onClick={() => setAdding(true)}>
            <PlusIcon />
            {onIntake ? "Add a section for this course" : "Add a shared section"}
          </button>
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
              <button type="button" className={`${shared.btn} ${shared.btnSm}`} onClick={add}>
                Add section
              </button>
              <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} onClick={() => setAdding(false)}>
                Cancel
              </button>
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
              Shared sections are edited on the <Link href={termPage}>term’s page</Link>, by admins, and change for every course that term.
              Questions lock for a course once someone has sent an application.
            </>
          ) : (
            <>Shared sections change for every course in the term. Each course adds its own sections on its own Application form tab.</>
          )}
        </p>
        {locked && (
          <p role="status" className={styles.locked}>
            {onIntake
              ? "An application to this course has been sent, so its questions are locked."
              : "An application to a course in this term has been sent, so the questions every course asks are locked."}
          </p>
        )}
      </section>

      <section className={styles.main} aria-label="Section">
        {open ? (
          <SectionEditor
            key={open.id}
            termId={screen.termId}
            section={open}
            first={sections[0]?.id === open.id}
            last={sections[sections.length - 1]?.id === open.id}
            onIntake={onIntake}
            canEdit={canEdit}
            hasGridElsewhere={screen.hasGrid}
            onSections={(next, nextOpen) => {
              setSections(next);
              setOpenId(nextOpen ?? next[0]?.id ?? null);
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
  first,
  last,
  onIntake,
  canEdit,
  hasGridElsewhere,
  onSections,
}: {
  termId: string;
  section: SectionView;
  first: boolean;
  last: boolean;
  onIntake: boolean;
  canEdit: boolean;
  hasGridElsewhere: boolean;
  onSections: (sections: SectionView[], open?: string | null) => void;
}) {
  const ids = useId();
  const [label, setLabel] = useState(section.label);
  const [intro, setIntro] = useState(section.intro);
  const [timeQuestion, setTimeQuestion] = useState(section.timeQuestion);
  const [questions, setQuestions] = useState<LocalQuestion[]>(() => section.questions.map(localOf));
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [state, setState] = useState<SaveState>("saved");
  const [problem, setProblem] = useState<string | null>(null);
  const dragging = useRef<string | null>(null);
  const dirty = !sameSection(section, label, intro, questions, timeQuestion);

  const touch = () => {
    setState("waiting");
    setProblem("Not saved yet.");
  };

  async function save() {
    setState("saving");
    setProblem(null);
    try {
      const saved = await saveSection(termId, section.id, {
        label,
        intro,
        questions: questions.map(inputOf),
        ...(onIntake ? { timeQuestion } : {}),
      });
      setState("saved");
      onSections(saved.sections, section.id);
    } catch (err) {
      setState("problem");
      setProblem(err instanceof BuilderError ? err.message : "That did not save. Try again.");
    }
  }

  async function move(to: "up" | "down") {
    try {
      const saved = await saveSection(termId, section.id, { move: to });
      onSections(saved.sections, section.id);
    } catch (err) {
      setState("problem");
      setProblem(err instanceof BuilderError ? err.message : "That did not save. Try again.");
    }
  }

  async function remove() {
    if (!window.confirm(`Delete the section “${section.label}” and its questions?`)) return;
    try {
      const saved = await removeSection(termId, section.id);
      onSections(saved.sections, null);
    } catch (err) {
      setState("problem");
      setProblem(err instanceof BuilderError ? err.message : "That did not save. Try again.");
    }
  }

  const change = (key: string, patch: Partial<LocalQuestion>) => {
    setQuestions((all) => all.map((q) => (q.key === key ? { ...q, ...patch } : q)));
    touch();
  };
  const shift = (at: number, by: -1 | 1) => {
    setQuestions((all) => {
      const to = at + by;
      if (to < 0 || to >= all.length) return all;
      const next = [...all];
      [next[at], next[to]] = [next[to], next[at]];
      return next;
    });
    touch();
  };
  const dropOn = (targetKey: string) => {
    const from = dragging.current;
    dragging.current = null;
    if (!from || from === targetKey) return;
    setQuestions((all) => {
      const moving = all.find((q) => q.key === from);
      if (!moving) return all;
      const rest = all.filter((q) => q.key !== from);
      const at = rest.findIndex((q) => q.key === targetKey);
      rest.splice(at, 0, moving);
      return rest;
    });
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
      <div className={styles.editorHead}>
        <h2 className={styles.editorTitle}>{section.label}</h2>
        {canEdit && (
          <div className={styles.editorTools}>
            <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} disabled={first} onClick={() => move("up")} aria-label={`Move ${section.label} up`}>
              Move up
            </button>
            <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} disabled={last} onClick={() => move("down")} aria-label={`Move ${section.label} down`}>
              Move down
            </button>
            <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnCareful}`} onClick={remove}>
              Delete section
            </button>
          </div>
        )}
      </div>

      <div className={shared.field}>
        <label htmlFor={`${ids}-name`} className={shared.label}>
          Section name
        </label>
        <input id={`${ids}-name`} className={shared.input} value={label} disabled={!canEdit} maxLength={FORM_LIMITS.setLabel} onChange={(event) => { setLabel(event.target.value); touch(); }} />
      </div>
      <div className={shared.field}>
        <label htmlFor={`${ids}-intro`} className={shared.label}>
          Section intro (shown above the questions) <span className={shared.optional}>(optional)</span>
        </label>
        <textarea id={`${ids}-intro`} rows={2} className={shared.textarea} value={intro} disabled={!canEdit} maxLength={FORM_LIMITS.setIntro} onChange={(event) => { setIntro(event.target.value); touch(); }} aria-describedby={`${ids}-intro-hint`} />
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
        <Tick
          label="This is the course’s time question: shown in the shared “Time and availability” step, under the grid, and not as a step of its own"
          checked={timeQuestion}
          disabled={!canEdit}
          onChange={(next) => { setTimeQuestion(next); touch(); }}
        />
      )}

      <ol className={styles.questions}>
        {questions.map((question, at) => {
          const isOpen = openKey === question.key && canEdit;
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
                  position={at + 1}
                  count={questions.length}
                  hasGridElsewhere={hasGridElsewhere}
                  onChange={(patch) => change(question.key, patch)}
                  onMove={(by) => shift(at, by)}
                  onDone={() => setOpenKey(null)}
                  onDelete={() => { setQuestions((all) => all.filter((q) => q.key !== question.key)); setOpenKey(null); touch(); }}
                />
              ) : (
                <div className={styles.questionClosed}>
                  <div className={styles.questionLine}>
                    <strong className={styles.questionTitle}>{summaryOf(question, at + 1)}</strong>
                    <span className={styles.questionText}>
                      {question.text.trim() ? <QuestionText segments={question.segmentsFor === question.text ? question.segments : [{ kind: "text", text: question.text }]} /> : "A question with no text yet"}
                    </span>
                  </div>
                  <div className={styles.questionChips}>
                    <Chip>{FORM_QUESTION_LABEL[question.type]}</Chip>
                    {question.required ? <Chip tone="accent">Required</Chip> : <Chip>Optional</Chip>}
                  </div>
                  {canEdit && (
                    <div className={styles.questionTools}>
                      <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} onClick={() => shift(at, -1)} disabled={at === 0} aria-label={`Move question ${at + 1} up`}>
                        ↑
                      </button>
                      <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} onClick={() => shift(at, 1)} disabled={at === questions.length - 1} aria-label={`Move question ${at + 1} down`}>
                        ↓
                      </button>
                      <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} onClick={() => setOpenKey(question.key)} aria-label={`Edit question ${at + 1}`}>
                        Edit
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {canEdit && (
        <div className={styles.footer}>
          <button type="button" className={`${shared.btn} ${shared.btnDashed}`} disabled={questions.length >= FORM_LIMITS.maxQuestionsPerSet} onClick={addQuestion}>
            <PlusIcon />
            Add a question
          </button>
          <div className={styles.saveRow}>
            <button type="button" className={shared.btn} disabled={!dirty || state === "saving"} onClick={save}>
              Save section
            </button>
            <SavedStatus state={state} problem={problem} />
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
  hasGridElsewhere,
  onChange,
  onMove,
  onDone,
  onDelete,
}: {
  termId: string;
  question: LocalQuestion;
  position: number;
  count: number;
  hasGridElsewhere: boolean;
  onChange: (patch: Partial<LocalQuestion>) => void;
  onMove: (by: -1 | 1) => void;
  onDone: () => void;
  onDelete: () => void;
}) {
  const ids = useId();
  const written = WRITTEN_TYPES.includes(question.type);
  const choices = CHOICE_TYPES.includes(question.type);
  const [segments, setSegments] = useState(question.segments);
  const [segmentsFor, setSegmentsFor] = useState(question.segmentsFor);

  // The preview asks the server for the text's segments once typing pauses.
  // Until it answers, the text is drawn plain: maths is never drawn here.
  useEffect(() => {
    if (question.text === segmentsFor) return;
    const timer = window.setTimeout(() => {
      previewText(termId, question.text)
        .then((made) => {
          setSegments(made.segments);
          setSegmentsFor(question.text);
        })
        .catch(() => {
          setSegments([{ kind: "text", text: question.text }]);
          setSegmentsFor(question.text);
        });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [question.text, segmentsFor, termId]);

  const shown = segmentsFor === question.text ? segments : [{ kind: "text" as const, text: question.text }];
  const number = (value: string) => {
    const digits = value.replace(/\D/g, "");
    return digits ? Number(digits) : null;
  };
  const options = question.options;

  return (
    <div className={styles.fields}>
      <div className={styles.fieldsHead}>
        <strong>Question {position}</strong>
        <span className={styles.hintRight}>Drag to reorder · ↑ ↓</span>
      </div>
      <div className={shared.field}>
        <label htmlFor={`${ids}-text`} className={shared.label}>
          Question
        </label>
        <textarea id={`${ids}-text`} rows={3} className={`${shared.textarea} ${styles.mono}`} value={question.text} maxLength={FORM_LIMITS.questionText} autoFocus onChange={(event) => onChange({ text: event.target.value })} />
      </div>
      <div className={styles.seenBox}>
        <span className={styles.seenLabel}>Applicants see</span>
        {question.text.trim() ? <QuestionText segments={shown} /> : <span className={styles.rowNote}>Nothing yet</span>}
      </div>
      <p className={shared.hint}>{QUESTION_MATHS_HINT}</p>

      <div className={styles.grid}>
        <div className={shared.field}>
          <label htmlFor={`${ids}-type`} className={shared.label}>
            Type
          </label>
          <Select id={`${ids}-type`} className={shared.select} value={question.type} onChange={(event) => onChange(withType(question, event.target.value as FormQuestionType))}>
            {FORM_QUESTION_TYPES.map((type) => (
              <option key={type} value={type} disabled={type === "grid" && hasGridElsewhere && question.type !== "grid"}>
                {FORM_QUESTION_LABEL[type]}
              </option>
            ))}
          </Select>
        </div>
        {written && (
          <>
            <div className={shared.field}>
              <label htmlFor={`${ids}-min`} className={shared.label}>
                At least (words)
              </label>
              <input id={`${ids}-min`} inputMode="numeric" className={shared.input} value={question.minWords === null ? "" : String(question.minWords)} maxLength={4} onChange={(event) => onChange({ minWords: number(event.target.value) })} />
            </div>
            <div className={shared.field}>
              <label htmlFor={`${ids}-max`} className={shared.label}>
                At most (words)
              </label>
              <input id={`${ids}-max`} inputMode="numeric" className={shared.input} value={question.maxWords === null ? "" : String(question.maxWords)} maxLength={4} onChange={(event) => onChange({ maxWords: number(event.target.value) })} />
            </div>
          </>
        )}
        <div className={styles.ticks}>
          <Tick label="Required" checked={question.required} onChange={(required) => onChange({ required })} />
          {canBeScored(question.type) && <Tick label="Scored, 1 to 5" checked={question.scored} onChange={(scored) => onChange({ scored })} />}
        </div>
      </div>

      <div className={shared.field}>
        <label htmlFor={`${ids}-help`} className={shared.label}>
          Help text <span className={shared.optional}>(optional)</span>
        </label>
        <input id={`${ids}-help`} className={shared.input} value={question.help} maxLength={FORM_LIMITS.questionHelp} onChange={(event) => onChange({ help: event.target.value })} aria-describedby={`${ids}-help-hint`} />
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
                <input className={shared.input} aria-label={`Option ${at + 1}`} value={option} maxLength={FORM_LIMITS.optionText} onChange={(event) => onChange({ options: options.map((each, index) => (index === at ? event.target.value : each)) })} />
                <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} disabled={options.length <= FORM_LIMITS.minOptions} onClick={() => onChange({ options: options.filter((_, index) => index !== at) })} aria-label={`Remove option ${at + 1}`}>
                  Remove
                </button>
              </li>
            ))}
          </ol>
          <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} disabled={options.length >= FORM_LIMITS.maxOptions} onClick={() => onChange({ options: [...options, ""] })}>
            <PlusIcon />
            Add an option
          </button>
        </fieldset>
      )}

      <div className={styles.fieldsFoot}>
        <button type="button" className={`${shared.btn} ${shared.btnSm}`} onClick={onDone}>
          Done
        </button>
        <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} disabled={position === 1} onClick={() => onMove(-1)}>
          Move up
        </button>
        <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnQuiet}`} disabled={position === count} onClick={() => onMove(1)}>
          Move down
        </button>
        <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.btnCareful}`} onClick={onDelete}>
          Delete question
        </button>
      </div>
    </div>
  );
}
