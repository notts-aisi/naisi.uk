/**
 * The browser's calls for the course admin screens: make a term, add a course
 * to one, configure an intake, and set a course's kind and colour. Each goes
 * through its own admin route, which asks who is calling; nothing here
 * touches Firestore. A refusal arrives as the server's own sentence and is
 * thrown as an Error carrying it.
 */

async function send<T>(url: string, method: "POST" | "PUT", body: unknown, fallback: string): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const parsed = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(parsed.error ?? fallback);
  return parsed;
}

export function makeTerm(input: { label: string; startsOn: string; endsOn: string }): Promise<{ id: string }> {
  return send("/api/admissions/forms/terms", "POST", input, "That did not save. Try again.");
}

export function addCourseToTermRequest(
  termId: string,
  input: { courseId: string; startFromLastIntake: boolean },
): Promise<{ intakeId: string; runId: string; copiedSets: number; notCopied: string[] }> {
  return send(`/api/admissions/forms/${encodeURIComponent(termId)}/courses`, "POST", input, "That did not save. Try again.");
}

/** What a configuration save sends: only the keys that change. Dates are ISO strings or civil days. */
export type IntakeBody = Record<string, unknown>;

export function saveIntakeRequest<T>(termId: string, intakeId: string, body: IntakeBody): Promise<{ intake: T | null }> {
  return send(
    `/api/admissions/forms/${encodeURIComponent(termId)}/programmes/${encodeURIComponent(intakeId)}/intake`,
    "PUT",
    body,
    "That did not save. Try again.",
  );
}

/**
 * Send the caller the intake's confirmation email as a test. The server sends it to the address on the caller's
 * own session, or to the society's shared inbox when `to` is `shared` (one of two words, never an address), and
 * nowhere else, and answers with the address it went to.
 */
export function sendConfirmationTestRequest(termId: string, intakeId: string, to: "me" | "shared" = "me"): Promise<{ sentTo: string }> {
  return send(
    `/api/admissions/forms/${encodeURIComponent(termId)}/programmes/${encodeURIComponent(intakeId)}/intake/confirmation-test`,
    "POST",
    { kind: "confirmation", to },
    "The test did not send. Try again.",
  );
}

export function saveKindAndColour(
  courseId: string,
  body: { kind?: string | null; colour?: string | null },
): Promise<{ kind?: string | null; colour?: string | null }> {
  return send(`/api/courses/${encodeURIComponent(courseId)}/kind-and-colour`, "PUT", body, "That did not save. Try again.");
}
