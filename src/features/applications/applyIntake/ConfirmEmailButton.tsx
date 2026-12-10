"use client";

import { useState } from "react";
import { sendConfirmationLink } from "./confirmClient";
import type { ConfirmTarget } from "@/lib/applications/intakes/apply/confirmTarget";
import form from "@/features/applications/apply/form.module.css";
import * as W from "./words";

/**
 * "Confirm it now": the one button beside "once your university email is confirmed". It starts the site's own
 * confirmation (the link emailed to the address on the account, the same request the form and the profile make) and
 * asks the page the link lands on to offer the way back to where the person started. It builds no flow of its own.
 *
 * An account with no university address has nothing to confirm, so it draws nothing.
 */
export default function ConfirmEmailButton({ target }: { target: ConfirmTarget }) {
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const address = target.address;
  if (!address) return null;
  async function press() {
    setBusy(true);
    setNote(null);
    const done = await sendConfirmationLink(address as string, target.preferredName, target.back);
    setBusy(false);
    setNote(done.ok ? W.confirmEmailed(address as string, done.sent) : done.error);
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
