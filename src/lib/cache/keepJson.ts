/**
 * JSON THAT KEEPS A DATE, A MAP AND A SET.
 *
 * Next's data cache stores what a cached function returns as JSON, so a
 * `Date` comes back as a string and a `Map` as `{}`. A read that is cached
 * (`./askedForAMinute.ts`) hands the cache a string made here, and rebuilds
 * the value from it outside. Instants are kept as ISO strings.
 *
 * What it does not keep: a key whose value is `undefined` is dropped (as in
 * any JSON), `NaN` and an infinite number become `null`, and a class instance
 * becomes a plain object. The documents these reads return are plain data
 * the normalisers made, with none of those.
 */

const TAG = "$keep";

export function encode(value: unknown): string {
  return JSON.stringify(value, function (this: Record<string, unknown>, key: string, converted: unknown) {
    // JSON has already turned a Date into a string by the time a replacer
    // sees it, so the original is read off its holder.
    const original = this[key];
    if (original instanceof Date) {
      return { [TAG]: "Date", v: Number.isNaN(original.getTime()) ? null : original.toISOString() };
    }
    if (original instanceof Map) return { [TAG]: "Map", v: [...original.entries()] };
    if (original instanceof Set) return { [TAG]: "Set", v: [...original.values()] };
    return converted;
  });
}

export function decode<T>(text: string): T {
  return JSON.parse(text, (_key, v: unknown) => {
    if (v && typeof v === "object" && !Array.isArray(v) && TAG in v) {
      const tagged = v as { [TAG]: string; v: unknown };
      if (tagged[TAG] === "Date") return tagged.v === null ? new Date(Number.NaN) : new Date(tagged.v as string);
      if (tagged[TAG] === "Map") return new Map(tagged.v as [unknown, unknown][]);
      if (tagged[TAG] === "Set") return new Set(tagged.v as unknown[]);
    }
    return v;
  }) as T;
}
