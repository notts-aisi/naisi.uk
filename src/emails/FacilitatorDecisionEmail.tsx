import { Button, Section, Text } from "@react-email/components";
import EmailChrome from "@/emails/EmailChrome";

/**
 * The two emails a decision on somebody's application to facilitate a course
 * sends them, in one shape: the paragraphs, at most one button, signed NAISI.
 *
 *  - "You're facilitating [course]": they were made a facilitator. Its button
 *    opens their own Home on this site; nothing is recorded by following it.
 *  - "Your application to facilitate [course]": they were told no, with the
 *    decider's own words as a paragraph when there are some. No button.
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
const signNameStyle: React.CSSProperties = { fontSize: "15px", lineHeight: 1.6, color: "#27272a", margin: 0 };
