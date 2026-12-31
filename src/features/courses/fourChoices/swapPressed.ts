import type { MemberWrites } from "../memberWrites";

/**
 * WHAT A SWAP'S OWN PRESS ANSWERED, for the card drawn straight after it in
 * this tab: who its emails were for and whether every one of them went
 * (`POST /api/courses/runs/[runId]/swap`'s `visit.told` and `emailed`). Held in
 * this page's memory and nowhere else: nothing is stored, in the database or
 * in the browser. A reload, another tab or another device reads the card
 * afresh, and the card then says nothing of who was told, because nothing
 * kept says whether an email went.
 *
 * Written only by a press, which happens in the browser: on the server
 * nothing writes it, so a page drawn there reads nothing from it, and the
 * card reads it only once the page has hydrated.
 */
type Pressed = { groupId: string; told: string[]; emailed: boolean };

const pressed = new Map<string, Pressed>();
const keyOf = (runId: string, weekNumber: number) => `${runId}\u0000${weekNumber}`;

/** Go to another group's session for a week, through the page's writes, keeping the answer when it went through. */
export async function pressSwap(
  writes: Pick<MemberWrites, "swap">,
  args: { runId: string; weekNumber: number; groupId: string },
): Promise<{ ok: boolean; error?: string }> {
  const answer = await writes.swap(args).catch((): Awaited<ReturnType<MemberWrites["swap"]>> => ({ ok: false }));
  if (answer.ok) pressed.set(keyOf(args.runId, args.weekNumber), { groupId: args.groupId, told: [...(answer.told ?? [])], emailed: answer.emailed === true });
  return answer;
}

/** The answer of this tab's own press for the week's visit to `groupId`, or null when it made none. */
export function swapPressedFor(runId: string, weekNumber: number, groupId: string): Pressed | null {
  const found = pressed.get(keyOf(runId, weekNumber));
  return found && found.groupId === groupId ? found : null;
}

/** Gone back from the week's visit: its press is forgotten. */
export function forgetSwap(runId: string, weekNumber: number): void {
  pressed.delete(keyOf(runId, weekNumber));
}
