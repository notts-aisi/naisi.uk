import Link from "next/link";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import kit from "@/features/applications/kit/kit.module.css";
import shared from "@/features/applications/editor/editor.module.css";
import { applicationFormPath } from "@/lib/applications/editor/olderRounds";
import type { FormScreen } from "@/lib/applications/intakes/formLoad";
import { INTAKE_LIMITS } from "@/lib/applications/intakes/model";
import FormBuilder from "./FormBuilder";

/**
 * A per-course term's own form page, `/admin/admissions/forms/<termId>/form`:
 * the shared sections every course in the term asks, for an admin. The page
 * asks before it draws this.
 */
export default function PerCourseTermForm({ screen }: { screen: FormScreen }) {
  const termPage = applicationFormPath(screen.termId);
  return (
    <ApplicationsRoot className={shared.page}>
      <nav className={shared.crumb} aria-label="Breadcrumb">
        <Link href={termPage}>{screen.termLabel}</Link>
      </nav>
      <header className={shared.head}>
        <div className={shared.headMain}>
          <div className={kit.mono}>{screen.termLabel}</div>
          <h1 className={shared.title}>Shared sections</h1>
          <p className={shared.lede}>
            The questions every course in this term asks. A person answers them once, and their answers are saved for their next application.
          </p>
        </div>
      </header>
      <FormBuilder
        screen={screen}
        limits={{ maxShared: INTAKE_LIMITS.maxSharedSets, maxOwn: INTAKE_LIMITS.maxSetsPerIntake }}
        termPage={termPage}
      />
    </ApplicationsRoot>
  );
}
