import type { DeciderApplicationView } from "@/lib/applications/intakes/review/project";
import DecidePanel from "./DecidePanel";

/**
 * THE NAMED PLACE FOR THE DECIDE PANEL on an application's page, below "All
 * reviews" and drawn for a decider alone. It hands the panel the application's
 * account id and the review API's address, and the panel reads what it draws
 * from the deciding routes, which ask who is calling.
 */
export default function DecidePanelSlot({ application, api }: { application: DeciderApplicationView; api: string }) {
  return <DecidePanel api={api} uid={application.uid} />;
}
