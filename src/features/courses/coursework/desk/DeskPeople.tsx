"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Drawer from "@/components/ui/Drawer";
import Select from "@/components/ui/Select";
import { useHydrated } from "@/hooks/useHydrated";
import { DESK_WORDS, leftToReadWords } from "@/lib/courses/coursework/deskWords";
import type { DeskListSection } from "@/lib/courses/coursework/deskLoad";
import { GROUP } from "@/lib/courses/coursework/words";
import styles from "./desk.module.css";

/**
 * WHO IS LEFT, on the left of the reading view of a person's week (To read,
 * Asked again, Read, as the loader ordered them), and on a phone the head
 * that stands in for it: the arrows to the person before and after, and the
 * name, which opens the same list as a sheet. Every name is a link the
 * server wrote from ids; nothing here decides who is listed.
 */

type Props = {
  sections: DeskListSection[];
  order: string;
  notAnsweredYet: string;
  groupLabel: string;
  left: number;
  person: { name: string; href: string };
  previous: string | null;
  next: string | null;
};

function List({ sections, order, notAnsweredYet }: Pick<Props, "sections" | "order" | "notAnsweredYet">) {
  return (
    <>
      {sections.map((section) => (
        <div key={section.key}>
          <p className={styles.sectionTitle}>
            <span>{section.title}</span>
            <span>{section.people.length}</span>
          </p>
          <ul className={styles.people}>
            {section.people.map((person) => (
              <li key={person.uid}>
                <Link href={person.href} className={styles.person} aria-current={person.current ? "page" : undefined}>
                  <span className={styles.personName}>{person.name}</span>
                  <span className={styles.personMeta}>
                    <span>{person.group ?? ""}</span>
                    {person.word && <span>{person.word}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {sections.some((section) => section.key === "to-read") && <p className={styles.listNote}>{order}</p>}
      {notAnsweredYet && <p className={styles.listNote}>{notAnsweredYet}</p>}
    </>
  );
}

export default function DeskPeople({ sections, order, notAnsweredYet, groupLabel, left, person, previous, next }: Props) {
  const [open, setOpen] = useState(false);
  const hydrated = useHydrated();
  return (
    <>
      <nav className={`${styles.card} ${styles.list}`} aria-label={DESK_WORDS.people}>
        <List sections={sections} order={order} notAnsweredYet={notAnsweredYet} />
      </nav>
      <div className={styles.phoneHead}>
        {previous ? (
          <Link href={previous} className={styles.arrow} aria-label={DESK_WORDS.previousPerson}>
            ‹
          </Link>
        ) : (
          <span className={styles.arrow} aria-hidden="true" />
        )}
        <button type="button" className={styles.quiet} disabled={!hydrated} aria-expanded={open} aria-controls="desk-people" onClick={() => setOpen(true)}>
          <span className={styles.linkText}>
            <span className={styles.personName}>{person.name}</span>
            <span className={styles.meta}>{leftToReadWords(groupLabel, left)}</span>
          </span>
        </button>
        {next ? (
          <Link href={next} className={styles.arrow} aria-label={DESK_WORDS.nextPerson}>
            ›
          </Link>
        ) : (
          <span className={styles.arrow} aria-hidden="true" />
        )}
      </div>
      <Drawer open={open} onClose={() => setOpen(false)} id="desk-people" ariaLabel={DESK_WORDS.people} closeAboveRem={60}>
        <List sections={sections} order={order} notAnsweredYet={notAnsweredYet} />
      </Drawer>
    </>
  );
}

/**
 * The group the list is of, on the programme's side: "All groups" or one group; choosing one opens the same person and
 * week with it. Named for what it chooses, as the grid names the same choice.
 */
export function DeskGroupMenu({ chosen, options }: { chosen: string; options: Array<{ value: string; label: string; href: string }> }) {
  const router = useRouter();
  const hydrated = useHydrated();
  return (
    <Select
      className={styles.menu}
      aria-label={GROUP}
      value={chosen}
      disabled={!hydrated}
      onChange={(event) => {
        const option = options.find((each) => each.value === event.target.value);
        if (option) router.push(option.href);
      }}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </Select>
  );
}
