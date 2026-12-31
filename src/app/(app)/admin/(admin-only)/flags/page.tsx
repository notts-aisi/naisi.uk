import FlagsList from "@/features/admin/flags/FlagsList";
import FlagsViews from "@/features/admin/flags/FlagsViews";
import { flagsViewOf } from "@/features/admin/flags/flagViews";
import SuggestedList from "@/features/admin/flags/SuggestedList";

export const dynamic = "force-dynamic";

/**
 * Flags, under People: every flag on every record, whose it is, its kind,
 * who set it and when, and which are due a second look. Never a reason.
 * Its second view (`?view=suggested`) is the people facilitators suggested
 * for the committee after a session, to flag Prioritise or set aside.
 *
 * A Server Component that only draws the view asked for. `requireAdminPage()`
 * in the `(admin-only)` group's layout is the gate; nothing here repeats it.
 * The list is read by the client through `POST /api/admin/flags/open`, which
 * records the opening before it answers, so drawing this page writes nothing
 * on the server and a prefetch of it opens nothing. The second view is read
 * through `GET /api/admin/committee-suggestions`, which reads no flag and
 * records nothing.
 */
export default async function AdminFlagsPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  if (flagsViewOf((await searchParams)?.view) === "suggested") return <SuggestedList />;
  return <FlagsList views={<FlagsViews current="every" />} />;
}
