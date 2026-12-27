import type { OfferRow } from "@/lib/applications/intakes/decide/offers";
import { OFFER_COLUMNS, type OfferColumn } from "@/lib/applications/intakes/decide/offersWords";

/**
 * WHICH OF THE OFFERS VIEW'S ROWS ARE DRAWN: the four filters (one state of
 * each pill, or any) and "Find a person", which looks at names alone. Pure,
 * so the screen and a test ask the same question.
 */

/** The state chosen for each pill, "" for any. */
export type OffersChosen = Record<OfferColumn, string>;

export const NOTHING_CHOSEN: OffersChosen = { review: "", decision: "", place: "", group: "" };

/** Whether a row is one the filters and the search let through. */
export function offerRowShows(row: Pick<OfferRow, "name" | "pills">, chosen: OffersChosen, search: string): boolean {
  for (const { key } of OFFER_COLUMNS) {
    if (chosen[key] && row.pills[key].state !== chosen[key]) return false;
  }
  const words = search.trim().toLocaleLowerCase("en-GB");
  return words === "" || row.name.toLocaleLowerCase("en-GB").includes(words);
}
