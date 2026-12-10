import { isIdPart } from "../collections";
import { parseTestTo, type TestTo } from "../testDestination";
import { parseWords, type Parsed, type StageWords } from "./message";
import { BODY_NOT_READ, STAGE_GROUPS, type StageGroup } from "./model";

/**
 * WHAT A BROWSER SENDS to test and to send, read before anything is read or
 * written. A value of the wrong type is refused with one plain sentence.
 * Pure.
 */

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const bad = (error: string = BODY_NOT_READ): { ok: false; error: string } => ({ ok: false, error });

const groupOf = (v: unknown): StageGroup | null =>
  typeof v === "string" && (STAGE_GROUPS as readonly string[]).includes(v) ? (v as StageGroup) : null;

/** A test: the group, the words and, when there is one, the record an earlier test made. */
export function parseTestRequest(body: unknown): Parsed<{ group: StageGroup; words: StageWords; draftId: string | null; to: TestTo }> {
  if (!isRecord(body)) return bad();
  const group = groupOf(body.group);
  if (!group) return bad("Choose who to email.");
  const words = parseWords(body);
  if (!words.ok) return words;
  const draftId = body.draftId === undefined || body.draftId === null || body.draftId === "" ? null : isIdPart(body.draftId) ? body.draftId : false;
  if (draftId === false) return bad();
  // Where the test goes is one of two words, never an address.
  const to = parseTestTo(body.to);
  if (!to.ok) return to;
  return { ok: true, value: { group, words: words.value, draftId, to: to.value } };
}

/** A send: the record that was tested, the group and the words as the screen shows them now, and which people. */
export function parseSendRequest(
  body: unknown,
): Parsed<{ recordId: string; group: StageGroup; words: StageWords; only: "all" | "missed" }> {
  if (!isRecord(body) || !isIdPart(body.recordId)) return bad();
  const group = groupOf(body.group);
  if (!group) return bad("Choose who to email.");
  const words = parseWords(body);
  if (!words.ok) return words;
  if (body.only !== undefined && body.only !== "all" && body.only !== "missed") return bad();
  return { ok: true, value: { recordId: body.recordId, group, words: words.value, only: body.only === "missed" ? "missed" : "all" } };
}
