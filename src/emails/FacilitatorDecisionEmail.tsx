import { Button, Section, Text } from "@react-email/components";
import EmailChrome from "@/emails/EmailChrome";

/**
 * The emails a decision on somebody's application to facilitate a course
 * sends them, in one shape: the paragraphs, a button or two, signed NAISI.
 *
 *  - "You're facilitating [course]": they were made a facilitator. Its button
 *    opens their own Home on this site; nothing is recorded by following it.
 *  - "Your application to facilitate [course]": they were told no, with the
 *    decider's own words as a paragraph when there are some. No button.
 *  - "An offer for [course]": they were offered a place as a co-facilitator.
 *    Its two buttons both open their own page of the application, where the
 *    answer is given; nothing is recorded by following either.
 *  - The co-facilitator's own emails, in the same shape: the confirmation of
 *    their answer, and "Your part in [course]" when they are put back to a
 *    participant (the sender's own words as a paragraph). No button.
 *
 * It draws exactly the words it is handed, each as text (the decider's note
 * included: never as markup), and adds none
 * (`src/lib/courses/facilitating/decideWords.ts` holds them). No unsubscribe
 * footer: each is about the person's own application.
 */
export type FacilitatorDecisionEmailWords = {
  subject: string;
  paragraphs: string[];
  button: { label: string; href: string } | null;
  secondButton?: { label: string; href: string };
};

export default function FacilitatorDecisionEmail({ email }: { email: FacilitatorDecisionEmailWords }) {
  return (
    <EmailChrome subject={email.subject} preheader={email.subject}>
      <Section>
        {email.paragraphs.map((paragraph, at) => (
          <Text key={at} style={paragraphStyle}>
            {paragraph}
          </Text>
        ))}
        {email.button ? (
          <Section style={buttonRowStyle}>
            <Button href={email.button.href} style={buttonStyle}>
              {email.button.label}
            </Button>
            {email.secondButton ? (
              <Button href={email.secondButton.href} style={secondButtonStyle}>
                {email.secondButton.label}
              </Button>
            ) : null}
          </Section>
        ) : null}
        <Text style={signNameStyle}>NAISI</Text>
      </Section>
    </EmailChrome>
  );
}

/* An inbox has no stylesheet: the colours are the ones every email here uses. */
const paragraphStyle: React.CSSProperties = { fontSize: "15px", lineHeight: 1.6, color: "#27272a", margin: "0 0 12px" };
const buttonRowStyle: React.CSSProperties = { margin: "8px 0 20px" };
const buttonStyle: React.CSSProperties = {
  display: "inline-block",
  padding: "10px 18px",
  borderRadius: "8px",
  fontSize: "14px",
  fontWeight: 600,
  textDecoration: "none",
  background: "#6a82ff",
  color: "#050810",
  border: "1px solid #6a82ff",
};
/* The second choice beside the first, in the same two colours, the other way round. */
const secondButtonStyle: React.CSSProperties = { ...buttonStyle, margin: "8px 0 0 8px", background: "#ffffff", color: "#27272a" };
const signNameStyle: React.CSSProperties = { fontSize: "15px", lineHeight: 1.6, color: "#27272a", margin: 0 };
