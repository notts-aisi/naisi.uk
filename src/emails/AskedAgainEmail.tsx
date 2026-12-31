import { Button, Section, Text } from "@react-email/components";
import EmailChrome from "./EmailChrome";
import type { AskEmailWords } from "@/lib/courses/askAgain/words";

type Props = {
  /** Every word, from `askEmailWords`. */
  words: AskEmailWords;
  /** Absolute link to the week's page. */
  link: string;
};

/**
 * THE EMAIL THAT A PIECE HAS BEEN ASKED FOR AGAIN, to the one person asked:
 * who asked and as what, the piece and the week, why, what they would like
 * to see, the day, a button to the week's page, and that the earlier version
 * is kept and who can see it. Transactional: it is about the person's own
 * work, owed to them by the press. Fixed words, written in
 * `src/lib/courses/askAgain/words.ts`; what the asker typed is a React child,
 * never markup.
 */
export default function AskedAgainEmail({ words, link }: Props) {
  return (
    <EmailChrome subject={words.subject} preheader={words.lead}>
      <Section>
        <Text style={para}>{words.lead}</Text>
        <Text style={head}>{words.wantedHeading}</Text>
        <Text style={wanted}>{words.wanted}</Text>
        <Text style={para}>{words.byDay}</Text>
        <Button href={link} style={cta}>
          {words.buttonLabel}
        </Button>
        <Text style={subtle}>{words.kept}</Text>
      </Section>
    </EmailChrome>
  );
}

const para: React.CSSProperties = { fontSize: "15px", color: "#27272a", margin: "0 0 12px", lineHeight: 1.6 };
const head: React.CSSProperties = { fontSize: "14px", color: "#52525b", fontWeight: 600, margin: "0 0 4px" };
const wanted: React.CSSProperties = { fontSize: "15px", color: "#27272a", margin: "0 0 12px", lineHeight: 1.6, whiteSpace: "pre-line" };
const subtle: React.CSSProperties = { fontSize: "12px", color: "#71717a", margin: "16px 0 0" };
const cta: React.CSSProperties = {
  display: "inline-block",
  padding: "10px 18px",
  background: "#09090b",
  color: "#fafafa",
  borderRadius: "8px",
  textDecoration: "none",
  fontSize: "14px",
  fontWeight: 600,
  marginTop: "8px",
};
