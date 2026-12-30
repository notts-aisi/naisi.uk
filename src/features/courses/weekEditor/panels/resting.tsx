"use client";

import { MissingThing, PanelHint, PanelPart } from "@/components/ui/EditorParts";
import { WeekOwnerField } from "@/features/applications/weeks/WeekOwnerField";
import { missingOf } from "@/lib/courses/weekEditor/missing";
import { weekMinutesWords } from "@/lib/courses/weekEditor/outline";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import { OPENS_LINE, READY_WORDS } from "@/lib/courses/weekEditor/words/ready";
import { weekOpensTo } from "@/lib/courses/weekOpens";
import { NO_OWNER, OWNER_LABEL } from "@/lib/courses/weeksTab/words";
import type { ToolProps } from "../tools";
import styles from "../weekEditor.module.css";
import own from "../ready.module.css";

/**
 * THE PANEL WITH NOTHING CHOSEN, top to bottom:
 *  - "Before it can be ready": how many things the week still lacks and each
 *    of them, with "Go to it", which chooses that block and brings it into
 *    view (`missingOf`, the one list "Mark as ready" reads too). On a week
 *    already marked ready the head reads "Still missing" and nothing is
 *    taken back. Not drawn when nothing is missing.
 *  - "The week’s settings": its owner, through the Weeks tab's own field and
 *    route, the answer told to the store, once the week is stored with
 *    something in it (the route needs its page); and when it opens to the
 *    people with a place ("Opens"), asked of the one function for when a week
 *    opens (`weekOpensTo`) with the week as the store holds it now, for a
 *    participant on a course of a per-course term (the editor opens only on
 *    such a course), so marking it ready, or not, says so at once.
 *  - The week's minutes in all, added up from the sections, and how to
 *    choose something.
 */
export default function RestingPanel({ data, blocks, unsaved, facts, owner, owners, setFacts, select }: ToolProps) {
  const { runId, weekId } = data;
  const missing = missingOf(blocks);
  // The owner's route needs the week's page: stored with something in it, as the page opened or by a Save since.
  const hasPage = data.stored.blocks.length > 0 || (!unsaved && blocks.length > 0);
  return (
    <>
      {missing.length > 0 && (
        <PanelPart title={facts.ready ? READY_WORDS.stillMissing : READY_WORDS.beforeReady}>
          <p className={own.count}>{READY_WORDS.things(missing.length)}</p>
          <ul className={own.missingList} role="list">
            {missing.map((thing, at) => (
              <li key={`${thing.blockId}:${at}`}>
                <MissingThing words={thing.words} goLabel={READY_WORDS.goToIt} onGo={() => select(thing.blockId)} />
              </li>
            ))}
          </ul>
        </PanelPart>
      )}
      <PanelPart title={READY_WORDS.weeksSettings}>
        <div className={own.setting}>
          <span className={own.settingLabel}>{READY_WORDS.opens}</span>
          <span>{weekOpensTo(facts, "participant", true) ? OPENS_LINE.ready : OPENS_LINE.notReady}</span>
        </div>
        {owners.length > 0 && hasPage ? (
          <WeekOwnerField runId={runId} weekId={weekId} owners={owners} value={owner?.uid ?? owners[0].uid} onChosen={(ownerUid) => setFacts({ ownerUid })} />
        ) : (
          <div className={own.setting}>
            <span className={own.settingLabel}>{OWNER_LABEL}</span>
            <span>{owner?.name ?? NO_OWNER}</span>
            {owners.length > 0 && <PanelHint>{READY_WORDS.ownerOnceSaved}</PanelHint>}
          </div>
        )}
      </PanelPart>
      <PanelPart title={EDITOR_WORDS.minutesInAll}>
        <p className={styles.panelValue}>{weekMinutesWords(blocks)}</p>
        <PanelHint>{EDITOR_WORDS.addedUp}</PanelHint>
      </PanelPart>
      <PanelPart>
        <PanelHint>{EDITOR_WORDS.chooseAnything}</PanelHint>
      </PanelPart>
    </>
  );
}
