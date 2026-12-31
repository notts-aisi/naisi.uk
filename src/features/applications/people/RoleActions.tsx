"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { HydratedButton, HydratedUiButton } from "@/components/ui/Hydrated";
import Modal from "@/components/ui/Modal";
import { changeReviewer } from "@/features/applications/intakeReview/reviewClient";
import { saveIntakeRequest } from "@/features/courses/intakeMutations";
import type { AddRoles } from "@/lib/applications/intakes/byHand/dialog";
import * as R from "@/lib/applications/intakes/byHand/roleWords";
import { CANCEL } from "@/lib/applications/intakes/byHand/words";
import { rolePillsOf, type ListPill } from "@/lib/applications/people/intakeListView";
import { leadChangeBody, roleActionsFor, type RoleAction } from "@/lib/applications/people/roleActions";
import * as T from "@/lib/applications/people/roleActionWords";
import { RoleSay } from "./AddSomebody";
import styles from "./RoleActions.module.css";

/**
 * GIVING AND TAKING A ROLE FROM PEOPLE: a person's row menu (`RoleMenuItems`,
 * with the list holding the one open `RoleDialog`, so a dialog outlives the
 * menu that opened it) and their panel (`RoleButtons`) offer each only where
 * `roleActionsFor` does, and the server's writers ask again. Every one is
 * asked once. Making a lead says first what a lead can do on this intake, in
 * the words Add somebody says it (`RoleSay`); the other three say that nobody
 * is emailed, which is true of all four.
 */

/** The person, with the pills their row draws: what making them a lead says they are now. */
type Person = { uid: string; name: string; firstName: string; pills: readonly ListPill[] };

const labelOf = (action: RoleAction, first: string): string =>
  ({
    "make-lead": R.makeALead(first),
    "add-reviewer": R.addAsReviewer(first),
    "take-off-lead": T.takeOffAsLead(first),
    "take-off-reviewer": T.takeOffAsReviewer(first),
  })[action];

/** The lines of a More menu, inside its list: each opens its question through `onPick`. */
export function RoleMenuItems({
  roles,
  person,
  onPick,
  itemClassName,
}: {
  roles: AddRoles;
  person: Person;
  onPick: (action: RoleAction) => void;
  itemClassName?: string;
}) {
  return (
    <>
      {roleActionsFor(roles, person.uid).map((action) => (
        <li key={action} role="none">
          <HydratedButton type="button" role="menuitem" className={itemClassName} onClick={() => onPick(action)}>
            {labelOf(action, person.firstName)}
          </HydratedButton>
        </li>
      ))}
    </>
  );
}

/** The kit's buttons in a row, each opening its question: the panel's. */
export function RoleButtons({
  termId,
  intakeId,
  roles,
  person,
  onSaid,
}: {
  termId: string;
  intakeId: string;
  roles: AddRoles;
  person: Person;
  onSaid?: (line: string) => void;
}) {
  const [action, setAction] = useState<RoleAction | null>(null);
  const actions = roleActionsFor(roles, person.uid);
  if (actions.length === 0) return null;
  return (
    <>
      {actions.map((each) => (
        <HydratedUiButton key={each} type="button" variant="secondary" onClick={() => setAction(each)}>
          {labelOf(each, person.firstName)}
        </HydratedUiButton>
      ))}
      {action ? (
        <RoleDialog termId={termId} intakeId={intakeId} roles={roles} person={person} action={action} onClose={() => setAction(null)} onSaid={onSaid} />
      ) : null}
    </>
  );
}

/**
 * ONE ROLE'S QUESTION, open while mounted: the press goes through the writer
 * that already exists (`PUT …/intake` for a lead, `PUT …/review/setup/reviewers`
 * for a reviewer), and the page is read again after it.
 */
export function RoleDialog({
  termId,
  intakeId,
  roles,
  person,
  action,
  onClose,
  onSaid,
}: {
  termId: string;
  intakeId: string;
  roles: AddRoles;
  person: Person;
  action: RoleAction;
  onClose: () => void;
  onSaid?: (line: string) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const first = person.firstName;
  const reviews = roles.reviewerUids.includes(person.uid);
  const admin = roles.eligible.find((each) => each.uid === person.uid)?.admin === true;

  async function act(close: () => void) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      if (action === "make-lead") await saveIntakeRequest(termId, intakeId, leadChangeBody(person.uid, "add"));
      else if (action === "take-off-lead") await saveIntakeRequest(termId, intakeId, leadChangeBody(person.uid, "remove"));
      else await changeReviewer(roles.reviewApi, action === "add-reviewer" ? { add: person.uid } : { remove: person.uid });
      const said = {
        "make-lead": R.madeALead(first),
        "add-reviewer": R.addedAsReviewer(first),
        "take-off-lead": T.noLongerALead(first),
        "take-off-reviewer": T.noLongerReviews(first),
      }[action];
      close();
      onSaid?.(said);
      router.refresh();
    } catch (err) {
      setProblem(err instanceof Error && err.message ? err.message : R.COULD_NOT_GIVE);
    } finally {
      setBusy(false);
    }
  }

  if (action === "make-lead") {
    return (
      <Modal open onClose={onClose} ariaLabel={R.makeLeadTitle(person.name)} width="sm" sheet>
        {(dismiss) => (
          <div className={styles.dialog}>
            <RoleSay role="lead" roles={roles} name={person.name} first={first} reviews={reviews} admin={admin} now={rolePillsOf(person.pills)} />
            {problem ? (
              <p className={styles.problem} role="alert">
                {problem}
              </p>
            ) : null}
            <div className={styles.actions}>
              <HydratedUiButton type="button" variant="ghost" onClick={dismiss} disabled={busy}>
                {reviews ? R.KEEP_AS_REVIEWER : CANCEL}
              </HydratedUiButton>
              <HydratedUiButton type="button" onClick={() => void act(dismiss)} disabled={busy}>
                {R.makeALead(first)}
              </HydratedUiButton>
            </div>
          </div>
        )}
      </Modal>
    );
  }
  const title =
    action === "add-reviewer" ? T.addReviewerTitle(person.name) : action === "take-off-lead" ? T.takeOffLeadTitle(person.name) : T.takeOffReviewerTitle(person.name);
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={title}
      body={<p>{R.NOBODY_EMAILED}</p>}
      confirmLabel={action === "add-reviewer" ? R.addAsReviewer(first) : T.takeOff(first)}
      cancelLabel={action === "take-off-lead" ? T.KEEP_AS_LEAD : action === "take-off-reviewer" ? R.KEEP_AS_REVIEWER : CANCEL}
      closeOnConfirm={false}
      busy={busy}
      problem={problem}
      onConfirm={(_reason, close) => void act(close)}
    />
  );
}
