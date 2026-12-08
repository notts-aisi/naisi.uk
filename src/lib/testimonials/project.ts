import { type FieldKey, type TestimonialDoc } from "./model";
import { keptLinkFor } from "./text";
import { LINKEDIN_LINK, PUBLIC_WHO_FALLBACK, WEBSITE_LINK } from "./words";

/**
 * WHAT A VISITOR MAY SEE OF A TESTIMONIAL, and nothing else.
 *
 * The one place a stored testimonial becomes something a public page draws.
 * It takes the lines that are switched on and have a value and builds the
 * words from them; a hidden value, the consent, the history, who added it and
 * the document's id are not in the result, so no component downstream can
 * leak them. Pure.
 */
export type PublicTestimonialLink = { label: string; href: string };

export type PublicTestimonial = {
  quote: string;
  /** The name when it is shown, otherwise "Fellow". */
  who: string;
  /** School, year and course and term as far as they are shown; else the course and term. */
  meta: string;
  links: PublicTestimonialLink[];
};

function shownValue(doc: TestimonialDoc, key: FieldKey): string {
  const field = doc.fields[key];
  return field.shown && field.value !== "" ? field.value : "";
}

/**
 * The second line. It always ENDS with the term: "[School] · [Year] · [term]",
 * "[School] · [term]", "[term]" alone. The term is the shown "Course and term"
 * line when there is one, otherwise the term the testimonial is labelled with.
 * With nothing at all shown (not even the name) it is the course and the term.
 */
function attribution(doc: TestimonialDoc, courseTitle: string, nameShown: boolean): string {
  const front = (["school", "year"] as const).map((key) => shownValue(doc, key)).filter(Boolean);
  const courseTerm = shownValue(doc, "courseTerm");
  if (!nameShown && front.length === 0 && courseTerm === "") {
    return [courseTitle, doc.intakeLabel].filter((part) => part !== "").join(" · ");
  }
  return [...front, courseTerm || doc.intakeLabel].filter((part) => part !== "").join(" · ");
}

export function projectTestimonial(doc: TestimonialDoc, courseTitle: string): PublicTestimonial {
  const name = shownValue(doc, "name");
  const links: PublicTestimonialLink[] = [];
  for (const [key, label] of [["linkedin", LINKEDIN_LINK], ["website", WEBSITE_LINK]] as const) {
    const value = shownValue(doc, key);
    const kept = value ? keptLinkFor(key, value) : null;
    if (kept) links.push({ label, href: kept.href });
  }
  return {
    quote: doc.quote,
    who: name || PUBLIC_WHO_FALLBACK,
    meta: attribution(doc, courseTitle, name !== ""),
    links,
  };
}

/** Published ones only, in order, projected. */
export function projectPublished(docs: readonly TestimonialDoc[], courseTitle: string): PublicTestimonial[] {
  return docs
    .filter((doc) => doc.published && doc.quote !== "")
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))
    .map((doc) => projectTestimonial(doc, courseTitle));
}

