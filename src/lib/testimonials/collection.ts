/**
 * THE ONE PLACE THE TESTIMONIALS COLLECTION IS NAMED.
 *
 * A testimonial is words an admin typed in with the person's consent, kept
 * under a course. The collection is read and written on the Admin SDK by
 * routes and by the public reader alone: no browser touches it, and with no
 * rule written for it the rules' default deny refuses every client.
 *
 * The name moves to `src/lib/applications/intakes/collections.ts` when that
 * module lands, and this file then re-exports it from there. Nothing else
 * spells the name.
 */
export const TESTIMONIALS_COLLECTION = "courseTestimonials";
