import { type FieldKey, type TestimonialDoc } from "./model";
import { keptLink } from "./text";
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

/** The attribution line when nothing else is shown, and so the page never draws an empty one. */
function fallbackMeta(doc: TestimonialDoc, courseTitle: string, nameShown: boolean): string {
  if (nameShown) return doc.intakeLabel;
  return [courseTitle, doc.intakeLabel].filter((part) => part !== "").join(" · ");
}

export function projectTestimonial(doc: TestimonialDoc, courseTitle: string): PublicTestimonial {
  const name = shownValue(doc, "name");
  const parts = (["school", "year", "courseTerm"] as const).map((key) => shownValue(doc, key)).filter(Boolean);
  const links: PublicTestimonialLink[] = [];
  for (const [key, label] of [["linkedin", LINKEDIN_LINK], ["website", WEBSITE_LINK]] as const) {
    const value = shownValue(doc, key);
    const kept = value ? keptLink(value) : null;
    if (kept) links.push({ label, href: kept.href });
  }
  return {
    quote: doc.quote,
    who: name || PUBLIC_WHO_FALLBACK,
    meta: parts.length > 0 ? parts.join(" · ") : fallbackMeta(doc, courseTitle, name !== ""),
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

