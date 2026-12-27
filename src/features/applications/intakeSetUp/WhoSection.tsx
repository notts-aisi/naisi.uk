"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import Chip from "@/components/ui/Chip";
import InitialsChip from "@/components/ui/InitialsChip";
import ResponsiveSelect, { type ResponsiveSelectOption } from "@/components/ui/ResponsiveSelect";
import SavedFlash from "@/components/ui/SavedFlash";
import { changeReviewer } from "@/features/applications/intakeReview/reviewClient";
import { LEAD_LINE, REVIEWER_NOTES, type SetUpView } from "@/lib/applications/intakes/setUp/model";
import { useIntakeSave, type SaveLine } from "./setUpClient";
import styles from "./setUp.module.css";

/**
 * WHO LEADS AND REVIEWS an intake: its lead, with the line saying what a lead
 * may do, and its reviewers, each with what else they are. An admin names
 * the lead; an admin or the lead adds and takes off reviewers, one person at
 * a time through the reviewers' own route, which checks each newly named
 * person's standing against their live account. One lead: more than one is
 * not built.
 */

export const ADD_A_LEAD = "Add a lead";
export const CHANGE_THE_LEAD = "Change the lead";
export const ADD_A_REVIEWER = "Add a reviewer";
export const TAKE_OFF = "Take off";

export default function WhoSection({ view, idPrefix }: { view: SetUpView; idPrefix: string }) {
  const router = useRouter();
  const lead = useIntakeSave(view.termId, view.intakeId);
  const [choosingLead, setChoosingLead] = useState(false);
  const [leadPick, setLeadPick] = useState(view.lead?.uid ?? "");
  const [addingReviewer, setAddingReviewer] = useState(false);
  const [reviewerPick, setReviewerPick] = useState("");
  const [reviewerLine, setReviewerLine] = useState<SaveLine>({ state: "idle", at: null, error: null });
  const admin = view.reader === "admin";
  const busy = lead.line.state === "saving" || reviewerLine.state === "saving";

  const leadOptions: ResponsiveSelectOption[] = [
    { value: "", label: "Nobody yet" },
    ...view.leadChoices.map((person) => ({ value: person.uid, label: person.name })),
  ];
  const named = new Set(view.reviewers.map((person) => person.uid));
  const reviewerOptions: ResponsiveSelectOption[] = [
    { value: "", label: "Choose somebody" },
    ...view.reviewerChoices.filter((person) => !named.has(person.uid)).map((person) => ({ value: person.uid, label: person.name })),
  ];

  async function reviewer(change: { add: string } | { remove: string }) {
    setReviewerLine({ state: "saving", at: null, error: null });
    try {
      await changeReviewer(view.reviewApi, change);
      setReviewerLine({ state: "saved", at: Date.now(), error: null });
      setAddingReviewer(false);
      setReviewerPick("");
      router.refresh();
    } catch (err) {
      setReviewerLine({ state: "error", at: null, error: err instanceof Error ? err.message : "That did not save. Try again." });
    }
  }

  return (
    <div className={styles.who}>
      <div className={styles.whoHead}>
        <h3 className={styles.kicker}>Lead</h3>
        {admin && !choosingLead && (
          <HydratedUiButton type="button" variant="ghost" size="sm" onClick={() => {
              setLeadPick(view.lead?.uid ?? "");
              setChoosingLead(true);
            }} disabled={busy || view.takenOff}>
            {view.lead ? CHANGE_THE_LEAD : (
              <>
                <span aria-hidden="true">+ </span>
                {ADD_A_LEAD}
              </>
            )}
          </HydratedUiButton>
        )}
      </div>
      {view.lead ? (
        <div className={styles.personRow}>
          <InitialsChip name={view.lead.name} uid={view.lead.uid} />
          <div className={styles.personText}>
            <span className={styles.personName}>{view.lead.name}</span>
            <span className={styles.quiet}>{LEAD_LINE}</span>
          </div>
          <Chip tone="accent" size="sm">
            Lead
          </Chip>
        </div>
      ) : (
        <p className={styles.quiet}>No lead yet.</p>
      )}
      {choosingLead && (
        <div className={styles.pickRow}>
          <ResponsiveSelect
            id={`${idPrefix}-lead`}
            value={leadPick}
            onChange={setLeadPick}
            options={leadOptions}
            ariaLabel="Lead"
            disabled={busy}
          />
          <HydratedUiButton
            type="button"
            size="sm"
            onClick={async () => {
              if (await lead.save({ leadUid: leadPick || null })) setChoosingLead(false);
            }}
            disabled={busy || leadPick === (view.lead?.uid ?? "")}
          >
            Save
          </HydratedUiButton>
          <HydratedUiButton type="button" variant="ghost" size="sm" onClick={() => setChoosingLead(false)} disabled={busy}>
            Cancel
          </HydratedUiButton>
        </div>
      )}
      <SavedFlash state={lead.line.state} at={lead.line.at} errorWords={lead.line.error ?? undefined} />

      <div className={styles.whoHead}>
        <h3 className={styles.kicker}>
          Reviewers · {view.reviewers.length}
        </h3>
        {!addingReviewer && (
          <HydratedUiButton type="button" variant="ghost" size="sm" onClick={() => setAddingReviewer(true)} disabled={busy || view.takenOff}>
            <span aria-hidden="true">+ </span>
            {ADD_A_REVIEWER}
          </HydratedUiButton>
        )}
      </div>
      {addingReviewer && (
        <div className={styles.pickRow}>
          <ResponsiveSelect
            id={`${idPrefix}-reviewer`}
            value={reviewerPick}
            onChange={setReviewerPick}
            options={reviewerOptions}
            ariaLabel="Reviewer"
            disabled={busy}
          />
          <HydratedUiButton type="button" size="sm" onClick={() => void reviewer({ add: reviewerPick })} disabled={busy || reviewerPick === ""}>
            Add
          </HydratedUiButton>
          <HydratedUiButton type="button" variant="ghost" size="sm" onClick={() => setAddingReviewer(false)} disabled={busy}>
            Cancel
          </HydratedUiButton>
        </div>
      )}
      {view.reviewers.length === 0 ? (
        <p className={styles.quiet}>Nobody is down to review yet.</p>
      ) : (
        <ul className={styles.people}>
          {view.reviewers.map((person) => (
            <li key={person.uid} className={styles.personRow}>
              <InitialsChip name={person.name} uid={person.uid} />
              <div className={styles.personText}>
                <span className={styles.personName}>{person.name}</span>
                <span className={styles.quiet}>{REVIEWER_NOTES[person.note]}</span>
              </div>
              <HydratedUiButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void reviewer({ remove: person.uid })}
                disabled={busy || view.takenOff}
                aria-label={`${TAKE_OFF}: ${person.name}`}
              >
                {TAKE_OFF}
              </HydratedUiButton>
            </li>
          ))}
        </ul>
      )}
      <SavedFlash state={reviewerLine.state} at={reviewerLine.at} errorWords={reviewerLine.error ?? undefined} />
    </div>
  );
}
