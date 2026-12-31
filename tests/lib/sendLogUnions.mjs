/**
 * What the email log can hold, read from where it is declared: the kinds
 * (`EmailSendKind`) and the notice surfaces (`EmailSendSurface`) of
 * `src/lib/firestore/emailSends.ts`. Every row of the log is written by that
 * file's writers, which take a kind of the one union and a surface of the
 * other, so the typecheck holds every kind and surface the code writes to one
 * of these names.
 *
 * The unions as written, their comments taken out first (a comment may hold a
 * semicolon), and each member a quoted name. A member that is anything else
 * (another type's name, a template type) is RETURNED in `unreadable`, never
 * skipped.
 */

/** The members of one exported union type of `source`, and what of it is not a quoted name. */
export function unionOf(source, name) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  const body = new RegExp(`export type ${name} =([\\s\\S]*?);`).exec(code)?.[1] ?? null;
  if (body === null) return { names: [], unreadable: [`${name} is not declared as this reader reads it`] };
  const parts = body.split("|").map((part) => part.trim()).filter((part) => part !== "");
  return {
    names: parts.filter((part) => /^"[^"]+"$/.test(part)).map((part) => part.slice(1, -1)).sort(),
    unreadable: parts.filter((part) => !/^"[^"]+"$/.test(part)),
  };
}

/** The email log's kinds and surfaces, from the source of `src/lib/firestore/emailSends.ts`. */
export function sendLogUnions(source) {
  const kinds = unionOf(source, "EmailSendKind");
  const surfaces = unionOf(source, "EmailSendSurface");
  return { kinds: kinds.names, surfaces: surfaces.names, unreadable: [...kinds.unreadable, ...surfaces.unreadable] };
}
