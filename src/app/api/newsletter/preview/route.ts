import { NextResponse } from "next/server";
import { EMAIL_PREVIEW_HEADERS } from "@/lib/html/emailPreviewHeaders";
import { readEmailPreviewBody } from "@/lib/html/emailPreviewBody";
import { render } from "@react-email/render";
import NewsletterEmail from "@/emails/NewsletterEmail";
import { sanitizeBlocks } from "@/lib/firestore/newsletterBlocks";
import { getCurrentUser } from "@/lib/firebase/session";
import { canApproveNewsletter, canDraftNewsletter } from "@/lib/firestore/users";

/**
 * Renders the newsletter React Email template to HTML server-side and returns
 * it as text for the editor's iframe preview. Kept server-side deliberately —
 * pulling @react-email/render into the client bundle bogged down HMR and
 * broke evaluation on some refreshes.
 *
 * Gated to admins + drafters + approvers (same set as the editor itself).
 */
export async function POST(req: Request) {
  const actor = await getCurrentUser();
  if (!actor) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const allowed = canDraftNewsletter(actor) || canApproveNewsletter(actor);
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const read = await readEmailPreviewBody(req);
  if ("refusal" in read) return read.refusal;
  const payload = read.body as { subject?: string; blocks?: unknown; previewName?: string };

  const subject = (payload.subject ?? "").toString() || "(no subject)";
  const blocks = sanitizeBlocks(payload.blocks);
  const previewName = (payload.previewName ?? "").toString() || "Alex";

  try {
    const html = await render(
      NewsletterEmail({
        subject,
        blocks,
        recipientName: previewName,
        unsubscribeUrl: "#",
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
    console.error("[newsletter preview]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Render failed" },
      { status: 500 },
    );
  }
}
