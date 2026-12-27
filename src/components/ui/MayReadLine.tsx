import styles from "./MayReadLine.module.css";

/** The words, exactly, for wherever staff write a note about a person. */
export const WRITE_AS_IF_READ = "Write this as if the person may read it.";

/**
 * ONE QUIET LINE BY A FIELD WHERE STAFF WRITE ABOUT A PERSON: a flag's
 * reason, a note on a register line, the reason somebody was taken off, a
 * point made about written work, the reason a certificate is given anyway.
 * It changes nothing about who reads the note; it asks for words fit to be
 * read by the person they describe, who can ask for them.
 *
 * Give it the id the field's `aria-describedby` names, so a screen reader
 * hears it with the field.
 */
export default function MayReadLine({ id }: { id?: string }) {
  return (
    <p id={id} className={styles.line}>
      {WRITE_AS_IF_READ}
    </p>
  );
}
