import Link from "next/link";
import type { RowMenuItem } from "@/lib/applications/people/rowMenu";
import styles from "./ProgrammePeople.module.css";

/**
 * ONE ROW'S MORE MENU on a programme's People tab, as it opens under the
 * row: each line the menu's own list hands it (`rowMenuOf`), a link, or the
 * words drawn where a link would be, which are no control: nothing to open,
 * so nothing to press (`aria-disabled`, no address).
 */
export default function RowMenu({ id, label, items }: { id: string; label: string; items: readonly RowMenuItem[] }) {
  return (
    <ul id={id} role="menu" aria-label={label} className={styles.menu}>
      {items.map((item) => (
        <li key={item.label} role="none">
          {item.kind === "link" ? (
            <Link href={item.href} role="menuitem" className={styles.menuItem}>
              {item.label}
            </Link>
          ) : (
            <span role="menuitem" aria-disabled="true" className={`${styles.menuItem} ${styles.menuNote}`}>
              {item.label}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
