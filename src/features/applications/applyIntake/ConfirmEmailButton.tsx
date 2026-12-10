"use client";

import Link from "next/link";
import { useState } from "react";
import { sendUniversityCheck } from "@/features/applications/apply/joinClient";
import type { ConfirmTarget } from "@/lib/applications/intakes/apply/confirmTarget";
import form from "@/features/applications/apply/form.module.css";
import * as W from "./words";

/**
 * "Confirm it now": the one button beside "once your university email is confirmed".
 * With an address on the account it starts the site's own confirmation (the link emailed
 * to that address, the same request the form and the profile make); with none it goes
 * to where one is added. It is a second way to PRESS the existing flow and builds no
 * flow of its own.
 */
export default function ConfirmEmailButton({ target }: { target: ConfirmTarget }) {
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!target.address) {
    return (
      <Link href={target.addHref} className={form.textLink}>
        {W.CONFIRM_NOW}
      </Link>
    );
  }
  const address = target.address;
  async function press() {
    setBusy(true);
    setNote(null);
    const done = await sendUniversityCheck(address, target.preferredName);
    setBusy(false);
    setNote(done.ok ? W.confirmEmailed(address, done.sent) : done.error);
  }
  return (
    <span>
      <button type="button" className={form.textLink} disabled={busy} onClick={() => void press()}>
        {busy ? W.SENDING : W.CONFIRM_NOW}
      </button>
      {note ? <span role="status"> {note}</span> : null}
    </span>
  );
}
