"use client";

import { useState } from "react";
import { Field, Input, Textarea } from "@/components/ui/Input";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import Switch from "@/components/ui/Switch";
import { FIELD_KEYS, LIMITS, LINK_KEYS, type FieldKey, type TestimonialField } from "@/lib/testimonials/model";
import type { AdminTestimonial } from "@/lib/testimonials/store";
import { FIELD_LABELS, SCREEN } from "@/lib/testimonials/words";
import {
  addTestimonialRequest,
  changeTestimonialRequest,
  deleteTestimonialRequest,
  reorderRequest,
} from "./testimonialRequests";
import styles from "./TestimonialsTab.module.css";

type Props = { courseId: string; courseTitle: string; initial: AdminTestimonial[] };

const NEW = "new";

function whoOf(t: AdminTestimonial): string {
  return t.fields.name.value || SCREEN.previewWho;
}

function moved(ids: string[], from: number, to: number): string[] {
  const next = [...ids];
  const [one] = next.splice(from, 1);
  next.splice(to, 0, one);
  return next;
}

/**
 * The Testimonials tab on a course's admin page. Admins only (the page and
 * every route behind these buttons ask again). The list sets the order they
 * drift past in, by dragging or by buttons; one is open at a time to edit.
 */
export default function TestimonialsTab({ courseId, courseTitle, initial }: Props) {
  const [list, setList] = useState(initial);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  async function applyOrder(ids: string[]) {
    const before = list;
    setList(ids.map((id) => before.find((t) => t.id === id)!));
    setError(null);
    try {
      setList((await reorderRequest(courseId, ids)).testimonials);
    } catch (err) {
      setList(before);
      setError(err instanceof Error ? err.message : SCREEN.orderFailed);
    }
  }

  const ids = list.map((t) => t.id);
  const open = openId === NEW ? null : (list.find((t) => t.id === openId) ?? null);

  return (
    <div className={styles.wrap}>
      <section className={styles.listColumn} aria-labelledby="testimonials-title">
        <span className={styles.eyebrow}>{SCREEN.eyebrow}</span>
        <h2 id="testimonials-title" className={styles.title}>{SCREEN.title}</h2>
        <Button onClick={() => setOpenId(NEW)} disabled={list.length >= LIMITS.perCourse}>
          {SCREEN.add}
        </Button>
        {error && <Notice tone="warning" role="alert">{error}</Notice>}
        {list.length === 0 && <p className={styles.note}>{SCREEN.empty}</p>}
        <ul className={styles.list}>
          {list.map((t, index) => (
            <li
              key={t.id}
              className={`${styles.item} ${t.id === openId ? styles.itemOpen : ""}`}
              draggable
              onDragStart={() => setDragging(t.id)}
              onDragEnd={() => setDragging(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                const from = dragging ? ids.indexOf(dragging) : -1;
                setDragging(null);
                if (from >= 0 && from !== index) void applyOrder(moved(ids, from, index));
              }}
            >
              <button type="button" className={styles.itemOpenButton} onClick={() => setOpenId(t.id)} aria-pressed={t.id === openId}>
                <span className={styles.itemHead}>
                  <strong>{whoOf(t)}</strong>
                  <span className={`${styles.pill} ${t.published ? styles.pillOn : ""}`}>
                    {t.published ? SCREEN.published : SCREEN.hidden}
                  </span>
                </span>
                <span className={styles.excerpt}>{t.quote}</span>
              </button>
              <span className={styles.moves}>
                <button type="button" className={styles.move} disabled={index === 0} onClick={() => void applyOrder(moved(ids, index, index - 1))} aria-label={`${SCREEN.moveUp}: ${whoOf(t)}`}>↑</button>
                <button type="button" className={styles.move} disabled={index === list.length - 1} onClick={() => void applyOrder(moved(ids, index, index + 1))} aria-label={`${SCREEN.moveDown}: ${whoOf(t)}`}>↓</button>
              </span>
            </li>
          ))}
        </ul>
        <p className={styles.note}>{SCREEN.listNote}</p>
      </section>

      {(openId === NEW || open) && (
        <Editor
          key={openId ?? ""}
          courseId={courseId}
          courseTitle={courseTitle}
          saved={open}
          onList={(next, id) => {
            setList(next);
            if (id) setOpenId(id);
          }}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

type Draft = {
  quote: string;
  intakeLabel: string;
  published: boolean;
  consentOn: string;
  consentHow: string;
  fields: Record<FieldKey, TestimonialField>;
  reason: string;
};

function draftOf(saved: AdminTestimonial | null): Draft {
  const blank = { value: "", shown: false };
  return {
    quote: saved?.quote ?? "",
    intakeLabel: saved?.intakeLabel ?? "",
    published: saved?.published ?? false,
    consentOn: saved?.consent.on ?? "",
    consentHow: saved?.consent.how ?? "",
    fields: saved
      ? structuredClone(saved.fields)
      : { name: { ...blank }, school: { ...blank }, year: { ...blank }, courseTerm: { ...blank }, linkedin: { ...blank }, website: { ...blank } },
    reason: "",
  };
}

function Editor({
  courseId,
  courseTitle,
  saved,
  onList,
  onClose,
}: {
  courseId: string;
  courseTitle: string;
  saved: AdminTestimonial | null;
  onList: (next: AdminTestimonial[], id?: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(() => draftOf(saved));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "info" | "warning"; text: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState("");

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const setField = (key: FieldKey, patch: Partial<TestimonialField>) =>
    setDraft((d) => ({ ...d, fields: { ...d.fields, [key]: { ...d.fields[key], ...patch } } }));

  const turningOff = saved ? FIELD_KEYS.filter((key) => saved.fields[key].shown && !draft.fields[key].shown) : [];
  const needsReason = turningOff.length > 0;

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      if (!saved) {
        const result = await addTestimonialRequest(courseId, {
          quote: draft.quote,
          intakeLabel: draft.intakeLabel,
          published: draft.published,
          consent: { on: draft.consentOn, how: draft.consentHow },
          fields: draft.fields,
        });
        onList(result.testimonials, result.id);
      } else {
        const fields: Record<string, Partial<TestimonialField>> = {};
        for (const key of FIELD_KEYS) {
          const was = saved.fields[key];
          const now = draft.fields[key];
          const change: Partial<TestimonialField> = {};
          if (now.value !== was.value) change.value = now.value;
          if (now.shown !== was.shown) change.shown = now.shown;
          if (Object.keys(change).length > 0) fields[key] = change;
        }
        const body: Record<string, unknown> = { fields, reason: draft.reason };
        if (draft.quote !== saved.quote) body.quote = draft.quote;
        if (draft.intakeLabel !== saved.intakeLabel) body.intakeLabel = draft.intakeLabel;
        if (draft.published !== saved.published) body.published = draft.published;
        const consent: Record<string, string> = {};
        if (draft.consentOn !== saved.consent.on) consent.on = draft.consentOn;
        if (draft.consentHow !== saved.consent.how) consent.how = draft.consentHow;
        if (Object.keys(consent).length > 0) body.consent = consent;
        const result = await changeTestimonialRequest(courseId, saved.id, body);
        onList(result.testimonials);
        setDraft((d) => ({ ...d, reason: "" }));
      }
      setMessage({ tone: "info", text: SCREEN.saved });
    } catch (err) {
      setMessage({ tone: "warning", text: err instanceof Error ? err.message : SCREEN.saveFailed });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!saved) return;
    setBusy(true);
    try {
      const result = await deleteTestimonialRequest(courseId, saved.id, typed);
      setDeleting(false);
      onList(result.testimonials);
      onClose();
    } catch (err) {
      setMessage({ tone: "warning", text: err instanceof Error ? err.message : SCREEN.saveFailed });
      setDeleting(false);
    } finally {
      setBusy(false);
    }
  }

  const heading = !saved
    ? SCREEN.newTitle
    : saved.fields.name.value
      ? `${saved.fields.name.value}${SCREEN.editTitleSuffix}`
      : SCREEN.editTitleAnonymous;
  const term = draft.intakeLabel || "…";

  return (
    <section className={styles.editor} aria-labelledby="testimonial-editor-title">
      <div className={styles.editorHead}>
        <h2 id="testimonial-editor-title" className={styles.editorTitle}>{heading}</h2>
        <Switch checked={draft.published} onChange={(published) => set({ published })} label={SCREEN.published} />
      </div>

      <Field id="t-quote" label={SCREEN.quoteLabel} hint={`${SCREEN.quoteHint} ${draft.quote.length}/${LIMITS.quote}`}>
        <Textarea id="t-quote" rows={4} maxLength={LIMITS.quote} value={draft.quote} onChange={(e) => set({ quote: e.target.value })} />
      </Field>
      <Field id="t-term" label={SCREEN.termLabel} hint={SCREEN.termHint}>
        <Input id="t-term" maxLength={LIMITS.intakeLabel} value={draft.intakeLabel} onChange={(e) => set({ intakeLabel: e.target.value })} />
      </Field>

      <div className={styles.shows}>
        <strong>{SCREEN.showsHeading}</strong>
        <span className={styles.note}>{SCREEN.showsNote(courseTitle || "this course", term)}</span>
      </div>
      <div className={styles.fieldRows}>
        {FIELD_KEYS.map((key) => (
          <div key={key} className={styles.fieldRow}>
            <label htmlFor={`t-${key}`} className={styles.fieldLabel}>{FIELD_LABELS[key]}</label>
            <Input
              id={`t-${key}`}
              className={styles.fieldInput}
              maxLength={LIMITS.field[key]}
              inputMode={(LINK_KEYS as readonly string[]).includes(key) ? "url" : undefined}
              value={draft.fields[key].value}
              onChange={(e) => setField(key, { value: e.target.value })}
            />
            <Switch
              checked={draft.fields[key].shown}
              onChange={(shown) => setField(key, { shown })}
              label={draft.fields[key].shown ? SCREEN.shown : SCREEN.switchedOff}
              disabled={draft.fields[key].value.trim() === ""}
            />
          </div>
        ))}
      </div>
      {needsReason && (
        <Field id="t-reason" label={SCREEN.reasonLabel} hint={SCREEN.reasonHint}>
          <Input id="t-reason" maxLength={LIMITS.reason} value={draft.reason} onChange={(e) => set({ reason: e.target.value })} />
        </Field>
      )}

      <div className={styles.two}>
        <Field id="t-consent-on" label={SCREEN.consentOn}>
          <Input id="t-consent-on" type="date" value={draft.consentOn} onChange={(e) => set({ consentOn: e.target.value })} />
        </Field>
        <Field id="t-consent-how" label={SCREEN.consentHow}>
          <Input
            id="t-consent-how"
            maxLength={LIMITS.consentHow}
            placeholder={SCREEN.consentHowPlaceholder}
            value={draft.consentHow}
            onChange={(e) => set({ consentHow: e.target.value })}
          />
        </Field>
      </div>

      {saved && (
        <div className={styles.history}>
          <strong>{SCREEN.history}</strong>
          {saved.history.length === 0 && <span>{SCREEN.noHistory}</span>}
          {saved.history.map((line, index) => (
            <span key={index}>
              <span className={styles.mono}>{line.at.slice(0, 10)}</span> · {line.by} {line.what}
              {line.why ? ` · “${line.why}”` : ""}
            </span>
          ))}
        </div>
      )}

      {message && <Notice tone={message.tone} role={message.tone === "warning" ? "alert" : "status"}>{message.text}</Notice>}
      <div className={styles.actions}>
        {saved && <Button variant="secondary" onClick={() => { setTyped(""); setDeleting(true); }} disabled={busy}>{SCREEN.delete}</Button>}
        <Button onClick={() => void save()} disabled={busy || (needsReason && draft.reason.trim() === "")}>
          {busy ? SCREEN.saving : SCREEN.save}
        </Button>
      </div>
      <span className={styles.note}>{SCREEN.footnote}</span>

      <Modal open={deleting} onClose={() => setDeleting(false)} ariaLabel={SCREEN.deleteTitle} width="sm">
        {(dismiss) => (
          <div className={styles.modal}>
            <h3 className={styles.modalTitle}>{SCREEN.deleteTitle}</h3>
            <p>{SCREEN.deleteBody}</p>
            <Field id="t-delete" label={SCREEN.deleteConfirmLabel}>
              <Input id="t-delete" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
            </Field>
            <div className={styles.actions}>
              <Button variant="secondary" onClick={dismiss}>{SCREEN.cancel}</Button>
              <Button variant="danger" onClick={() => void remove()} disabled={busy || typed.trim().toLowerCase() !== "delete"}>
                {SCREEN.deleteConfirmAction}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
