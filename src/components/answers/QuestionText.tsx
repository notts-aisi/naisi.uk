/*
 * THIS FILE SETS MARKUP AS HTML, IN ONE PLACE: a maths segment of a
 * question's text. That markup is KaTeX's own output, rendered on the server
 * by `questionSegments` (src/lib/answers/questionMaths.ts) from text a decider
 * wrote, as MathML with KaTeX's `trust` setting off. Nothing an applicant
 * types ever reaches it: answers are drawn by `AnswerText`, which sets
 * nothing as HTML. `tests/answers-markup-boundary.test.mjs` holds that this
 * is the only file under `src/lib/answers` and `src/components/answers` that
 * sets HTML, that it does so once, and only from a maths segment.
 */
import { Fragment } from "react";
import type { QuestionSegment } from "@/lib/answers/questionMaths";

/**
 * A question's text, with its maths drawn as maths.
 *
 * It is handed the segments, not the text: the segments are made on the
 * server, and this component imports only their type, so a client component
 * can draw it without KaTeX reaching the browser. A text segment is a text
 * node. A maths segment is a span holding KaTeX's MathML, which a browser
 * draws with no stylesheet and reads out to a screen reader as maths.
 *
 * It draws inline, with no element of its own around the text, so it goes
 * inside whatever holds a question: a label, a legend or a heading.
 */
export default function QuestionText({ segments }: { segments: readonly QuestionSegment[] }) {
  return (
    <>
      {segments.map((segment, at) =>
        segment.kind === "maths" ? (
          <span key={at} dangerouslySetInnerHTML={{ __html: segment.html }} />
        ) : (
          <Fragment key={at}>{segment.text}</Fragment>
        ),
      )}
    </>
  );
}
