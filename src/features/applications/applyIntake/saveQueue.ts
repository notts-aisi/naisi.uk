import { saveRequest, type CampusSaveBody, type Done, type SaveBody } from "./client";

/**
 * SAVING AS SOMEBODY GOES, one section at a time: the queue behind
 * `useApplySaver`, with no React in it so it can be run in a test.
 *
 * The screen says WHAT changed (a question of a section with the value it has
 * now, the week, or the campuses); the queue decides WHEN: a couple of
 * seconds after the last change, at the latest after a longer stretch of
 * typing, at once when the person moves on, and when the screen is put away
 * (`dispose`, which sends what is waiting with `keepalive`, so a link
 * followed in the app, the browser's Back and a closed tab each lose
 * nothing). One request is in flight at a time.
 *
 * NOTHING IS SAVED UNTIL THE PERSON HAS DONE SOMETHING: the first save creates
 * the application, and somebody who opened the page and left has not started one.
 *
 * WHAT A REFUSAL DOES. A refusal that no second try could change (not signed
 * in, not allowed, not there, already sent or closed) stops the queue and says
 * why in the server's own sentence. Any other refusal of the request itself
 * (one answer the server would not take) says why, drops only what was refused
 * and goes on saving what comes after it. A fault at our end, too many requests
 * and a lost connection are tried again, a little later each time.
 *
 * THE ONE PROMISE: "saved" is said only when the last thing the screen holds
 * is the last thing the server accepted.
 */

export type SaverState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; at: number }
  | { kind: "failed"; message: string; final: boolean; status: number };

export const SETTLE_MS = 2000;
export const MAX_WAIT_MS = 12_000;
const RETRY_FIRST_MS = 4000;
const RETRY_MAX_MS = 30_000;

/** Statuses after which nothing the person does here can be saved. */
const STOPS = new Set([401, 403, 404, 409]);

type Pending = { sections: Map<string, Map<string, unknown>>; week: string[] | null; campus: CampusSaveBody | null };
type Sender = (body: SaveBody, leaving: boolean) => Promise<Done<{ created: boolean }>>;

export class SaveQueue {
  private pending: Pending = { sections: new Map(), week: null, campus: null };
  private began: boolean;
  private flight: Promise<boolean> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private since: number | null = null;
  private retryMs = RETRY_FIRST_MS;
  private stopped = false;
  /** What the server refused as it stands and the person has not changed since: never "Saved" while this holds anything. */
  private refused = new Set<string>();
  /** Set when the screen is put away: the save made then is the last try, and no retry outlives the screen. */
  private gone = false;
  private last: Extract<SaverState, { kind: "failed" }> | null = null;
  private readonly send: Sender;
  private readonly onState: (state: SaverState) => void;

  constructor(options: { termId: string; intakeId: string; started: boolean; onState: (state: SaverState) => void; send?: Sender }) {
    this.began = options.started;
    this.onState = options.onState;
    this.send = options.send ?? ((body, leaving) => saveRequest(options.termId, options.intakeId, body, leaving));
  }

  /** Whether anything is waiting to be saved. */
  get dirty(): boolean {
    return this.pending.sections.size > 0 || this.pending.week !== null || this.pending.campus !== null;
  }

  /** The refusal that stopped, or last failed, a save: its sentence and whether it is for good. Null when there is none. */
  failure(): { message: string; final: boolean; status: number } | null {
    return this.last ? { message: this.last.message, final: this.last.final, status: this.last.status } : null;
  }

  private clear() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(delay: number) {
    this.clear();
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  private touch() {
    if (this.stopped) return;
    const now = Date.now();
    if (this.since === null) this.since = now;
    if (!this.last) this.onState({ kind: "saving" });
    this.schedule(Math.max(0, Math.min(SETTLE_MS, MAX_WAIT_MS - (now - this.since))));
  }

  changed(setId: string, questionId: string, value: unknown) {
    const held = this.pending.sections.get(setId) ?? new Map<string, unknown>();
    held.set(questionId, value);
    this.pending.sections.set(setId, held);
    this.answered(`${setId}\u0000${questionId}`, `${setId}\u0000*`);
    this.touch();
  }

  weekChanged(days: string[]) {
    this.pending.week = days;
    this.answered("week");
    this.touch();
  }

  /** The main campus and both lists, as they stand: they go as one save, the newest winning. */
  campusChanged(campus: CampusSaveBody) {
    this.pending.campus = {
      campus: campus.campus,
      weekdayCampuses: campus.weekdayCampuses === null ? null : [...campus.weekdayCampuses],
      weekendCampuses: campus.weekendCampuses === null ? null : [...campus.weekendCampuses],
    };
    this.answered("campus");
    this.touch();
  }

  /** Changing a refused answer takes it out of the refused set; once it is empty the refusal no longer stands. */
  private answered(...keys: string[]) {
    let removed = false;
    for (const key of keys) removed = this.refused.delete(key) || removed;
    if (removed && this.refused.size === 0 && !this.stopped) this.last = null;
  }

  /** Save what is waiting. `confirm` starts the application even when nothing is waiting. */
  async flush(leaving = false, confirm = false): Promise<boolean> {
    this.clear();
    if (this.stopped) return false;
    while (this.flight) await this.flight;
    if (!this.dirty && (this.began || !confirm)) {
      this.since = null;
      // An answer the server refused is on the screen and not saved: not saved, whatever else is.
      if (this.refused.size > 0) return false;
      if (this.last === null) this.onState({ kind: "saved", at: Date.now() });
      return true;
    }
    const taken = this.pending;
    this.pending = { sections: new Map(), week: null, campus: null };
    this.onState({ kind: "saving" });
    const attempt = this.run(taken, leaving);
    this.flight = attempt;
    const ok = await attempt;
    this.flight = null;
    if (ok) {
      if (this.refused.size > 0) return false;
      if (!this.dirty) this.onState({ kind: "saved", at: Date.now() });
      else if (!this.gone) this.schedule(SETTLE_MS);
    }
    return ok;
  }

  private async run(taken: Pending, leaving: boolean): Promise<boolean> {
    const bodies: SaveBody[] = [];
    for (const [setId, held] of taken.sections) bodies.push({ kind: "answers", setId, answers: Object.fromEntries(held) });
    if (taken.week) bodies.push({ kind: "week", days: taken.week });
    if (taken.campus) bodies.push({ kind: "campus", ...taken.campus });
    if (bodies.length === 0) bodies.push({ kind: "start" });
    for (let at = 0; at < bodies.length; at += 1) {
      const body = bodies[at];
      const result = await this.send(body, leaving);
      if (result.ok) {
        this.began = true;
        continue;
      }
      const stops = STOPS.has(result.status) && !result.retry;
      const retries = result.retry || result.status === 0 || result.status >= 500 || result.status === 429;
      if (stops) this.stopped = true;
      // Put back what was not saved when a later try can save it; a request the server would not take is dropped.
      if (retries || stops) this.restore(taken);
      else this.restoreAfterRefusal(bodies.slice(at + 1), body, result.questionId);
      // A refusal the server will not take as it stands is for good until that answer is changed.
      this.last = { kind: "failed", message: result.error, final: stops || !retries, status: result.status };
      this.onState(this.last);
      if (retries && !stops) {
        if (!this.gone) this.schedule(this.retryMs);
        this.retryMs = Math.min(RETRY_MAX_MS, this.retryMs * 2);
      } else if (!stops && this.dirty) {
        // What was put back after a refused request goes on its way too.
        if (!this.gone) this.schedule(SETTLE_MS);
      }
      return false;
    }
    this.since = null;
    if (this.refused.size === 0) this.last = null;
    this.retryMs = RETRY_FIRST_MS;
    return true;
  }

  /** What was taken goes back, under anything typed since, which is newer. */
  private restore(taken: Pending) {
    for (const [setId, held] of taken.sections) {
      const now = this.pending.sections.get(setId) ?? new Map<string, unknown>();
      for (const [id, value] of held) if (!now.has(id)) now.set(id, value);
      this.pending.sections.set(setId, now);
    }
    if (taken.week && this.pending.week === null) this.pending.week = taken.week;
    if (taken.campus && this.pending.campus === null) this.pending.campus = taken.campus;
  }

  /**
   * One request was refused as it stands: only what the server would not take
   * is dropped. Every request after it, and every other answer of the refused
   * section, goes back to be sent; when the server did not say which question
   * it refused, the whole refused section is dropped, for sending it again
   * would be refused again.
   */
  private restoreAfterRefusal(later: SaveBody[], refused: SaveBody, questionId: string | undefined) {
    const back: Pending = { sections: new Map(), week: null, campus: null };
    if (refused.kind === "answers") this.refused.add(questionId !== undefined ? `${refused.setId}\u0000${questionId}` : `${refused.setId}\u0000*`);
    if (refused.kind === "week") this.refused.add("week");
    if (refused.kind === "campus") this.refused.add("campus");
    if (refused.kind === "answers" && questionId !== undefined) {
      const rest = new Map(Object.entries(refused.answers));
      rest.delete(questionId);
      if (rest.size > 0) back.sections.set(refused.setId, rest);
    }
    for (const body of later) {
      if (body.kind === "answers") back.sections.set(body.setId, new Map(Object.entries(body.answers)));
      else if (body.kind === "week") back.week = body.days;
      else if (body.kind === "campus") back.campus = { campus: body.campus, weekdayCampuses: body.weekdayCampuses, weekendCampuses: body.weekendCampuses };
    }
    this.restore(back);
  }

  /** The screen is being put away: send what is waiting now, and stop the timer. */
  dispose(): Promise<boolean> {
    this.clear();
    this.gone = true;
    return this.dirty && !this.stopped ? this.flush(true) : Promise.resolve(true);
  }
}
