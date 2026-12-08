/**
 * THE NAMED PLACE FOR WHAT HAPPENS AFTER A DECISION IS SENT.
 *
 * The outcome cards (accepted, "Let's talk", another course, an invitation,
 * not this time), "I'm coming" and "I can't make it" belong here, on the
 * application's own page, between the one sentence a person reads while we
 * read and their answers. The package that builds them renders them in this
 * component and reads what it needs beside the application; nothing is drawn
 * here now, and this page reads nothing the committee wrote.
 */
export default function OutcomeSlot({ termId, intakeId }: { termId: string; intakeId: string }) {
  void termId;
  void intakeId;
  return <div data-outcome-slot="" hidden />;
}
