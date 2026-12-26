import FlagsList from "@/features/admin/flags/FlagsList";

export const dynamic = "force-dynamic";

/**
 * Flags, under People: every flag on every record, whose it is, its kind,
 * who set it and when, and which are due a second look. Never a reason.
 *
 * A Server Component that only draws the list. `requireAdminPage()` in the
 * `(admin-only)` group's layout is the gate; nothing here repeats it. The
 * list is read by the client through `POST /api/admin/flags/open`, which
 * records the opening before it answers, so drawing this page writes nothing
 * on the server and a prefetch of it opens nothing.
 */
export default function AdminFlagsPage() {
  return <FlagsList />;
}
