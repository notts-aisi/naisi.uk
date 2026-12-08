import FormEditor from "@/features/applications/editor/FormEditor";
import PerCourseTermForm from "@/features/applications/formBuilder/PerCourseTermForm";
import { FormIsAdminOnly, NoFormHere } from "@/features/applications/editor/Refusals";
import { canRunTerm } from "@/lib/applications/access";
import { loadFormForStaff } from "@/lib/applications/editor/load";
import { applicationFormPath } from "@/lib/applications/editor/olderRounds";
import { fixedSectionsAfter } from "@/lib/applications/editor/sets";
import {
  projectFormForStaff,
  projectSetForEditor,
  setsInFormOrder,
} from "@/lib/applications/editor/views";
import { loadFormScreen } from "@/lib/applications/intakes/formLoad";
import { stageSummaryFor } from "@/lib/applications/lifecycle/view";
import { loadQuestionSets } from "@/lib/applications/repo";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * The application form's editor: its sections in order and the questions in
 * each set.
 *
 * The tree's gate runs again here rather than being inherited silently, and
 * then the page asks its own question. The form is an admin's to edit, so a
 * lead or a reviewer who opens this address is told so and sent back to
 * their programmes, and somebody with no role on the form is told there is no
 * form, whether or not there is one.
 *
 * `?set=<id>` opens that question set first, which is how a programme's
 * settings link to its own questions.
 */
export default async function ApplicationFormPage({
  params,
  searchParams,
}: {
  params: Promise<{ roundId: string }>;
  searchParams: Promise<{ set?: string | string[] }>;
}) {
  const [{ roundId }, query, user] = await Promise.all([
    params,
    searchParams,
    requireAdmissionsPage(),
  ]);
  const db = getAdminDb();
  // A term whose courses each take their own applications has its shared
  // sections edited here, by an admin. Anybody else, and any round that is
  // not one, goes on to the combined form's editor below, which answers
  // with no form here.
  const perCourse = db && canRunTerm(user) ? await loadFormScreen(db, user, roundId, null) : null;
  if (perCourse) return <PerCourseTermForm screen={perCourse} />;
  const loaded = db ? await loadFormForStaff(db, user, roundId) : null;
  if (!db || !loaded) return <NoFormHere />;
  const { form, context } = loaded;
  // The questions are read only once the caller is known to be an admin.
  if (!canRunTerm(user)) return <FormIsAdminOnly roundId={form.round.id} />;
  const sets = await loadQuestionSets(db, form.round.id);
  // The chip is the term's, from the function the term's own page asks.
  const stage = stageSummaryFor(form, context.now);
  return (
    <FormEditor
      stage={{ title: stage.title, live: stage.live, soon: stage.stage === "opens-later" }}
      form={projectFormForStaff(form, context)}
      sets={setsInFormOrder(form, sets).map((set) => projectSetForEditor(set, form, sets))}
      fixedAfter={fixedSectionsAfter(form.round.availabilityGrid)}
      initialSetId={typeof query.set === "string" ? query.set : null}
      homeHref={applicationFormPath(form.round.id)}
    />
  );
}
