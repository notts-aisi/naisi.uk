import "server-only";
import { getAdminDb } from "@/lib/firebase/admin";
import { TESTIMONIALS_COLLECTION } from "@/lib/testimonials/collection";
import { normalizeTestimonial } from "@/lib/testimonials/normalise";
import { projectPublished, type PublicTestimonial } from "@/lib/testimonials/project";

/**
 * The public read path for a course's testimonials.
 *
 * `courseTestimonials` is shut to every browser, so a public page comes
 * through here, on the Admin SDK, on the server, the way `/sources` reads its
 * admin-only collection. This function serves everybody and asks nobody who
 * they are; what keeps it safe is what it returns. Everything is PROJECTED
 * (`projectPublished`): only published ones, in order, each reduced to the
 * quote, the attribution line built from the lines switched on, and the
 * shown links. A hidden value, the consent, the history, who added it and
 * the document's id never leave it.
 *
 * It answers an empty list rather than throwing: a course page must not fail
 * because its testimonials could not be read.
 */
export async function readPublishedTestimonials(courseId: string): Promise<PublicTestimonial[]> {
  if (!courseId || courseId.includes("/")) return [];
  const db = getAdminDb();
  if (!db) return [];
  try {
    const [snap, course] = await Promise.all([
      db.collection(TESTIMONIALS_COLLECTION).where("courseId", "==", courseId).get(),
      db.collection("courses").doc(courseId).get(),
    ]);
    const title = course.exists ? course.get("title") : "";
    const docs = snap.docs.map((doc) => normalizeTestimonial(doc.id, doc.data() ?? {}));
    return projectPublished(docs, typeof title === "string" ? title.trim() : "");
  } catch {
    return [];
  }
}
