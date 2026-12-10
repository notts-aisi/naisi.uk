"use client";

import Select from "@/components/ui/Select";
import type { TestTo } from "@/lib/applications/intakes/testDestination";

/**
 * "Send the test to: me · the shared inbox (<address>)". The one choice every
 * test email of an intake has: the confirmation, an outcome email and an email
 * by stage. It carries one of two WORDS (`me`, `shared`) and never an address:
 * the server reads the shared inbox's address itself
 * (`src/lib/applications/intakes/testDestination.ts`), and the address drawn
 * here is only so a person can see where `shared` goes.
 *
 * Defaults to `me` wherever it is used. With no shared inbox set up, the second
 * choice is drawn and cannot be picked, and says why.
 */
export default function TestToChoice({
  value,
  onChange,
  sharedInbox,
  disabled = false,
  id,
}: {
  value: TestTo;
  onChange: (to: TestTo) => void;
  /** The society's shared inbox, or null when this copy of the site has none. */
  sharedInbox: string | null;
  disabled?: boolean;
  id: string;
}) {
  return (
    <label htmlFor={id} style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", flexWrap: "wrap" }}>
      <span>Send the test to:</span>
      <Select id={id} value={sharedInbox ? value : "me"} disabled={disabled} onChange={(event) => onChange(event.target.value === "shared" ? "shared" : "me")}>
        <option value="me">me</option>
        <option value="shared" disabled={!sharedInbox}>
          {sharedInbox ? `the shared inbox (${sharedInbox})` : "the shared inbox (not set up)"}
        </option>
      </Select>
    </label>
  );
}
