import type { DeciderApplicationView } from "@/lib/applications/intakes/review/project";

/**
 * THE NAMED PLACE FOR THE DECIDE PANEL on an application's page, below "All
 * reviews" and drawn for a decider alone. It draws nothing yet: deciding,
 * putting on hold and sending are the next piece of work, and they fill this
 * component, handed the application as the page read it. The page already
 * places it, so that piece changes this file and nothing around it.
 */
export default function DecidePanelSlot({ application }: { application: DeciderApplicationView }) {
  void application;
  return null;
}
