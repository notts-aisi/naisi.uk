import "server-only";
import { GROUP_PILL, PLACE_PILL } from "@/lib/applications/intakes/decide/offerStands";
import type { EverybodyView, HeldRole, PersonOnCourse, Place } from "@/lib/applications/intakes/everybody/model";
import { firstWord } from "../review/people";
import { statusWords } from "./words";
import {
  FILTER_WORDS,
  LIST_WORDS,
  PHONE_WORDS,
  PILL_WORDS,
  replyByWords,
  wasInWords,
  type IntakeListView,
  type ListFilter,
  type ListPill,
  type ListRow,
} from "./intakeListView";

/**
 * AN INTAKE'S PEOPLE LIST, worked out on the server from the list of everybody
 * on the course (`loadEverybodyOnIntake`), for the reader that list was given
 * to (an admin or the intake's leads). Pure: the loader reads
 * (`./hubLoad.ts`), this decides.
 *
 * ONE ROW A PERSON, as the list of everybody orders them (who runs the course
 * first, then the people taking it by where their place stands), then each
 * site admin who holds no role on it, by name. A row's filters are the list's
 * own (`filtersOf`), so each filter's count is the number of rows it shows.
 * Somebody whose only tie to the course is a role they no longer meet the bar
 * for is under no filter, so no filter draws them.
 *
 * WHAT A ROW SAYS: the pills of the roles they HOLD (a lapsed role is no
 * pill), the Admin pill for a site admin, where their place stands (Offered or
 * Invited with the day to reply by, Left or Taken off with the day), and the
 * marks "Added by hand" and "Second course". Nothing of an application, no
 * reason and no address: every field is copied from the list by name.
 */

const HELD_PILL: Partial<Record<HeldRole["kind"], ListPill>> = {
  lead: { label: PILL_WORDS.lead, tone: "accent" },
  reviewer: { label: PILL_WORDS.reviewer, tone: "neutral" },
  facilitator: { label: PILL_WORDS.facilitator, tone: "live" },
  cover: { label: PILL_WORDS.cover, tone: "live" },
};

function placeIn(person: Pick<PersonOnCourse, "roles">): Place | null {
  const role = person.roles.find((each) => each.kind === "participant");
  return role && role.kind === "participant" ? role.place : null;
}

/** The pills a place adds, and the line under them. */
function placePills(place: Place): { pills: ListPill[]; under: string | null } {
  switch (place.status) {
    case "coming":
    case "placed":
    case "finished":
      return { pills: [{ label: PILL_WORDS.participant, tone: "neutral" }], under: null };
    case "offered":
      return { pills: [{ label: PILL_WORDS.offered, tone: "warning" }], under: place.replyBy ? replyByWords(place.replyBy.words) : null };
    case "invited":
      return { pills: [{ label: PILL_WORDS.invited, tone: "warning" }], under: place.replyBy ? replyByWords(place.replyBy.words) : null };
    case "left":
    case "taken-off":
      return {
        pills: [{ label: place.status === "left" ? PILL_WORDS.left : PILL_WORDS.takenOff, tone: "neutral" }],
        under: place.endedOn?.words ?? null,
      };
    case "gave-back":
      // No pill: the list's own words for it, as today's tab says it, and the day.
      return { pills: [], under: [statusWords({ kind: "gave-back", reason: null, on: null }), place.endedOn?.words].filter(Boolean).join(", ") };
    case "declined":
    case "withdrawn":
      // Nobody gave a place back: an invitation or an offer answered no, or an offer withdrawn, in the words the
      // intake's Applications tab gives a place that ended so, and the day.
      return { pills: [], under: [PLACE_PILL[place.status], place.endedOn?.words].filter(Boolean).join(", ") };
  }
}

/**
 * The day to answer by about their group while they were asked to accept it and have not (the list of everybody's
 * `answerBy`, from the seat's own `groupAnswerAsked`): until they accept, they are in no group, and nothing here says
 * they are.
 */
const answerByOf = (place: Place | null) => place?.group?.answerBy ?? null;

/**
 * The group column: the group a place sits in, "Not placed" while it holds none, "Was in" one for somebody who left it.
 * Somebody asked to accept their group who has not: the Applications tab's words for it ("Emailed, no answer"), with the
 * day to answer by under it, and "None" once they have left without accepting it.
 */
function groupOf(place: Place | null): string {
  if (!place) return LIST_WORDS.none;
  const asked = answerByOf(place) !== null;
  if (place.status === "left" || place.status === "taken-off") return place.group && !asked ? wasInWords(place.group.name) : LIST_WORDS.none;
  if (place.status === "gave-back" || place.status === "declined" || place.status === "withdrawn") return LIST_WORDS.none;
  if (asked) return GROUP_PILL.emailed;
  return place.group ? place.group.name : LIST_WORDS.notPlaced;
}

/**
 * THE ROW'S SECOND LINE ON A PHONE: the group in the phone's words, with what the laptop draws under the pills folded
 * in. Where a place ended, the day it ended (the list of everybody reads no weeks, and the day is true); somebody who
 * gave a place back, what the laptop says under their row.
 */
function phoneGroupOf(place: Place | null, group: string, groupUnder: string | null, under: string | null): string {
  if (!place) return PHONE_WORDS.noGroup;
  const asked = answerByOf(place);
  switch (place.status) {
    case "left":
    case "taken-off": {
      const ended = [place.status === "left" ? PILL_WORDS.left : PILL_WORDS.takenOff, place.endedOn?.words].filter(Boolean).join(" ");
      return PHONE_WORDS.line(ended, place.group && !asked ? PHONE_WORDS.wasIn(place.group.name) : null);
    }
    case "gave-back":
    case "declined":
    case "withdrawn":
      return under ?? PHONE_WORDS.noGroup;
    default: {
      const where = group === LIST_WORDS.none ? PHONE_WORDS.noGroup : group;
      if (asked) return PHONE_WORDS.line(where, groupUnder ? PHONE_WORDS.replyBy(asked.words) : null);
      const waiting = (place.status === "offered" || place.status === "invited") && place.replyBy ? PHONE_WORDS.replyBy(place.replyBy.words) : null;
      return PHONE_WORDS.line(where, waiting);
    }
  }
}

/** The line under the group column: the day to answer by about a group asked and not accepted, or null. */
function groupUnderOf(place: Place | null): string | null {
  const answerBy = answerByOf(place);
  if (!place || !answerBy || place.status === "left" || place.status === "taken-off" || place.status === "gave-back" || place.status === "declined" || place.status === "withdrawn") return null;
  return replyByWords(answerBy.words);
}

function rowOf(person: PersonOnCourse): ListRow {
  const place = placeIn(person);
  const pills: ListPill[] = [];
  for (const role of person.roles) {
    const pill = HELD_PILL[role.kind];
    if (pill && role.kind !== "participant" && role.standing === "holds") pills.push(pill);
  }
  // The Admin pill sits after a lead's, before the rest.
  if (person.isAdmin) pills.splice(pills[0]?.label === PILL_WORDS.lead ? 1 : 0, 0, { label: PILL_WORDS.admin, tone: "accent" });
  const shown = place ? placePills(place) : { pills: [], under: null };
  const group = groupOf(place);
  const groupUnder = groupUnderOf(place);
  pills.push(...shown.pills);
  if (place && place.placeWithoutOffer && place.noApplication) pills.push({ label: PILL_WORDS.addedByHand, tone: "outline" });
  if (place && place.marks.secondPlace) pills.push({ label: PILL_WORDS.secondCourse, tone: "outline" });
  return {
    uid: person.uid,
    name: person.name,
    firstName: firstWord(person.name) || person.name,
    pills,
    under: shown.under || null,
    group,
    groupUnder,
    phoneGroup: phoneGroupOf(place, group, groupUnder, shown.under || null),
    filters: [...person.filters] as ListFilter[],
    place: place !== null && place.status !== "withdrawn",
    named: {
      lead: person.roles.some((role) => role.kind === "lead"),
      reviewer: person.roles.some((role) => role.kind === "reviewer"),
    },
  };
}

/** THE LIST, for the reader the list of everybody was given to. */
export function intakeListView(view: EverybodyView): IntakeListView {
  const rows = view.people.filter((person) => person.filters.length > 0).map(rowOf);
  const onCourse = new Set(view.people.map((person) => person.uid));
  // A site admin with no role on the course comes after the leads, by name.
  let at = rows.findIndex((row) => !row.named.lead);
  if (at < 0) at = rows.length;
  for (const admin of view.admins) {
    if (onCourse.has(admin.uid)) continue;
    rows.splice(at++, 0, {
      uid: admin.uid,
      name: admin.name,
      firstName: firstWord(admin.name) || admin.name,
      pills: [{ label: PILL_WORDS.admin, tone: "accent" }],
      under: null,
      group: LIST_WORDS.none,
      groupUnder: null,
      phoneGroup: PHONE_WORDS.noGroup,
      filters: ["everybody", "admins"],
      place: false,
      named: { lead: false, reviewer: false },
    });
  }
  const counts = Object.fromEntries(Object.keys(FILTER_WORDS).map((key) => [key, view.counts[key as ListFilter] ?? 0])) as Record<ListFilter, number>;
  return { counts, rows };
}
