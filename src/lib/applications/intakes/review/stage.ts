import { STAGE_NAMES, type ListedStage, type StageName } from "./model";

/**
 * WHERE ONE APPLICATION STANDS, as one value. The only place a stage is
 * worked out: the counts, the filter and the list all call it, so they cannot
 * disagree. Nothing is stored.
 *
 * Pure.
 */

export type StageInput = {
  /** The application's stage as it is READ for showing: `sent` only when stored exactly so. */
  applicationStage: "started" | "sent";
  /**
   * The application was sent and is kept back for a check (`KeptBack`): it is not in review. Fails closed: anything
   * but `false` or absent counts, so an application whose mark cannot be read is held out of every count.
   */
  keptBack?: boolean;
  /** A decider invited them to an invitation-only course: they have started and sent nothing, and are not "Started". */
  invited?: boolean;
  /** How many reviews of it have been submitted. */
  reviewsSubmitted: number;
  /** The decision, or null when there is none. */
  decision: { outcome: string | null; hold: unknown; wasSent: boolean; unreadable: boolean; pendingSend?: boolean } | null;
};

export function stageOf(input: StageInput): StageName {
  // First of all: nothing else about an application kept back (a review, a decision) is read as a stage.
  if (input.applicationStage === "sent" && input.keptBack === true) return "kept-back";
  if (input.applicationStage !== "sent") return input.invited ? "invited" : "started";
  const decision = input.decision;
  // A decision that cannot be read shows nothing: the stage falls through to
  // what the reviews say. (It still refuses a change to a review: see
  // `wasSent`, read elsewhere.)
  if (decision && !decision.unreadable) {
    // After an interview has gone, a final outcome chosen and not yet sent is Ready to send again.
    if (decision.wasSent) return decision.pendingSend ? "ready-to-send" : "decision-sent";
    if (decision.hold) return "on-hold";
    if (decision.outcome) return "ready-to-send";
  }
  return input.reviewsSubmitted > 0 ? "in-review" : "sent";
}

/**
 * Whether a stage is one a filter asks for. "Sent" asks for every application
 * that has been sent, whatever has happened to it since: the tile and the
 * filter of that name mean the same, and the others are exact.
 */
export function stageMatches(filter: StageName, stage: StageName): boolean {
  if (filter === "sent") return stage !== "started" && stage !== "invited" && stage !== "kept-back";
  return filter === stage;
}

/** One count for each stage, by the same rule the filter uses. */
export function stageCounts(stages: readonly StageName[]): Record<ListedStage, number> {
  const out = {} as Record<ListedStage, number>;
  for (const name of STAGE_NAMES) out[name] = stages.filter((stage) => stageMatches(name, stage)).length;
  return out;
}
