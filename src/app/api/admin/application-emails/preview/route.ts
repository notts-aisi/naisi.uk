import { NextResponse } from "next/server";
import { EMAIL_PREVIEW_HEADERS } from "@/lib/html/emailPreviewHeaders";
import { readEmailPreviewBody } from "@/lib/html/emailPreviewBody";
import { render } from "@react-email/render";
import ApplicationEmail from "@/emails/ApplicationEmail";
import {
  personaliseBlocks,
  personaliseString,
  sanitizeBlocks,
  type TokenValues,
} from "@/lib/firestore/newsletterBlocks";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * Server-side render of ApplicationEmail for the admin editor's iframe preview.
 * Admin-only (read of unsaved copy). Mirrors /api/newsletter/preview.
 */
export async function POST(req: Request) {
  const actor = await getCurrentUser();
  if (!actor || actor.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const read = await readEmailPreviewBody(req);
  if ("refusal" in read) return read.refusal;
  const payload = read.body as { subject?: string; blocks?: unknown; tokens?: unknown };

  const rawSubject = (payload.subject ?? "").toString();
  const blocks = sanitizeBlocks(payload.blocks);
  const tokens = sanitizeTokens(payload.tokens);

  const subject = personaliseString(rawSubject, tokens) || "(no subject)";
  const personalisedBlocks = personaliseBlocks(blocks, tokens);

  try {
    const html = await render(
      ApplicationEmail({
        subject,
        blocks: personalisedBlocks,
        preheader: subject,
        // A preview, for staff: a part too long to draw says so.
        staffPreview: true,
      }),
    );
    return new NextResponse(html, {
      status: 200,
      headers: EMAIL_PREVIEW_HEADERS,
    });
  } catch (err) {
    console.error("[application-email preview]", err);
    return NextResponse.json(
      { error: "The preview could not be drawn. The reason is in the server log." },
      { status: 500 },
    );
  }
}

function sanitizeTokens(raw: unknown): TokenValues {
  if (!raw || typeof raw !== "object") return {};
  const out: TokenValues = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}
