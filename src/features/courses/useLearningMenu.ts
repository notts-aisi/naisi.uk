"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/auth/AuthProvider";
import { askLearningMenu, type LearningCourse } from "@/lib/courses/learningMenu";
import { askMyRuns } from "./askMyRuns";

const NONE: LearningCourse[] = [];

/**
 * The courses the menu draws a section for, one for each course the person
 * signed in is on now as a participant (`learningCoursesOf`).
 *
 * Asked once when the shell mounts (and again if the account signed in, or
 * its role, changes without a reload), for every approved account, as the
 * shell asks for its Messages answer, through the one request it shares with
 * Home and `/learn` (`askMyRuns`). Until the answer comes, and if it never
 * does, none: the menu is the one it would be without them, with nothing held
 * open for them and nothing said about it.
 *
 * Nothing of the answer is kept in the browser. It decides which links are
 * drawn, never what may be opened: each course's pages ask again.
 */
export function useLearningMenu(): LearningCourse[] {
  const { user, role } = useAuth();
  const uid = user?.uid ?? null;
  const asks = uid !== null && (role === "member" || role === "committee" || role === "admin");
  const [answer, setAnswer] = useState<{ uid: string; role: string | null; courses: LearningCourse[] } | null>(null);

  useEffect(() => {
    if (!asks || uid === null) return;
    let cancelled = false;
    const controller = new AbortController();
    void askLearningMenu(askMyRuns, undefined, controller.signal).then((courses) => {
      if (!cancelled) setAnswer({ uid, role, courses: courses.length > 0 ? courses : NONE });
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [asks, uid, role]);

  // An answer given for another account, or for this one before its role
  // changed, is no answer: it is dropped, and the shell asks again.
  return asks && answer?.uid === uid && answer.role === role ? answer.courses : NONE;
}
