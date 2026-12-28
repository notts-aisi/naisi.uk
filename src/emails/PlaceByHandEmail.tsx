import { Button, Section, Text } from "@react-email/components";
import EmailChrome from "@/emails/EmailChrome";

/**
 * Two emails about being given a place on a course by hand, in one shape: a
 * paragraph, one button, then anything after the button, signed NAISI.
 *
 *  - "You have a place on [course], [term]": to somebody an admin or a
 *    course's lead gave a place by hand with "Add and email"
 *    (`src/lib/applications/intakes/byHand/email.ts`). Its button only opens
 *    their own page; nothing is recorded by following it.
 *  - "Join NAISI": to an address with no account, asking its owner to make
 *    one first. Its button opens the site's own page for making an account.
 *
 * It draws exactly the words it is handed, each as text, and adds none
 * (`src/lib/applications/intakes/byHand/words.ts` holds them). No unsubscribe
 * footer: each is about the person's own place.
 */
export type PlaceByHandEmailWords = {
  subject: string;
  paragraphs: string[];
  button: { label: string; href: string };
  after: string[];
};

export default function PlaceByHandEmail({ email }: { email: PlaceByHandEmailWords }) {
  return (
    <EmailChrome subject={email.subject} preheader={email.subject}>
      <Section>
        {email.paragraphs.map((paragraph, at) => (
          <Text key={at} style={paragraphStyle}>
            {paragraph}
          </Text>
        ))}
        <Section style={buttonRowStyle}>
          <Button href={email.button.href} style={buttonStyle}>
            {email.button.label}
          </Button>
        </Section>
        {email.after.map((paragraph, at) => (
          <Text key={`after-${at}`} style={paragraphStyle}>
            {paragraph}
          </Text>
        ))}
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
