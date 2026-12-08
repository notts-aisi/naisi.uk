import type { AdminTestimonial } from "@/lib/testimonials/store";
import { SCREEN } from "@/lib/testimonials/words";

/**
 * The browser's calls for the testimonials tab. Each goes through its own
 * admin route, which asks who is calling; nothing here touches Firestore. A
 * refusal arrives as the server's own sentence, thrown as an Error.
 */
export type TestimonialList = { testimonials: AdminTestimonial[]; id?: string };

async function send(url: string, method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", body?: unknown): Promise<TestimonialList> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const parsed = (await res.json().catch(() => ({}))) as Partial<TestimonialList> & { error?: string };
  if (!res.ok) throw new Error(parsed.error ?? SCREEN.saveFailed);
  return { testimonials: parsed.testimonials ?? [], id: parsed.id };
}

const base = (courseId: string) => `/api/courses/${encodeURIComponent(courseId)}/testimonials`;

export const listTestimonials = (courseId: string) => send(base(courseId), "GET");
export const addTestimonialRequest = (courseId: string, body: unknown) => send(base(courseId), "POST", body);
export const changeTestimonialRequest = (courseId: string, id: string, body: unknown) =>
  send(`${base(courseId)}/${encodeURIComponent(id)}`, "PATCH", body);
export const reorderRequest = (courseId: string, ids: string[]) => send(`${base(courseId)}/order`, "PUT", { ids });
export const deleteTestimonialRequest = (courseId: string, id: string, confirm: string) =>
  send(`${base(courseId)}/${encodeURIComponent(id)}`, "DELETE", { confirm });
