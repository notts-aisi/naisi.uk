"use client";

import type { QuestionView, SectionView } from "@/lib/applications/intakes/formLoad";
import type { FormQuestionInput } from "@/lib/applications/intakes/formModel";

/** The form builder's one door to its routes. A refusal is thrown carrying the server's own sentence. */

export class BuilderError extends Error {}

async function call<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    /* an empty body, or a proxy's error page */
  }
  if (!res.ok) {
    throw new BuilderError(
      typeof payload.error === "string" && payload.error ? payload.error : `That did not save (${res.status}).`,
    );
  }
  return payload as T;
}

const base = (termId: string) => `/api/admissions/forms/${encodeURIComponent(termId)}`;

export type SectionChange = {
  label?: string;
  intro?: string;
  questions?: FormQuestionInput[];
  timeQuestion?: boolean;
  move?: "up" | "down";
};

export const makeSection = (termId: string, label: string, intakeId: string | null) =>
  call<{ id: string; sections: SectionView[]; hasGrid: boolean }>(`${base(termId)}/course-sets`, "POST", { label, intakeId });

export const saveSection = (termId: string, setId: string, change: SectionChange) =>
  call<{ sections: SectionView[]; hasGrid: boolean }>(`${base(termId)}/course-sets/${encodeURIComponent(setId)}`, "PATCH", change);

export const removeSection = (termId: string, setId: string) =>
  call<{ sections: SectionView[]; hasGrid: boolean }>(`${base(termId)}/course-sets/${encodeURIComponent(setId)}`, "DELETE");

export const previewText = (termId: string, text: string) =>
  call<{ segments: QuestionView["segments"] }>(`${base(termId)}/question-preview`, "POST", { text });
