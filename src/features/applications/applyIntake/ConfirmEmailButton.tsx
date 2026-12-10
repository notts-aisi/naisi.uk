"use client";

import { useId, useRef, useState } from "react";
import { useHydrated } from "@/hooks/useHydrated";
import { sendConfirmationLink, saveAndConfirmAddress } from "./confirmClient";
import type { ConfirmTarget } from "@/lib/applications/intakes/apply/confirmTarget";
import { FIELD_LIMITS } from "@/lib/firestore/users";
import { ADD_ADDRESS_LINE, ADDRESS_LABEL, CANCEL_DIFFERENT_ADDRESS, USE_DIFFERENT_ADDRESS } from "@/lib/applications/applicant/uniEmailWords";
import form from "@/features/applications/apply/form.module.css";
import * as W from "./words";

/**
 * "Confirm it now": the one button beside "once your university email is confirmed". With an address on the account
 * it starts the site's own confirmation (the link emailed to that address, the same request the form and the profile
 * make) and asks the page the link lands on to offer the way back to where the person started. Beside it, "Use a
 * different address" opens one field, filled with the address on the account, for somebody who mistyped it.
 *
 * An account with NO address has nothing to confirm yet and nowhere on the site to add one (the profile page is
 * behind approval), so it is given a small form: a line, the field, and "Confirm it now". What is typed goes to
 * `POST /api/admissions/applications/me/university-email`, which holds it to every rule the profile holds an address
 * to, stores it unconfirmed and sends the same email.
 */
export default function ConfirmEmailButton({ target }: { target: ConfirmTarget }) {
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The address the account holds as far as this page knows: it follows a successful save, so the next press is for it.
  const [address, setAddress] = useState<string | null>(target.address);
  const [typed, setTyped] = useState(target.address ?? "");
  const [editing, setEditing] = useState(false);
  const fieldId = useId();
  // The box is uncontrolled and read when the button is pressed, so what was typed before the page was live is not lost.
  const box = useRef<HTMLInputElement>(null);
  // Every button here is disabled in the server markup and until React has taken the page over: a press before that
  // would reach nothing (no request, no message), which is the honest description of a page nothing is listening to yet.
  const hydrated = useHydrated();

  async function press() {
    setBusy(true);
    setNote(null);
    const done = await sendConfirmationLink(address as string, target.preferredName, target.back);
    setBusy(false);
    setNote(done.ok ? W.confirmEmailed(address as string, done.sent) : done.error);
  }

  async function saveTyped() {
    setBusy(true);
    setNote(null);
    const done = await saveAndConfirmAddress(box.current?.value ?? typed, target.back);
    setBusy(false);
    if (done.ok) {
      setAddress(done.address);
      setTyped(done.address);
      setEditing(false);
      setNote(W.confirmEmailed(done.address, done.sent));
      return;
    }
    if (done.address) {
      // Stored, and only the email did not go: the plain button can send it again.
      setAddress(done.address);
      setTyped(done.address);
      setEditing(false);
    }
    setNote(done.error);
  }

  const noteLine = note ? <span role="status"> {note}</span> : null;

  if (!address || editing) {
    return (
      <span>
        {!target.address && !address ? <span className={form.help}>{ADD_ADDRESS_LINE}</span> : null}
        <div className={form.field}>
          <label htmlFor={fieldId} className={form.label}>
            {ADDRESS_LABEL}
          </label>
          <input
            id={fieldId}
            ref={box}
            type="email"
            inputMode="email"
            autoComplete="email"
            className={form.input}
            maxLength={FIELD_LIMITS.universityEmail}
            defaultValue={typed}
            onChange={(event) => setTyped(event.currentTarget.value)}
          />
        </div>
        <button type="button" className={form.textLink} disabled={!hydrated || busy} onClick={() => void saveTyped()}>
          {busy ? W.SENDING : W.CONFIRM_NOW}
        </button>
        {address ? (
          <>
            {" "}
            <button type="button" className={form.textLink} disabled={!hydrated || busy} onClick={() => { setEditing(false); setTyped(address); }}>
              {CANCEL_DIFFERENT_ADDRESS}
            </button>
          </>
        ) : null}
        {noteLine}
      </span>
    );
  }
  return (
    <span>
      <button type="button" className={form.textLink} disabled={!hydrated || busy} onClick={() => void press()}>
        {busy ? W.SENDING : W.CONFIRM_NOW}
      </button>{" "}
      <button type="button" className={form.textLink} disabled={!hydrated || busy} onClick={() => { setEditing(true); setNote(null); }}>
        {USE_DIFFERENT_ADDRESS}
      </button>
      {noteLine}
    </span>
  );
}
