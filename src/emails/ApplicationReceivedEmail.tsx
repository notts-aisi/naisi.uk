import { Link, Text } from "@react-email/components";
import type { ConfirmationLines } from "@/lib/applications/intakes/confirmationWords";
import EmailChrome, { emailFooterTextStyle, emailLinkStyle } from "./EmailChrome";

type Props = {
  lines: ConfirmationLines;
  /** Where the applicant reads their application back. Required: a receipt is never drawn without it. */
  applicationUrl: string;
};

/**
 * The receipt somebody gets when they send an application to an intake of a
 * per-course term: that we have it, and the one sentence they see while we
 * read.
 *
 * EVERY SENTENCE COMES FROM `confirmationLines`
 * (`src/lib/applications/intakes/confirmationWords.ts`), and this file writes
 * none of its own: that is what makes the test an intake needs before it
 * opens go stale when the words change. `tests/intake-confirmation-email.test.mjs`
 * fails a sentence written here.
 *
 * What this must not do is what the combined form's receipt must not: it goes
 * to everybody the moment they press send, weeks before anybody has read a
 * word, so it neither congratulates nor encourages. The applicant's own
 * answers are never in it. TRANSACTIONAL: no unsubscribe footer, because the
 * recipient caused it by pressing send.
 */
export default function ApplicationReceivedEmail({ lines, applicationUrl }: Props) {
  // The link is part of what the receipt promises, so a receipt with none is not drawn.
  if (!applicationUrl || !lines.linkLabel) throw new Error("no-application-address");
  return (
    <EmailChrome
      subject={lines.subject}
      preheader={lines.received}
      footerSlot={
        <Text style={emailFooterTextStyle}>
          <Link href={applicationUrl} style={emailLinkStyle}>
            {lines.linkLabel}
          </Link>
        </Text>
      }
    >
      <Text style={paragraph}>{lines.received}</Text>
      {lines.own.map((paragraphText, at) => (
        <Text key={at} style={paragraph}>
          {paragraphText}
        </Text>
      ))}
      <Text style={paragraph}>{lines.reading}</Text>
    </EmailChrome>
  );
}

const paragraph: React.CSSProperties = {
  fontSize: "16px",
  lineHeight: "1.6",
  color: "#27272a",
  margin: "0 0 12px",
};
