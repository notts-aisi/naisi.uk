"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import ProgrammeMark from "@/components/ProgrammeMark";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { EditorMenuButton, EditorMenuItem, EditorMenuPanel, useMenuDismiss } from "@/components/ui/EditorMenu";
import { EditorBack, EditorTopBar, useTopBarHeight } from "@/components/ui/EditorParts";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { SEE_IT_AS } from "@/lib/courses/seeItAs/words";
import { PANEL_WORDS } from "@/lib/courses/weekEdit/pageWords";
import type { CoursePageFrameData } from "@/lib/courses/weekEditor/coursePageData";
import { COURSE_PAGES_WORDS, COURSE_PAGE_WORDS } from "@/lib/courses/weekEditor/words/coursePages";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import { useBackGuard } from "../backGuard";
import styles from "./pageFrame.module.css";

/**
 * THE FRAME OF EVERY EDITOR PAGE THAT IS NOT A WEEK (a course's Start here and
 * Glossary, its details, its public page), built once and used unchanged:
 *
 *  - the top bar: the way back ("Weeks", to the intake's Weeks tab), the
 *    course and term over the crumb ("Course pages" unless the page names
 *    its own, `crumb`) and the page's name, the saved line, "See it as", the
 *    page's menu ("…"), and the main button (Save);
 *  - under the main button, one quiet line saying what a Save does ("Saved
 *    changes are live at once for everybody with a place." unless the page
 *    says its own, `saveNote`: a page whose readers are not the people with a
 *    place says who they are);
 *  - the page itself, the page's own children, in a column. What sticks on
 *    the page (Start here's text toolbar) sticks just under the top bar at
 *    its height as drawn, which the frame keeps as `--editor-top`
 *    (`useTopBarHeight`, the week editor's own measure), never at a typed
 *    offset: the bar grows to two and three rows on a narrow window.
 *
 * WHAT IS TYPED STAYS ON THE PAGE until Save (the owner's rule): the page
 * says whether anything is unsaved (`unsaved`) and the frame holds the way
 * out exactly as the week editor holds it, with the week editor's own parts:
 * the browser's own warning before the tab is closed or reloaded, and
 * "Leave without saving?" (the week editor's words and dialog) before the
 * page is left by "Weeks" or by the browser's Back (`useBackGuard`, which
 * keeps one entry of the page's own on the history while anything is
 * unsaved). The question is the kit's modal dialog, so nothing under it can
 * be reached, and Back closes it first.
 *
 * "SEE IT AS" opens the SAVED page as a participant reads it, on a page of
 * its own (`seeItAsHref`); with anything unsaved it opens nothing and says
 * so, beside the press, since it would show what is saved and not what is
 * typed. None: no See it as.
 *
 * THE MENU's items are the page's own, in the kit's editor menu (three dots;
 * the arrow keys, Home and End move along it; Escape and a press outside close
 * it); each says what came of it in a line beside the press (`onPress` hands
 * the line back, or null).
 *
 * Props: `data` (the course, the term, the crest, the way back), `pageName`,
 * `crumb` (the words before the page's name; "Course pages" when none),
 * `unsaved`, `saving`, `savedAt` (the time of this sitting's last Save, or
 * none), `onSave`, `canSave` (Save is off when false, and always while
 * nothing is unsaved or a Save is on its way), `saveNote` (the line under
 * Save; "Saved changes are live at once for everybody with a place." when
 * none), `seeItAsHref`, `menu`, `notices` (drawn over the page), `children`.
 */

export type PageMenuItem = { key: string; label: string; onPress: () => Promise<string | null> | string | null };

type Props = {
  data: CoursePageFrameData;
  pageName: string;
  /** The words before the page's name in the top bar. Default: "Course pages", for the pages the term's people read. */
  crumb?: string;
  unsaved: boolean;
  saving: boolean;
  savedAt: string | null;
  onSave: () => void;
  canSave?: boolean;
  /** The one line under Save, saying what a Save does. Default: live at once for everybody with a place. */
  saveNote?: string;
  seeItAsHref: string | null;
  menu: readonly PageMenuItem[];
  notices?: ReactNode;
  children: ReactNode;
};

export default function PageFrame({
  data,
  pageName,
  crumb = COURSE_PAGES_WORDS.title,
  unsaved,
  saving,
  savedAt,
  onSave,
  canSave = true,
  saveNote = COURSE_PAGE_WORDS.liveAtOnce,
  seeItAsHref,
  menu,
  notices = null,
  children,
}: Props) {
  const router = useRouter();
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const [seeFirst, setSeeFirst] = useState(false);
  // Once nothing is unsaved (a Save), "Save first" has done its work: typing after it does not bring it back.
  const [wasUnsaved, setWasUnsaved] = useState(unsaved);
  if (wasUnsaved !== unsaved) {
    setWasUnsaved(unsaved);
    if (!unsaved) setSeeFirst(false);
  }
  // Leaving on purpose, after the page asked: the browser's own warning has nothing left to say.
  const onPurpose = useRef(false);
  // The top bar's height as drawn, for what sticks under it.
  const frame = useRef<HTMLDivElement>(null);
  useTopBarHeight(frame);

  // The browser's own warning before the tab is closed or reloaded with something not saved.
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (onPurpose.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  // The browser's Back while something is typed asks the same question first. On a tab opened on the page, where
  // Back has nowhere to go, leaving goes to the Weeks tab instead.
  useBackGuard(
    unsaved,
    onPurpose,
    (go) => setLeaving({ go }),
    () => router.replace(data.weeksHref),
  );

  const backToWeeks = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!unsaved) return;
    event.preventDefault();
    // Replacing the page's own entry on the history (put on while anything is unsaved), so Back from Weeks comes
    // straight back here.
    setLeaving({ go: () => router.replace(data.weeksHref) });
  };

  const seeItAs = () => {
    if (!seeItAsHref) return;
    if (unsaved) {
      setSeeFirst(true);
      return;
    }
    router.push(seeItAsHref);
  };

  const savedLine = saving ? PANEL_WORDS.saving : unsaved ? EDITOR_WORDS.notSavedYet : savedAt ? EDITOR_WORDS.savedAt(savedAt) : "";

  return (
    <div ref={frame} className={styles.frame}>
      <EditorTopBar
        back={<EditorBack href={data.weeksHref} label={COURSE_PAGE_WORDS.back} onClick={backToWeeks} />}
        where={
          <>
            <ProgrammeMark shown={data.shownCrest} size={28} />
            <div className={styles.whereWords}>
              <span className={styles.whereCourse}>{`${data.courseName} · ${data.termLabel}`}</span>
              <span className={styles.wherePage}>
                <span className={styles.crumb}>{crumb}</span>
                <span aria-hidden="true">·</span>
                <span className={styles.pageName}>{pageName}</span>
              </span>
            </div>
          </>
        }
        tools={
          <>
            <span className={styles.savedLine} role="status" aria-live="polite">
              {savedLine}
            </span>
            {seeItAsHref && (
              <span className={styles.tool}>
                <HydratedUiButton size="md" variant="secondary" onClick={seeItAs}>
                  {SEE_IT_AS}
                </HydratedUiButton>
                {seeFirst && unsaved && (
                  <span className={styles.toolLine} role="status">
                    {COURSE_PAGE_WORDS.saveFirst}
                  </span>
                )}
              </span>
            )}
            {menu.length > 0 && <FrameMenu label={COURSE_PAGE_WORDS.menuLabel(pageName)} items={menu} />}
            <HydratedUiButton size="md" onClick={onSave} disabled={!unsaved || saving || !canSave}>
              {COURSE_PAGE_WORDS.save}
            </HydratedUiButton>
          </>
        }
      />
      <p className={styles.saveNote}>{saveNote}</p>

      <main className={styles.page}>
        <div className={styles.sheet}>
          {notices && <div className={styles.notices}>{notices}</div>}
          {children}
        </div>
      </main>

      <ConfirmDialog
        open={leaving !== null}
        onClose={() => setLeaving(null)}
        title={EDITOR_WORDS.leaveTitle}
        body={<p>{EDITOR_WORDS.leaveLine}</p>}
        confirmLabel={EDITOR_WORDS.leaveWithout}
        cancelLabel={EDITOR_WORDS.keepEditing}
        danger
        onConfirm={() => {
          const go = leaving?.go;
          setLeaving(null);
          onPurpose.current = true;
          go?.();
        }}
      />
    </div>
  );
}

/** The page's menu, the kit's editor menu: its items, and a line beside it saying what came of the last one pressed. */
function FrameMenu({ label, items }: { label: string; items: readonly PageMenuItem[] }) {
  const id = useId();
  const buttonId = `${id}-more`;
  const menuId = `${id}-menu`;
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const root = useRef<HTMLSpanElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useMenuDismiss(root, open, close);

  const backToButton = () => document.getElementById(buttonId)?.focus();
  const press = async (item: PageMenuItem) => {
    setOpen(false);
    backToButton();
    setSaid(await item.onPress());
  };
  const closeOnEscape = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape" || !open) return;
    event.stopPropagation();
    setOpen(false);
    backToButton();
  };

  return (
    <span ref={root} className={styles.menu} onKeyDown={closeOnEscape}>
      <EditorMenuButton
        id={buttonId}
        label={label}
        open={open}
        controls={menuId}
        onPress={() => {
          setSaid(null);
          setOpen((now) => !now);
        }}
      />
      {open && (
        <EditorMenuPanel id={menuId} label={label} align="right">
          {items.map((item) => (
            <EditorMenuItem key={item.key} name={item.label} onPress={() => void press(item)} />
          ))}
        </EditorMenuPanel>
      )}
      {said && (
        <span className={styles.toolLine} role="status">
          {said}
        </span>
      )}
    </span>
  );
}
