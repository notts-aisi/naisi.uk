"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { HydratedButton } from "@/components/ui/Hydrated";
import TakeOffSheet from "./TakeOffSheet";

/**
 * "TAKE OFF THE COURSE" ON AN INTAKE'S PERSON PAGE: the button beside Move,
 * and the one question it opens (`TakeOffSheet`), which asks the run's remove
 * route everything it says. The page offers it only where that route takes
 * somebody off (the loader's `takeOff`), and only to the intake's lead and an
 * admin.
 *
 * WHAT THE PRESS CAME TO STAYS ON THE SHEET UNTIL IT IS CLOSED: the route's
 * sentence (who was emailed, and when the leaving survey could not be added
 * to their email, that too), on the sheet's done state. Closing it reads the
 * page again, so where the place stands says what happened. Reading it again
 * sooner would take this door, and the sentence with it, off the page at
 * once: a place that has ended offers no take-off. A sheet closed while its
 * press is still going (Escape, or a press on the dimmed page) has nothing
 * left to show the sentence on, so the page is read again as soon as the
 * press has gone.
 *
 * It sits beside the sheet, in the take-off's own folder: one question,
 * however somebody is taken off.
 */
export default function TakeOffDoor({ runId, uid, label, className }: { runId: string; uid: string; label: string; className: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const { done, close } = doorHandlers({ said, setOpen, setSaid, refresh: () => router.refresh() });
  // A press that answered after its sheet was closed: nothing shows its sentence, so the page is read again now.
  useEffect(() => {
    if (answeredWhileShut(open, said)) router.refresh();
  }, [open, said, router]);
  return (
    <>
      <HydratedButton type="button" className={className} onClick={() => setOpen(true)}>
        {label}
      </HydratedButton>
      {open ? <TakeOffSheet runId={runId} uid={uid} onClose={close} onDone={done} said={said} /> : null}
    </>
  );
}

/**
 * What the door does when the press goes and when the sheet is closed, apart
 * from the component so a suite holds it without a browser.
 */
export function doorHandlers(door: {
  /** What the press came to, while the sheet shows it; null before a press. */
  said: string | null;
  setOpen: (open: boolean) => void;
  setSaid: (said: string | null) => void;
  /** Reads the page again. */
  refresh: () => void;
}): { done: (said: string) => void; close: () => void } {
  return {
    /**
     * The press went: the sheet keeps the route's sentence on its done state, and nothing is read again yet. (A press
     * that answers after the sheet was closed lands here too: see `answeredWhileShut`.)
     */
    done: (said) => door.setSaid(said),
    /** Closed: after a press the page is read again now; before one (or while one is going) nothing has happened yet. */
    close: () => {
      door.setOpen(false);
      if (door.said === null) return;
      door.setSaid(null);
      door.refresh();
    },
  };
}

/**
 * Whether a press answered while its sheet was shut (closed by Escape or the dimmed page while the press was going):
 * the door holds what it came to with no sheet to show it on, so the page is read again at once.
 */
export function answeredWhileShut(open: boolean, said: string | null): boolean {
  return !open && said !== null;
}
