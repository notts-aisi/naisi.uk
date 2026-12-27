import type { EverybodyView, PersonOnCourse, Place } from "@/lib/applications/intakes/everybody/model";
import { firstWord } from "../review/people";
import { countRows } from "./filters";
import { movingLinks } from "./model";
import type { PeopleView, PersonCategory, PersonComing, PersonRow, PersonStatus } from "./views";
import { placesSentence } from "./words";

/**
 * AN INTAKE'S PEOPLE TAB, worked out from the list of everybody on the course
 * (`src/lib/applications/intakes/everybody/`), in the shape the tab already
 * draws for a programme on a combined form (`./views.ts`), so the table, its
 * filters and its words are the same screen for either kind of term.
 *
 * WHO IS A ROW: everybody the list gives a place on the course, whatever
 * became of it, exactly as the list says it (the place's own status, laid
 * over by their seat on the run). Staff who hold no place are not rows, as on
 * a combined form's tab.
 *
 *  - Holding a place: a place sent and not answered, "I'm coming" or an
 *    invitation accepted, placed in a group, or finished.
 *  - Gave their place back: "I can't make it", "No thanks" to an invitation,
 *    left the run, or taken off it; somebody who left or was taken off reads
 *    "Left the programme" or "Taken off the programme", in the words the tab
 *    already uses for a combined form's run.
 *  - Invited: an invitation not answered yet.
 *
 * Somebody the run alone places (`place.placeWithoutOffer`: put on the course
 * by hand) is a row in whichever kind their seat makes them, and was asked
 * nothing: "Coming?" reads "Not asked", under neither Coming nor Haven't
 * said. With no application on file too (`place.noApplication`) they were
 * added by hand: the row has no application link and says so in its place
 * (`addedByHand`).
 *
 * WHAT IS LEFT OUT, because an intake does not keep it where staff read it:
 * when they are free (`free` is "not-on-file", and the table draws no column
 * for it), the degree line (empty), the reason somebody gave a place back
 * (a list never shows what somebody wrote: their own page reads it for the
 * lead and admins), a day to answer an invitation by (an intake stores none), and
 * the day to confirm a place by (a combined form's alone). Nothing of an
 * application's answers, no review, no score and no address is in the list,
 * so none can be here: every field below is copied from it by name.
 *
 * Pure: the loader reads (`./hubLoad.ts`), this decides.
 */

/** The run's facts the list does not carry, read by the loader beside it. */
export type IntakeRunFacts = {
  /** The run's live groups by id, in the board's order: the order rows in a group come in. */
  groupOrder: readonly string[];
  /** Whether somebody could be moved to another group for good, or sent to one for a week: the run's own refusals, as a combined form's tab asks them. */
  movable: boolean;
};

export type IntakePeopleInput = {
  view: EverybodyView;
  /** Who is looking: their own row links to no application. */
  viewerUid: string;
  /** The intake's own address in the hub, for the links each row offers. */
  programmePath: string;
  run: IntakeRunFacts;
};

/** The person's place on the course, or null for staff who hold none. */
function placeIn(person: PersonOnCourse): Place | null {
  const role = person.roles.find((each) => each.kind === "participant");
  return role && role.kind === "participant" ? role.place : null;
}

/** Which of the tab's three kinds of person the place makes them. */
export function categoryOfPlace(place: Pick<Place, "status">): PersonCategory {
  switch (place.status) {
    case "offered":
    case "coming":
    case "placed":
    case "finished":
      return "holding";
    case "invited":
      return "invited";
    case "gave-back":
    case "declined":
    case "left":
    case "taken-off":
    // Never drawn: a place withdrawn before it was answered is left off the tab (`intakePeopleView`).
    case "withdrawn":
      return "gave-back";
  }
}

/** The Status column, in the tab's own words for each. */
function statusOfPlace(place: Place): PersonStatus {
  switch (place.status) {
    case "offered":
    case "coming":
    case "placed":
    case "finished":
      return { kind: "holding" };
    case "invited":
      return { kind: "invited", until: place.replyBy?.words ?? null, on: place.offeredOn?.words ?? null };
    case "left":
    case "taken-off":
      return { kind: "left", on: place.endedOn?.words ?? null, by: place.status === "taken-off" ? "staff" : "themselves" };
    case "gave-back":
    case "declined":
    // Never drawn: see `categoryOfPlace`.
    case "withdrawn":
      // No reason on an intake's list: their own page reads it, for the lead and admins alone.
      return { kind: "gave-back", reason: null, on: place.endedOn?.words ?? null };
  }
}

/**
 * "Coming?": yes once they said "I'm coming" or accepted the invitation, with
 * the day when it is on record; a place held and not said yet is "Not yet";
 * a place given back is "No", as a combined form's tab says it. Somebody whose
 * place no offer and no invitation gave was never asked: "Not asked", in every
 * state, never an answer they did not give.
 */
function comingOfPlace(place: Place, category: PersonCategory): PersonComing {
  if (place.placeWithoutOffer) return { kind: "not-asked" };
  if (category === "gave-back") return { kind: "no" };
  if (category === "invited") return { kind: "not-yet" };
  if (place.status === "coming" || place.saidYesOn !== null) return { kind: "yes", on: place.saidYesOn?.words ?? null };
  return { kind: "not-yet" };
}

const CATEGORY_ORDER: Record<PersonCategory, number> = { holding: 0, "gave-back": 1, invited: 2 };

/** THE TAB'S VIEW of an intake, for the reader the list was given to. */
export function intakePeopleView(input: IntakePeopleInput): PeopleView {
  const { view, programmePath, run } = input;
  const groupAt = new Map(run.groupOrder.map((id, at) => [id, at] as const));

  const rows: (PersonRow & { order: number })[] = [];
  for (const person of view.people) {
    const place = placeIn(person);
    // A place withdrawn before it was answered holds nothing and is in no filter, so it is no row of the tab.
    if (!place || place.status === "withdrawn") continue;
    const category = categoryOfPlace(place);
    // Somebody who left the run or was taken off it is in no group now, as a combined form's tab draws them.
    const ended = place.status === "left" || place.status === "taken-off";
    const group = !ended ? place.group : null;
    const personPath = `${programmePath}/people/${encodeURIComponent(person.uid)}`;
    // An application to open, as the place says it, never worked out from a status a seat may have overwritten:
    // an invitation's record is no application (`noApplication`, whatever became of it), nor is nothing on file
    // (the row then says so where the link would be, `addedByHand`), and one kept back for a check is opened by
    // nobody, so neither the link nor the words. An application on file otherwise (on hold, say) keeps its link.
    const applied = !place.noApplication && !place.applicationKeptBack;
    // Who facilitates a group that still meets sits only in the group they run, so is never offered a move.
    const facilitates = person.roles.some((role) => role.kind === "facilitator");
    rows.push({
      uid: person.uid,
      name: person.name,
      firstName: firstWord(person.name) || person.name,
      detail: "",
      category,
      group: group ? group.name : null,
      coming: comingOfPlace(place, category),
      free: { kind: "not-on-file" },
      status: statusOfPlace(place),
      personHref: personPath,
      applicationHref:
        applied && person.uid !== input.viewerUid
          ? `${programmePath}/review/applications/${encodeURIComponent(person.uid)}`
          : null,
      ...(place.placeWithoutOffer && place.noApplication ? { addedByHand: true as const } : {}),
      groupsHref: category === "holding" && view.runId !== null ? `${programmePath}/groups` : null,
      // The two ways to change somebody's group, offered as a combined form's tab offers them:
      // placed in a group of the run that still meets, told it, on a run that takes a move.
      ...movingLinks(place.status === "placed" && group !== null && group.told && run.movable && !facilitates, personPath),
      order: CATEGORY_ORDER[category] * 1000 + (category === "holding" ? (group ? (groupAt.get(group.id) ?? 998) : 999) : 0),
    });
  }

  rows.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "en") || a.uid.localeCompare(b.uid));
  const out: PersonRow[] = rows.map(({ order: _order, ...row }) => row);
  const gaveBack = out.filter((row) => row.category === "gave-back");
  const left = gaveBack.filter((row) => row.status.kind === "left").length;
  return {
    roundId: view.termId,
    programmeId: view.intakeId,
    programmeName: view.courseName,
    viewer: view.reader,
    blank: null,
    sentence: placesSentence(out.filter((row) => row.category === "holding").length, gaveBack.length - left, left),
    confirm: null,
    counts: countRows(out),
    rows: out,
    perCourse: true,
  };
}
