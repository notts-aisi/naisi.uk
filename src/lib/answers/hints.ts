/**
 * The sentences that tell somebody how their text will be drawn.
 *
 * Each is held to what is actually drawn: `tests/answers-plain-text.test.mjs`
 * runs the two examples through `answerBlocks`, and
 * `tests/answers-question-maths.test.mjs` runs the maths example through the
 * question renderer, so no screen promises a mark that is not drawn.
 *
 * Kept apart from the renderers on purpose. A form can show these sentences
 * without importing the answer renderer or the maths renderer, so importing a
 * sentence never puts a screen on the wrong side of the rule that keeps the
 * two apart (`tests/answers-markup-boundary.test.mjs`).
 *
 * Pure, with no import.
 */

/** Beside a box an applicant writes a long answer in. */
export const ANSWER_FORMAT_HINT =
  "Bullet points are welcome. Your text stays plain: we only turn dashes into bullets and stars into bold.";

/** The two marks, as an applicant would type them, shown beside the sentence. */
export const ANSWER_FORMAT_EXAMPLES = { bullet: "- bullet", bold: "**bold**" } as const;

/** In the form builder, under a question's text. */
export const QUESTION_MATHS_HINT =
  "Maths between $ signs is drawn properly in the question text only. Applicants' answers are always shown as plain text (bullets and bold at most), never as HTML or maths.";

/** What the form builder can offer as an example of maths in a question. */
export const QUESTION_MATHS_EXAMPLE = "the parameter $\\lambda$ from the article";
