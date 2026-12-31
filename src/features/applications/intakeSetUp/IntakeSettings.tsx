"use client";

import { useState } from "react";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import Card from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import SavedFlash from "@/components/ui/SavedFlash";
import Switch from "@/components/ui/Switch";
import { TickCards } from "@/components/ui/ChoiceCards";
import { datesBody, datesFormOf, datesOnlyAnAdminChanges, type DatesForm } from "@/lib/applications/intakes/setUp/datesForm";
import {
  ADMINS_ONLY_TITLE,
  HELD_ALONGSIDE_LABEL,
  JOIN_ONLINE_HINT,
  JOIN_ONLINE_LABEL,
  LEAD_SEES_THESE,
  ONLY_AN_ADMIN_CHANGES,
  SESSIONS_WORDS,
  TAKE_IT_OFF,
  applicationsRow,
  datesRows,
  dayLabel,
  groupSizeWords,
  joinRows,
  placesLine,
  promisedGroupsBySentence,
  takeOffSentence,
  takeOffTitle,
  weeksNote,
  type SettingRow,
  type SetUpView,
} from "@/lib/applications/intakes/setUp/model";
import type { JoinMode } from "@/lib/applications/intakes/model";
import ResponsiveSelect from "@/components/ui/ResponsiveSelect";
import DatesFields from "./DatesFields";
import FacilitatorFormCard from "./FacilitatorFormCard";
import PlacesFields, { placesBody, placesFormOf, type PlacesForm } from "./PlacesFields";
import WhoSection from "./WhoSection";
import { useIntakeSave } from "./setUpClient";
import styles from "./setUp.module.css";

/**
 * AN INTAKE'S SETTINGS TAB: everything it is set to, in one place, for an
 * admin and the intake's lead. Each card is saved on its own, with the kit's
 * saved line. What only an admin may change (who leads, how people join, the
 * applications switch, the term's other courses a place may be held
 * alongside, taking the course off its term) is shown to the lead as it is
 * and never offered, each shut button with the words the site says
 * a control is an admin's by ("Only an admin changes this."): the server
 * refuses it whatever a page sends.
 *
 * The certificate rule and Connections are not here yet, and an intake has
 * one lead.
 */

function Rows({ rows }: { rows: SettingRow[] }) {
  return (
    <dl className={styles.rows}>
      {rows.map((row) => (
        <div key={row.label} className={styles.row}>
          <dt className={styles.rowLabel}>{row.label}</dt>
          <dd className={styles.rowValue}>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function CardHead({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className={styles.cardHead}>
      <h2 className={styles.cardTitle}>{title}</h2>
      {action}
    </div>
  );
}

const JOIN_OPTIONS: { value: JoinMode; label: string }[] = [
  { value: "form", label: "By application" },
  { value: "invitation", label: "By invitation" },
];

export default function IntakeSettings({
  view,
  now,
  editDates = false,
}: {
  view: SetUpView;
  now: string;
  /** Open the Dates card's fields at once (`?edit=dates`). */
  editDates?: boolean;
}) {
  const at = new Date(now);
  const admin = view.reader === "admin";
  const locked = view.takenOff;

  // Dates.
  const dates = useIntakeSave(view.termId, view.intakeId);
  const [datesForm, setDatesForm] = useState<DatesForm | null>(() => (editDates && !locked ? datesFormOf(view) : null));
  const datesFrom = datesFormOf(view);
  const weeksFixed = weeksNote(view);

  // Places and groups.
  const places = useIntakeSave(view.termId, view.intakeId);
  const [placesForm, setPlacesForm] = useState<PlacesForm | null>(null);
  const placesFrom = placesFormOf(view);

  // How people join.
  const join = useIntakeSave(view.termId, view.intakeId);
  const [joinForm, setJoinForm] = useState<JoinMode | null>(null);

  // What only an admin does.
  const switchSave = useIntakeSave(view.termId, view.intakeId);
  const takeOff = useIntakeSave(view.termId, view.intakeId);
  const [confirmTakeOff, setConfirmTakeOff] = useState(false);
  const appsRow = applicationsRow(view, at);
  // People can hold this alongside: each tick or untick is saved at once, on both courses, and shown back as stored.
  const alongsideSave = useIntakeSave(view.termId, view.intakeId);
  const alongsideOptions = view.alongside?.options ?? [];
  const [ticked, setTicked] = useState<string[]>(() => view.alongside?.ticked ?? []);

  return (
    <div className={styles.settings}>
      <div className={styles.columns}>
        <div className={styles.column}>
          <Card padding="lg" as="section">
            <CardHead
              title="Dates"
              action={
                datesForm === null && !locked ? (
                  <HydratedUiButton type="button" variant="secondary" size="sm" onClick={() => setDatesForm(datesFrom)}>
                    Edit
                  </HydratedUiButton>
                ) : null
              }
            />
            {datesForm === null ? (
              <>
                <Rows rows={datesRows(view, at)} />
                {weeksFixed && <p className={styles.note}>{weeksFixed}</p>}
              </>
            ) : (
              <>
                <DatesFields
                  idPrefix="settings-dates"
                  form={datesForm}
                  onChange={setDatesForm}
                  plan={view.plan}
                  week1Fixed={view.week1Fixed}
                  withClosing
                  adminOnly={admin ? null : datesOnlyAnAdminChanges(view, at)}
                  promised={view.promisedGroupsBy && view.groupsOutOn ? promisedGroupsBySentence(view.promisedGroupsBy, dayLabel(view.groupsOutOn) ?? view.groupsOutOn) : null}
                  disabled={dates.line.state === "saving"}
                />
                <div className={styles.actions}>
                  <HydratedUiButton
                    type="button"
                    onClick={async () => {
                      const built = datesBody(datesForm, datesFrom, view.timeline, view.week1Fixed, view.groupsOut ? null : view.plan);
                      if (!built.ok) return dates.fail(built.error);
                      if (await dates.save(built.body)) setDatesForm(null);
                    }}
                    disabled={dates.line.state === "saving"}
                  >
                    Save the dates
                  </HydratedUiButton>
                  <HydratedUiButton type="button" variant="ghost" onClick={() => setDatesForm(null)} disabled={dates.line.state === "saving"}>
                    Cancel
                  </HydratedUiButton>
                </div>
              </>
            )}
            <SavedFlash state={dates.line.state} at={dates.line.at} errorWords={dates.line.error ?? undefined} />
          </Card>

          <Card padding="lg" as="section">
            <CardHead
              title="Places and groups"
              action={
                placesForm === null && !locked ? (
                  <HydratedUiButton type="button" variant="secondary" size="sm" onClick={() => setPlacesForm(placesFrom)}>
                    Edit
                  </HydratedUiButton>
                ) : null
              }
            />
            {placesForm === null ? (
              <>
                <Rows
                  rows={[
                    { label: "Places", value: placesLine(view) },
                    { label: "People in a group", value: groupSizeWords(view.peoplePerGroup) },
                    ...(view.sessionsMode === "online" ? [{ label: "Sessions", value: SESSIONS_WORDS.online }] : []),
                  ]}
                />
                {view.sessionsMode !== "online" && (
                  <Switch
                    id="settings-join-online"
                    checked={view.sessionsMode === "either"}
                    onChange={(on) => void places.save({ sessionsMode: on ? "either" : "in-person" })}
                    label={JOIN_ONLINE_LABEL}
                    description={JOIN_ONLINE_HINT}
                    disabled={locked || places.line.state === "saving"}
                  />
                )}
              </>
            ) : (
              <>
                <PlacesFields idPrefix="settings-places" form={placesForm} onChange={setPlacesForm} disabled={places.line.state === "saving"} />
                <div className={styles.actions}>
                  <HydratedUiButton
                    type="button"
                    onClick={async () => {
                      const built = placesBody(placesForm, placesFrom);
                      if (!built.ok) return places.fail(built.error);
                      if (Object.keys(built.body).length === 0) return setPlacesForm(null);
                      if (await places.save(built.body)) setPlacesForm(null);
                    }}
                    disabled={places.line.state === "saving"}
                  >
                    Save places
                  </HydratedUiButton>
                  <HydratedUiButton type="button" variant="ghost" onClick={() => setPlacesForm(null)} disabled={places.line.state === "saving"}>
                    Cancel
                  </HydratedUiButton>
                </div>
              </>
            )}
            <SavedFlash state={places.line.state} at={places.line.at} errorWords={places.line.error ?? undefined} />
          </Card>
        </div>

        <div className={styles.column}>
          <Card padding="lg" as="section">
            <CardHead
              title="How people join"
              action={
                admin && joinForm === null && !locked ? (
                  <HydratedUiButton type="button" variant="secondary" size="sm" onClick={() => setJoinForm(view.joinMode)}>
                    Edit
                  </HydratedUiButton>
                ) : null
              }
            />
            {joinForm === null ? (
              <Rows rows={joinRows(view, at)} />
            ) : (
              <>
                <ResponsiveSelect<JoinMode>
                  id="settings-join"
                  value={joinForm}
                  onChange={setJoinForm}
                  options={JOIN_OPTIONS}
                  ariaLabel="How people join"
                  disabled={join.line.state === "saving"}
                />
                <div className={styles.actions}>
                  <HydratedUiButton
                    type="button"
                    onClick={async () => {
                      if (joinForm === view.joinMode) return setJoinForm(null);
                      if (await join.save({ joinMode: joinForm })) setJoinForm(null);
                    }}
                    disabled={join.line.state === "saving"}
                  >
                    Save
                  </HydratedUiButton>
                  <HydratedUiButton type="button" variant="ghost" onClick={() => setJoinForm(null)} disabled={join.line.state === "saving"}>
                    Cancel
                  </HydratedUiButton>
                </div>
              </>
            )}
            {!admin && <p className={styles.note}>{ONLY_AN_ADMIN_CHANGES}</p>}
            <SavedFlash state={join.line.state} at={join.line.at} errorWords={join.line.error ?? undefined} />
          </Card>

          <Card padding="lg" as="section">
            <CardHead title="Who leads and reviews" />
            <WhoSection view={view} idPrefix="settings-who" />
          </Card>
        </div>
      </div>

      <FacilitatorFormCard termId={view.termId} intakeId={view.intakeId} />

      <Card padding="lg" as="section">
        <div className={styles.cardHead}>
          <h2 className={styles.cardTitle}>{ADMINS_ONLY_TITLE}</h2>
          {admin && <span className={styles.quiet}>{LEAD_SEES_THESE}</span>}
        </div>
        <div className={styles.adminRows}>
          <div className={styles.adminRow}>
            <div className={styles.adminText}>
              <h3 className={styles.rowTitle}>Applications</h3>
              <p className={styles.quiet}>{appsRow.sentence}</p>
            </div>
            {appsRow.button && (
              <div className={styles.adminAction}>
                <HydratedUiButton
                  type="button"
                  variant="secondary"
                  onClick={() => void switchSave.save(appsRow.button!.body)}
                  disabled={!admin || locked || switchSave.line.state === "saving"}
                >
                  {appsRow.button.label}
                </HydratedUiButton>
                {!admin && <p>{ONLY_AN_ADMIN_CHANGES}</p>}
              </div>
            )}
          </div>
          <SavedFlash state={switchSave.line.state} at={switchSave.line.at} errorWords={switchSave.line.error ?? undefined} />
          {alongsideOptions.length > 0 ? (
            <>
              <div className={styles.adminRow}>
                <div className={styles.adminText}>
                  <TickCards<string>
                    name="settings-alongside"
                    legend={HELD_ALONGSIDE_LABEL}
                    options={alongsideOptions.map((option) => ({ value: option.intakeId, label: option.name }))}
                    value={ticked}
                    onChange={async (next) => {
                      const was = ticked;
                      setTicked(next);
                      if (!(await alongsideSave.save({ heldAlongside: next }))) setTicked(was);
                    }}
                    note={admin ? null : ONLY_AN_ADMIN_CHANGES}
                    disabled={!admin || locked || alongsideSave.line.state === "saving"}
                  />
                </div>
              </div>
              <SavedFlash state={alongsideSave.line.state} at={alongsideSave.line.at} errorWords={alongsideSave.line.error ?? undefined} />
            </>
          ) : null}
          <div className={styles.adminRow}>
            <div className={styles.adminText}>
              <h3 className={styles.rowTitle}>{takeOffTitle(view.termLabel)}</h3>
              <p className={styles.quiet}>{takeOffSentence(view.held)}</p>
            </div>
            <div className={styles.adminAction}>
              <HydratedUiButton
                type="button"
                variant="danger"
                onClick={() => setConfirmTakeOff(true)}
                disabled={!admin || locked || view.held > 0 || takeOff.line.state === "saving"}
              >
                {TAKE_IT_OFF}
              </HydratedUiButton>
              {!admin && <p>{ONLY_AN_ADMIN_CHANGES}</p>}
            </div>
          </div>
          <SavedFlash state={takeOff.line.state} at={takeOff.line.at} errorWords={takeOff.line.error ?? undefined} />
        </div>
      </Card>

      <ConfirmDialog
        open={confirmTakeOff}
        onClose={() => setConfirmTakeOff(false)}
        title={`${takeOffTitle(view.termLabel)}?`}
        body={`${view.name} stops showing for ${view.termLabel}. Nothing of it is deleted, and nobody is emailed.`}
        confirmLabel={TAKE_IT_OFF}
        danger
        closeOnConfirm={false}
        busy={takeOff.line.state === "saving"}
        busyLabel="Taking it off…"
        onConfirm={async (_reason, close) => {
          if (await takeOff.save({ takeOff: true })) close();
        }}
        problem={takeOff.line.state === "error" ? takeOff.line.error : null}
      />
    </div>
  );
}
