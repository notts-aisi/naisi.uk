import type { ReactNode } from "react";
import { Button, Section, Text } from "@react-email/components";
import EmailChrome from "./EmailChrome";
import type { ReminderEmailWords } from "@/lib/courses/askAgain/words";

type Props = {
  /** Every word, from `reminderEmailWords`. */
  words: ReminderEmailWords;
  /** Absolute link to the week's page. */
  link: string;
  /** The notice lane's marker, built by `sendNotice`. */
  notice: ReactNode;
};

/**
 * THE ONE REMINDER OF A PIECE ASKED FOR AGAIN, the day before the day wanted:
 * who asked and when, the piece, the week, and the day; a button to the
 * week's page. Sent by the `courses-asked-again-reminders` job as a notice
 * (part of running the programme), so there is no unsubscribe footer. Fixed
 * words, written in `src/lib/courses/askAgain/words.ts`; every value is a
 * React child or an `href`, never markup.
 */
export default function AskedAgainReminderEmail({ words, link, notice }: Props) {
  return (
    <EmailChrome subject={words.subject} preheader={words.lead}>
      {notice}
      <Section>
        <Text style={para}>{words.lead}</Text>
        <Button href={link} style={cta}>
          {words.buttonLabel}
        </Button>
      </Section>
    </EmailChrome>
  );
}

const para: React.CSSProperties = {
  fontSize: "15px",
  color: "#27272a",
  margin: "0 0 12px",
  lineHeight: 1.6,
};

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
