import Link from "next/link";
import { sharedInboxAddress } from "@/lib/applications/intakes/testDestination";
import AddToTermDialog from "@/features/courses/AddToTermDialog";
import CourseEditor from "@/features/courses/CourseEditor";
import IntakeTab from "@/features/courses/IntakeTab";
import TestimonialsTab from "@/features/testimonials/TestimonialsTab";
import { canRunTerm } from "@/lib/applications/access";
import { listLeadChoices, loadCoursePanels } from "@/lib/applications/intakes/adminLoad";
import { activeCourseTab, buildCourseTabs } from "@/lib/courses/coursePage/adminTabs";
import { readRunProgrammes } from "@/lib/courses/coursePage/runProgrammes";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireCourseAuthorPage } from "@/lib/firebase/pageGates";
import { normalizeCourse } from "@/lib/firestore/courses";
import { canManageTestimonials } from "@/lib/applications/intakes/access";
import { listForAdmin } from "@/lib/testimonials/store";
import styles from "@/features/courses/courseAdmin.module.css";

/**
 * A course's own page. Route params are Promises in Next 16, so this stays an
 * async Server Component that awaits them and hands the id to the client
 * page. Access is `courses/layout.tsx`'s (`requireCourseAuthorPage()`: admin,
 * `draftCourse` or `approveCourse`), asked again here because this page reads
 * on the server with the reader's session: which programme names each run of
 * the course, and whether this reader may open that programme's Overview
 * (`readRunProgrammes`). The cards read and write from the browser, and
 * through their own routes, as they always have; Firestore rules and those
 * routes are the boundary on each one.
 *
 * AN ADMIN ALSO GETS THE COURSE'S INTAKES: a tab for each, newest first, the
 * Course page and Settings tabs, and "Add to a term". An intake names its lead
 * and where its applications stand, so nobody else is handed any of it: a
 * course drafter or approver who is not an admin sees the page exactly as
 * they saw it, and every route behind these buttons refuses them anyway.
 */
export const dynamic = "force-dynamic";

export default async function AdminCourseEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ tab?: string | string[]; unsaved?: string | string[] }>;
}) {
  const [{ courseId }, user] = await Promise.all([params, requireCourseAuthorPage()]);
  const query = await searchParams;
  const db = getAdminDb();
  const programmes = db ? await readRunProgrammes(db, user, courseId) : null;
  if (!db || !canRunTerm(user)) return <CourseEditor courseId={courseId} programmes={programmes} />;

  // One clock for the intakes as they are read and for what their Applications card says, as Settings has.
  const now = new Date();
  const [panels, leads, courseSnap] = await Promise.all([
    loadCoursePanels(db, courseId, now),
    listLeadChoices(db),
    db.collection("courses").doc(courseId).get(),
  ]);
  const course = courseSnap.exists ? normalizeCourse(courseSnap.id, courseSnap.data() ?? {}) : null;
  const tabs = buildCourseTabs(
    panels.intakes.map((intake) => ({ termId: intake.termId, intakeId: intake.intakeId, tabName: intake.tabName })),
    true,
  );
  const requested = typeof query.tab === "string" ? query.tab : null;
  const active = activeCourseTab(tabs, requested);
  const showingIntake = active?.kind === "intake" ? panels.intakes.find((each) => each.termId === active.termId && each.intakeId === active.intakeId) : null;

  // The Testimonials tab is read only when it is the one showing, and only for an admin.
  const testimonials =
    active?.kind === "testimonials" && canManageTestimonials(user) ? await listForAdmin(db, courseId) : null;

  const admin = {
    tabs,
    activeId: active?.id ?? "settings",
    headActions: (
      <div className={styles.headActions}>
        <Link href={`/courses/${encodeURIComponent(courseId)}`} className={styles.linkButton}>
          View public page ↗
        </Link>
        <AddToTermDialog
          courseId={courseId}
          courseTitle={course?.title || "this course"}
          hasKind={course?.kind != null}
          terms={panels.terms}
          leads={leads}
          lastTerm={panels.lastTerm}
        />
      </div>
    ),
    intakePanel: showingIntake ? (
      <IntakeTab
        // A fresh tab for each intake, so nothing typed on one is carried to another.
        key={`${showingIntake.termId}~${showingIntake.intakeId}`}
        panel={showingIntake}
        leads={leads}
        unsaved={query.unsaved === "1"}
        sharedInbox={sharedInboxAddress()}
        now={now.toISOString()}
      />
    ) : null,
    testimonialsPanel: testimonials ? (
      <TestimonialsTab key={courseId} courseId={courseId} courseTitle={course?.title ?? ""} initial={testimonials} />
    ) : null,
  };
  return <CourseEditor courseId={courseId} programmes={programmes} admin={admin} />;
}
