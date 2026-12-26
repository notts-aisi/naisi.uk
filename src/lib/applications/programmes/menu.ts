import type { TermStage } from "../lifecycle/status";

/**
 * The menu's courses, as they travel from `GET
 * /api/admissions/programmes/menu` to the shell. Made on the server by
 * `loadProgrammesMenu` (`./list.ts`, a combined form's programmes) and
 * `loadIntakesMenu` (`../intakes/menu.ts`, a per-course term's intakes);
 * read in the browser by `askProgrammesMenu` and `parseProgrammesMenu`
 * below. No server import, so the shell can name it.
 */

/** One course in the menu: its name, the address it opens, and how many applications wait for this reader there. */
export type MenuProgramme = { name: string; href: string; review: number };

/** One term in the menu: its heading ("Autumn 2026", "Spring 2027 · applying") and its programmes. */
export type MenuTerm = { heading: string; programmes: MenuProgramme[] };

/** What the menu says after a term's name: while its form takes applications, and while it is deciding. Nothing otherwise. */
const MENU_SUFFIX: Partial<Record<TermStage, string>> = { open: "applying", deciding: "deciding" };

/** "Autumn 2026", "Spring 2027 · applying", "Spring 2027 · deciding". */
export function menuHeadingFor(label: string, stage: TermStage): string {
  const suffix = MENU_SUFFIX[stage];
  return suffix ? `${label} · ${suffix}` : label;
}

/**
 * The three addresses a menu entry may open, all a programme's own: a
 * combined form's programme by its Overview; an intake of a per-course term
 * by its own address (for an admin and its lead) or by its Review tab (for a
 * reviewer).
 */
const OVERVIEW = /^(\/admin\/admissions\/forms\/[^/?#]+\/programmes\/[^/?#]+)\/overview$/;
const PROGRAMME = /^(\/admin\/admissions\/forms\/[^/?#]+\/programmes\/[^/?#]+)$/;
const REVIEW = /^(\/admin\/admissions\/forms\/[^/?#]+\/programmes\/[^/?#]+)\/review$/;

/** The programme's own address an entry's address is beneath, or null for one the menu may not open. */
export function programmeAddressOf(href: string): string | null {
  for (const shape of [OVERVIEW, PROGRAMME, REVIEW]) {
    const found = shape.exec(href);
    if (found) return found[1];
  }
  return null;
}

const NO_TERMS: MenuTerm[] = [];

/**
 * The route's answer, as the shell may draw it: every term with a heading
 * and at least one programme, every programme with a name, one of the three
 * addresses above and a whole Review count. Anything else in the answer is
 * dropped, and an answer that is not one is no terms, so the menu is the one
 * it would be without them.
 */
export function parseProgrammesMenu(raw: unknown): MenuTerm[] {
  const terms = (raw as { terms?: unknown } | null)?.terms;
  if (!Array.isArray(terms)) return NO_TERMS;
  const out: MenuTerm[] = [];
  for (const term of terms) {
    const heading = (term as { heading?: unknown } | null)?.heading;
    const programmes = (term as { programmes?: unknown } | null)?.programmes;
    if (typeof heading !== "string" || !heading.trim() || !Array.isArray(programmes)) continue;
    const kept: MenuProgramme[] = [];
    for (const each of programmes) {
      const { name, href, review } = (each ?? {}) as { name?: unknown; href?: unknown; review?: unknown };
      if (typeof name !== "string" || !name.trim() || typeof href !== "string" || programmeAddressOf(href) === null) continue;
      kept.push({ name, href, review: typeof review === "number" && Number.isInteger(review) && review > 0 ? review : 0 });
    }
    if (kept.length > 0) out.push({ heading, programmes: kept });
  }
  return out.length > 0 ? out : NO_TERMS;
}

/**
 * How long the shell waits for the answer. Past it the request is let go and
 * the menu stays the one it was drawn with for the rest of this page load,
 * so entries do not arrive and push the menu down once somebody may have
 * started using it.
 */
export const PROGRAMMES_MENU_WAIT_MS = 3_000;

/**
 * Ask `GET /api/admissions/programmes/menu` once. Never throws: a refusal, a
 * failed request, an answer that is not one, an answer slower than `waitMs`
 * and one asked for by a shell that has since let it go (`signal`) are all
 * no terms.
 */
export async function askProgrammesMenu(
  waitMs: number = PROGRAMMES_MENU_WAIT_MS,
  signal?: AbortSignal,
): Promise<MenuTerm[]> {
  const controller = new AbortController();
  const letGo = () => controller.abort();
  signal?.addEventListener("abort", letGo);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<MenuTerm[]>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(NO_TERMS);
    }, waitMs);
  });
  const asked = fetch("/api/admissions/programmes/menu", { cache: "no-store", signal: controller.signal })
    .then(async (res) => (res.ok ? parseProgrammesMenu(await res.json().catch(() => null)) : NO_TERMS))
    .catch(() => NO_TERMS);
  try {
    return await Promise.race([asked, late]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", letGo);
  }
}
