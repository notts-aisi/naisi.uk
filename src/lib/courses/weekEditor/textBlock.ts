import type { TextBlock, TextRole, WeekBlock } from "../weekBlocks/model";
import { TEXT_WORDS } from "./words/text";

/**
 * WHAT A TEXT IS, AS THE WEEK EDITOR SETS IT: its role, and what the role
 * brings with it. Pure, so the panel and every test ask the same thing.
 *
 * At the top of a week a Text is one of three: Why this week (`why`),
 * Before the session (`before`) or a heading and words (`section`). A text
 * at the top with no role of its own (`plain`, paragraphs with no heading)
 * keeps that role until one of the three is chosen. Inside a section a Text
 * is always words (`plain`), with a small heading if it needs one: the
 * reader of weeks keeps no other role there.
 *
 * Why this week and Before the session carry their own heading: the role
 * names them, and the Markdown a week is copied out as reads a text back by
 * that heading. So their heading is never typed. Before the session's time
 * is never typed either, and nothing fills it in when the role is chosen:
 * Save writes it from the minutes set on the blocks due before the session
 * (`settleWeekBlocks`). Only a heading and words has a heading typed in
 * place.
 */

/** The three a Text at the top of a week can be, in the panel's order. */
export const TOP_TEXT_ROLES = ["why", "before", "section"] as const satisfies readonly TextRole[];

export type TopTextRole = (typeof TOP_TEXT_ROLES)[number];

/** Whether a role's heading is the role's own, never typed. */
export function headingIsTheRoles(role: TextRole): boolean {
  return role === "why" || role === "before";
}

/** The heading drawn for a text whose role names it. */
export function rolesHeading(block: TextBlock): string {
  if (block.role === "why") return block.heading || TEXT_WORDS.whyHeading;
  if (block.role === "before") return block.heading || TEXT_WORDS.beforeHeading;
  return block.heading;
}

/**
 * The other Text at the top of the week that is already Why this week, or
 * null. A week has one: the public page reads the first, and the editor
 * never makes a second.
 */
export function otherWhy(blocks: readonly WeekBlock[], id: string): TextBlock | null {
  for (const block of blocks) if (block.type === "text" && block.role === "why" && block.id !== id) return block;
  return null;
}

/**
 * The Text with its role changed, and what the role brings: Why this week
 * and Before the session their own heading; a heading and words keeps a
 * heading typed before, and drops the one a role named; only Before the
 * session keeps a time. Its words never change.
 */
export function withRole(block: TextBlock, role: TopTextRole): TextBlock {
  if (role === block.role) return block;
  if (role === "why") return { ...block, role, heading: TEXT_WORDS.whyHeading, time: "" };
  if (role === "before") return { ...block, role, heading: TEXT_WORDS.beforeHeading, time: "" };
  return { ...block, role, heading: headingIsTheRoles(block.role) ? "" : block.heading, time: "" };
}

/** Whether a Text can be made Why this week: it is one already, or no other Text is. */
export function canBeWhy(blocks: readonly WeekBlock[], block: TextBlock): boolean {
  return block.role === "why" || otherWhy(blocks, block.id) === null;
}
