import DecisionEmailBody from "@/features/applications/decisionDay/DecisionEmailBody";
import type { FreeReminderEmail } from "@/lib/courses/getReady/words";

/**
 * "Tell us when you’re free for AGI Strategy": the email "Remind" on a
 * programme's Overview sends somebody holding a place on a fellowship who has
 * not said when they are free, while that is still theirs to add
 * (the Overview tab before groups meet: "Remind 3 people").
 *
 * Its one button opens the person's own "When you’re free" page, where they
 * add their week. Drawn by the body every email signed by a programme's lead
 * uses, with the words exactly as composed (`composeFreeReminder`). No
 * unsubscribe footer: it is about the person's own place.
 *
 * It also draws "Two quick things before we place you in a group", the email
 * "Ask N people" on an intake's "When people are free" sends somebody holding
 * a place who has not yet said their week and campuses are right
 * (`src/lib/applications/intakes/whenFree/askEmail.ts`): the same shape, one
 * paragraph and one button to the page that asks them, signed NAISI.
 *
 * And "Can you get to another campus?", the email "Ask if they can get
 * elsewhere" on an intake's placing board sends somebody with no group
 * possible at their main campus
 * (`src/lib/applications/intakes/placing/elsewhereEmail.ts`), the same shape
 * again.
 */
export default function WhenFreeReminderEmail({ email }: { email: FreeReminderEmail }) {
  return (
    <DecisionEmailBody
      email={{
        subject: email.subject,
        greeting: email.greeting,
        paragraphs: email.paragraphs,
        buttons: [{ label: email.button.label, href: email.button.href, look: "primary" }],
        signOff: email.signOff,
      }}
    />
  );
}
