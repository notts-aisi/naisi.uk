/**
 * THE TWO FORMS OF A WEEK'S LIST OF SECTIONS, read from a week page's HTML.
 *
 * One markup carries both, and the stylesheet's width rule draws one and sets
 * the other to `display: none` (`blockWeek.module.css`, the 60rem container
 * rule), so a screen reader hears only the form on the screen:
 *  - ABOVE the sections (a tablet, a phone), as the list always was: a round
 *    mark, the title, the line ("25 min · before your session, Tue 17 Nov")
 *    and the state in a chip ("Done", "Next");
 *  - BESIDE the sections (a laptop): a small mark, the title and one quiet
 *    line that starts with the state ("Done · 25 min", "Next · 25 min ·
 *    before your session, Tue 17 Nov"), and no chip.
 * A row with no state draws its one line once, the same in both forms.
 *
 * Each reader strips the pieces only the other form draws and then fails if
 * any is left, so a change to the markup that the patterns no longer match is
 * reported rather than read as both forms at once.
 */
import assert from "node:assert/strict";

const NAV = 'aria-label="This week’s sections"';

/** Drawn only above the sections: the line without the state, and the chip. */
const ABOVE_ONLY = [
  /<span class="taskMeta sectionLineAbove">[^<]*<\/span>/g,
  /<span class="chip sm (?:success|accent) sectionChip"[^>]*><span class="label">[^<]*<\/span><\/span>/g,
];
/** Drawn only beside the sections: the line with the state first. */
const BESIDE_ONLY = [/<span class="taskMeta sectionLineBeside">[^<]*<\/span>/g];

/** The list of sections alone (from its `nav` to the end of it), as HTML; fails when the page draws none. */
export function sectionListHtml(html) {
  const from = html.indexOf(NAV);
  assert.ok(from >= 0, "the page draws no list of sections");
  return html.slice(from, html.indexOf("</nav>", from));
}

function strip(html, patterns, leftOver, form) {
  const out = patterns.reduce((text, pattern) => text.replace(pattern, ""), html);
  assert.doesNotMatch(out, leftOver, `a piece of the other form is left in the list as drawn ${form} the sections: the markup no longer matches this reader`);
  return out;
}

/** The HTML as drawn where the list sits ABOVE the sections (a tablet, a phone). */
export function asAboveSections(html) {
  return strip(html, BESIDE_ONLY, /sectionLineBeside/, "above");
}

/** The HTML as drawn where the list sits BESIDE the sections (a laptop). */
export function asBesideSections(html) {
  return strip(html, ABOVE_ONLY, /sectionLineAbove|sectionChip/, "beside");
}
