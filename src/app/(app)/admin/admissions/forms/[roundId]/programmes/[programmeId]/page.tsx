import { redirect } from "next/navigation";
import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import { opensProgrammeGroups, roleOnProgramme } from "@/lib/applications/access";
import { loadHubFormForStaff } from "@/lib/applications/editor/load";
import { applicationFormPath } from "@/lib/applications/editor/olderRounds";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { joinsByInvitation } from "@/lib/applications/intakes/review/world";
import { own } from "@/lib/applications/keys";
import { isId } from "@/lib/applications/normalise";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * A PROGRAMME'S OWN ADDRESS, with no tab: where a link to the programme
 * itself lands.
 *
 * Outside `(tabs)`, so it draws no head of its own. It asks the questions the
 * tabs' head asks (`loadHubProgrammeForStaff`: the term for somebody with a
 * role on it, the programme as the term's own key, the caller's role on it)
 * without the count of applications that loader adds, after the admissions
 * tree's gate, and only then forwards: an admin and the programme's lead to
 * its Overview, a reviewer to the applications they read. Anybody else, and
 * everybody at a programme that does not exist, is drawn the same "there is
 * no programme here" the tabs draw, so the address says nothing about
 * whether there is one.
 *
 * A TERM OF EITHER KIND (`loadHubFormForStaff`): a programme on a combined
 * form, or an intake of a per-course term. An intake's reviewer reads its
 * applications on Review, which the tabs draw in the place of the combined
 * form's Applications (`programmeTabs`), so that is where they are sent, and
 * an intake's admin and lead are sent to its home, which takes Overview's
 * place for an intake. A course people join by invitation has no Review, so
 * its reviewer is shown "there is no programme here", as its pages show them.
 */
export default async function ProgrammeAddressPage({
  params,
}: {
  params: Promise<{ roundId: string; programmeId: string }>;
}) {
  const [{ roundId, programmeId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const loaded = db && isId(programmeId) ? await loadHubFormForStaff(db, user, roundId) : null;
  const programme = loaded ? own(loaded.form.programmes, programmeId) : undefined;
  const role = loaded && programme ? roleOnProgramme(user, loaded.form, programme.id) : null;
  if (!loaded || !programme || !role) return <NoProgrammeHere roundId={roundId} />;
  const base = `${applicationFormPath(loaded.form.round.id)}/programmes/${programme.id}`;
  const perCourse = isPerCourseReading(loaded.form);
  // A course people join by invitation has no Review: its reviewer is shown what every page of it shows them.
  if (perCourse && db && !opensProgrammeGroups(role) && (await joinsByInvitation(db, loaded.form.round.id, programme.id))) {
    return <NoProgrammeHere roundId={roundId} />;
  }
  const applications = perCourse ? "review" : "applications";
  // An intake's first page is its home; a programme on a combined form's is its Overview.
  redirect(opensProgrammeGroups(role) ? `${base}/${perCourse ? "home" : "overview"}` : `${base}/${applications}`);
}
