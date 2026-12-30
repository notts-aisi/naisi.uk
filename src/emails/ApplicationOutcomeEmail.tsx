import { Button, Link, Section, Text } from "@react-email/components";
import type { OutcomeLines } from "@/lib/applications/intakes/decide/words";
import EmailChrome, { emailFooterTextStyle, emailLinkStyle } from "./EmailChrome";

type Props = {
  lines: OutcomeLines;
  /** Where the person reads their application back. Required: these emails are never drawn without it. */
  applicationUrl: string;
};

/**
 * What a person is sent when a decision on their application to an intake of a
 * per-course term is sent: a place, an invitation to talk, an interview with a
 * day and a time, another course's name, an invitation to an invitation-only
 * course, the waiting list, a kind no, a reversal, a second place and an
 * offer withdrawn. One template for all ten, because they differ only in their
 * words. A place's choices (two, or three for a place that names a group,
 * whose group is drawn in a box) are buttons that open the person's own page,
 * and nothing more; a place sent again to chase an answer has one line above
 * it.
 *
 * EVERY SENTENCE COMES FROM `outcomeLines`
 * (`src/lib/applications/intakes/decide/words.ts`), and this file writes none
 * of its own: that is what makes the test an intake needs before each kind may
 * go stale when the words change. `tests/intake-decide-emails.test.mjs` fails a
 * sentence written here. Nothing an applicant typed is in any of them. A
 * greeting, an interview's card, a closing line and a sign-off are drawn only
 * when the lines carry them. TRANSACTIONAL: no unsubscribe footer, because the
 * recipient's own application caused it.
 */
export default function ApplicationOutcomeEmail({ lines, applicationUrl }: Props) {
  if (!applicationUrl || !lines.linkLabel) throw new Error("no-application-address");
  return (
    <EmailChrome
      subject={lines.subject}
      preheader={lines.preheader}
      greeting={lines.greeting}
      footerSlot={
        <Text style={emailFooterTextStyle}>
          <Link href={applicationUrl} style={emailLinkStyle}>
            {lines.linkLabel}
          </Link>
        </Text>
      }
    >
      {lines.above ? <Text style={paragraph}>{lines.above}</Text> : null}
      <Text style={paragraph}>{lines.received}</Text>
      {lines.card ? (
        <Section style={card}>
          <Text style={cardWhen}>{lines.card.when}</Text>
          <Text style={cardLine}>{lines.card.how}</Text>
          <Text style={cardLine}>
            {lines.card.href ? (
              <Link href={lines.card.href} style={emailLinkStyle}>
                {lines.card.where}
              </Link>
            ) : (
              lines.card.where
            )}
          </Text>
        </Section>
      ) : null}
      {lines.offer?.promise ? (
        <Text style={paragraph}>
          {lines.offer.promise.before}
          <strong>{lines.offer.promise.day}</strong>
          {lines.offer.promise.after}
        </Text>
      ) : null}
      {lines.offer?.box ? (
        <Section style={card}>
          {lines.offer.box.map((line, at) => (
            <Text key={at} style={at === 0 ? cardWhen : cardLine}>
              {line}
            </Text>
          ))}
        </Section>
      ) : null}
      {lines.paragraphs.map((text, at) => (
        <Text key={at} style={paragraph}>
          {text}
        </Text>
      ))}
      {lines.offer?.answerBy ? (
        <Text style={paragraph}>
          <strong>{lines.offer.answerBy}</strong>
        </Text>
      ) : null}
      {lines.offer
        ? lines.offer.choices.map((choice, at) => (
            <Section key={at} style={choiceRow}>
              <Button href={choice.href} style={at === 0 ? choiceFirst : choiceOther}>
                {choice.label}
              </Button>
            </Section>
          ))
        : null}
      {lines.closing ? (
        <Text style={paragraph}>
          <strong>{lines.closing.strong}</strong>
          {lines.closing.rest}
        </Text>
      ) : null}
      {lines.button ? (
        <Button href={lines.button.href} style={cta}>
          {lines.button.label}
        </Button>
      ) : null}
      {lines.signOff ? <Text style={paragraph}>{lines.signOff}</Text> : null}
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

const card: React.CSSProperties = {
  borderWidth: "1px",
  borderStyle: "solid",
  borderColor: "#e4e4e7",
  borderRadius: "8px",
  padding: "12px 16px",
  margin: "4px 0 16px",
};

const cardWhen: React.CSSProperties = {
  fontSize: "16px",
  fontWeight: 600,
  color: "#09090b",
  margin: "0 0 4px",
};

const cardLine: React.CSSProperties = {
  fontSize: "16px",
  lineHeight: "1.5",
  color: "#27272a",
  margin: "0",
  whiteSpace: "pre-line",
};

const choiceRow: React.CSSProperties = { margin: "0 0 8px" };

const choiceFirst: React.CSSProperties = {
  display: "block",
  backgroundColor: "#1c2c6c",
  color: "#ffffff",
  fontSize: "15px",
  fontWeight: 600,
  textAlign: "center",
  textDecoration: "none",
  padding: "12px 18px",
  borderRadius: "8px",
};

const choiceOther: React.CSSProperties = {
  display: "block",
  backgroundColor: "#ffffff",
  color: "#1c2c6c",
  fontSize: "15px",
  fontWeight: 600,
  textAlign: "center",
  textDecoration: "none",
  padding: "11px 18px",
  borderRadius: "8px",
  borderWidth: "1px",
  borderStyle: "solid",
  borderColor: "#1c2c6c",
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
