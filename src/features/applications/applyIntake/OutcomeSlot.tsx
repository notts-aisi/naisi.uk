import type { OutcomeCard as Card } from "@/lib/applications/intakes/apply/ownOutcome";
import OutcomeCard from "./OutcomeCard";

/**
 * THE NAMED PLACE FOR WHAT HAPPENS AFTER A DECISION IS SENT, on the
 * application's own page, between the one sentence a person reads while we
 * read and their answers.
 *
 * It draws one card by outcome (`OutcomeCard`), and nothing at all while
 * nothing readable has been sent: the page keeps its one sentence. It is
 * handed what `readOutcomeCard` read from the person's OWN record; this page
 * reads nothing the committee wrote.
 */
export default function OutcomeSlot({ termId, intakeId, outcome }: { termId: string; intakeId: string; outcome: Card | null }) {
  if (!outcome) return <div data-outcome-slot="" hidden />;
  return (
    <div data-outcome-slot={outcome.kind}>
      <OutcomeCard card={outcome} termId={termId} intakeId={intakeId} />
    </div>
  );
}
