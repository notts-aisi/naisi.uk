import { Button, Link, Text } from "@react-email/components";
import type { OutcomeLines } from "@/lib/applications/intakes/decide/words";
import EmailChrome, { emailFooterTextStyle, emailLinkStyle } from "./EmailChrome";

type Props = {
  lines: OutcomeLines;
  /** Where the person reads their application back. Required: these emails are never drawn without it. */
  applicationUrl: string;
};

/**
 * What a person is sent when a decision on their application to an intake of a
 * per-course term is sent: a place, an invitation to talk, another course's
 * name, an invitation to an invitation-only course, a kind no, a reversal and
 * a second place. One template for all seven, because they differ only in
 * their words.
 *
 * EVERY SENTENCE COMES FROM `outcomeLines`
 * (`src/lib/applications/intakes/decide/words.ts`), and this file writes none
 * of its own: that is what makes the test an intake needs before each kind may
 * go stale when the words change. `tests/intake-decide-emails.test.mjs` fails a
 * sentence written here. Nothing an applicant typed is in any of them.
 * TRANSACTIONAL: no unsubscribe footer, because the recipient's own
 * application caused it.
 */
export default function ApplicationOutcomeEmail({ lines, applicationUrl }: Props) {
  if (!applicationUrl || !lines.linkLabel) throw new Error("no-application-address");
  return (
    <EmailChrome
      subject={lines.subject}
      preheader={lines.preheader}
      footerSlot={
        <Text style={emailFooterTextStyle}>
          <Link href={applicationUrl} style={emailLinkStyle}>
            {lines.linkLabel}
          </Link>
        </Text>
      }
    >
      <Text style={paragraph}>{lines.received}</Text>
      {lines.paragraphs.map((text, at) => (
        <Text key={at} style={paragraph}>
          {text}
        </Text>
      ))}
      {lines.button ? (
        <Button href={lines.button.href} style={cta}>
          {lines.button.label}
        </Button>
      ) : null}
    </EmailChrome>
  );
}

const paragraph: React.CSSProperties = {
  fontSize: "16px",
  lineHeight: "1.6",
  color: "#27272a",
  margin: "0 0 12px",
  whiteSpace: "pre-line",
};

const cta: React.CSSProperties = {
  display: "inline-block",
  backgroundColor: "#1c2c6c",
  color: "#ffffff",
  fontSize: "15px",
  fontWeight: 600,
  textDecoration: "none",
  padding: "10px 18px",
  borderRadius: "8px",
  margin: "4px 0 12px",
};
