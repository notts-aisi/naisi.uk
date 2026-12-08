import { answerLinkTarget } from "@/lib/answers/answerLink";

/** Control and invisible formatting characters, except the line break a quote may hold. */
const HIDDEN = /[\u0000-\u0009\u000b-\u001f\u007f\p{Cf}]/gu;
const HIDDEN_ONE_LINE = /[\u0000-\u001f\u007f\p{Cf}]/gu;

/** One line of text: trimmed, hidden characters gone, runs of white space made one space. */
export function oneLine(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(HIDDEN_ONE_LINE, " ").replace(/\s+/g, " ").trim();
}

/** A passage: trimmed, hidden characters gone, line breaks kept (at most two in a row). */
export function passage(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n?/g, "\n").replace(HIDDEN, "").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * An address that may be kept and opened: a plain `https:` address that
 * `answerLinkTarget` allows. Returns the address the platform's parser wrote
 * out, or null.
 */
export function keptLink(value: string): { href: string; host: string } | null {
  const target = answerLinkTarget(value);
  if (!target || !target.href.startsWith("https://")) return null;
  return target;
}

/** LinkedIn's own addresses: `linkedin.com` and anything under it. */
export function isLinkedInHost(host: string): boolean {
  // `host` is the parsed hostname: its last two labels must be LinkedIn's.
  return host.split(".").slice(-2).join(".") === "linkedin.com";
}

/**
 * An address that may be kept for one of the two link lines: `keptLink`'s
 * rule, and for LinkedIn the host must be LinkedIn's own, so a look-alike is
 * never kept (or shown) under that word.
 */
export function keptLinkFor(key: "linkedin" | "website", value: string): { href: string; host: string } | null {
  const kept = keptLink(value);
  if (!kept) return null;
  if (key === "linkedin" && !isLinkedInHost(kept.host)) return null;
  return kept;
}

/** A real civil date (YYYY-MM-DD). */
export function isCivilDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
