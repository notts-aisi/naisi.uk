import { NextResponse } from "next/server";

/**
 * How a route that draws a whole email for an editor's preview reads its
 * request: the editor's subject, blocks and sample values, as one JSON object.
 */

/** The most a preview request may carry, in bytes: as much as one stored document can hold. */
export const EMAIL_PREVIEW_BODY_MOST_BYTES = 1_048_576;

/** What the editor is told when what it sent is longer than that. */
export const EMAIL_PREVIEW_TOO_BIG = "That email is too big to preview.";

type Read = { body: Record<string, unknown> } | { refusal: NextResponse };

const tooBig = (): Read => ({
  refusal: NextResponse.json({ error: EMAIL_PREVIEW_TOO_BIG }, { status: 413 }),
});

const notJson = (): Read => ({
  refusal: NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }),
});

/**
 * The request's JSON object, or the answer that refuses it: 413 when the body
 * is longer than one stored document, which is read no further than that, and
 * 400 when it is not a JSON object.
 */
export async function readEmailPreviewBody(req: Request): Promise<Read> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > EMAIL_PREVIEW_BODY_MOST_BYTES) return tooBig();
  const reader = req.body?.getReader();
  if (!reader) return notJson();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > EMAIL_PREVIEW_BODY_MOST_BYTES) {
        await reader.cancel().catch(() => undefined);
        return tooBig();
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } catch {
    return notJson();
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? { body: parsed as Record<string, unknown> }
      : notJson();
  } catch {
    return notJson();
  }
}
