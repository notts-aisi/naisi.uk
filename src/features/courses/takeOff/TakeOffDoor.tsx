"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { HydratedButton } from "@/components/ui/Hydrated";
import TakeOffSheet from "./TakeOffSheet";

/**
 * "TAKE OFF THE COURSE" ON AN INTAKE'S PERSON PAGE: the button beside Move,
 * and the one question it opens (`TakeOffSheet`), which asks the run's remove
 * route everything it says. The page offers it only where that route takes
 * somebody off (the loader's `takeOff`), and only to the intake's lead and an
 * admin. When the press goes, what it came to is said here, and the page is
 * read again, so where the place stands says what happened.
 *
 * It sits beside the sheet, in the take-off's own folder: one question,
 * however somebody is taken off.
 */
export default function TakeOffDoor({ runId, uid, label, className, saidClassName }: { runId: string; uid: string; label: string; className: string; saidClassName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  /** The press went: say what it came to, and read the page again. */
  const done = (text: string) => {
    setOpen(false);
    setSaid(text);
    router.refresh();
  };
  return (
    <>
      <HydratedButton type="button" className={className} onClick={() => setOpen(true)}>
        {label}
      </HydratedButton>
      {said ? (
        <p className={saidClassName} role="status">
          {said}
        </p>
      ) : null}
      {open ? <TakeOffSheet runId={runId} uid={uid} onClose={() => setOpen(false)} onDone={done} /> : null}
    </>
  );
}
