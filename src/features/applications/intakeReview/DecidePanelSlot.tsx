import type { DeciderApplicationView } from "@/lib/applications/intakes/review/project";
import FlagsCard from "@/features/admin/flags/FlagsCard";
import DecidePanel from "./DecidePanel";
import type { AdminFirst } from "./useAdminFirst";
import review from "./intakeReview.module.css";

/**
 * THE NAMED PLACE FOR THE DECIDE PANEL on an application's page, below "All
 * reviews" and drawn for a decider alone. It hands the panel the application's
 * account id and the review API's address, and the panel reads what it draws
 * from the deciding routes, which ask who is calling.
 *
 * For the lead it hands the panel the marker's answer too (`adminFirst`): the
 * panel draws nothing that decides until it has come, and with the marker
 * draws it in place of every control that decides. A press refused with the
 * marker turns the page to it (`onAdminFirst`).
 *
 * For an admin alone, below the panel: the person's Flags card, closed until
 * Open, on every application whether a flag exists or not, so drawing it
 * says nothing. Open is recorded as opened from an application. A lead's and a
 * reviewer's page never draws it, and nothing of it is in their payloads.
 */
export default function DecidePanelSlot({
  application,
  api,
  admin = false,
  adminFirst,
  retryAdminFirst,
  onAdminFirst,
}: {
  application: DeciderApplicationView;
  api: string;
  admin?: boolean;
  adminFirst: AdminFirst;
  retryAdminFirst?: () => void;
  onAdminFirst?: (admins: string[]) => void;
}) {
  return (
    <>
      <DecidePanel
        api={api}
        uid={application.uid}
        adminFirst={admin ? { state: "clear" } : adminFirst}
        retryAdminFirst={retryAdminFirst}
        onAdminFirst={admin ? undefined : onAdminFirst}
      />
      {admin ? (
        <section className={review.card} aria-label="Flags">
          <FlagsCard
            uid={application.uid}
            name={application.name || "No name"}
            firstName={application.name.trim().split(/\s+/)[0] || "No name"}
            from="application"
            recordHref={`/admin/members/${encodeURIComponent(application.uid)}`}
          />
        </section>
      ) : null}
    </>
  );
}
