import { NextResponse } from "next/server";
import { loadIntakesMenu } from "@/lib/applications/intakes/menu";
import { loadProgrammesMenu, readsProgrammesFor } from "@/lib/applications/programmes/list";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * GET: the courses the menu lists under Courses for the caller.
 *
 *   { terms: [{ heading, programmes: [{ name, href, review }] }] }
 *
 * First each combined form's term that is not over, by its heading ("Autumn
 * 2026", "Spring 2027 · applying"), with the programmes on it whose groups
 * the caller opens: an admin every one, a lead the ones they lead, each
 * opening its Overview (`loadProgrammesMenu`). Then each per-course term that
 * is not archived, by its name, with the intakes on it the caller has a role
 * on: an admin every one, a lead the ones they lead, a reviewer the ones they
 * review, each opening the intake's own address, or its Review tab for a
 * reviewer (`loadIntakesMenu`). Each by its short name, with how many
 * applications wait for the caller's reading there (0 with none). Nothing
 * else: no lead's name, no count of people, no needs-you line. Each loader
 * says what it reads. A failed read of the intakes leaves the combined
 * form's programmes standing.
 *
 * WHO IS ANSWERED. An admin, and an account named on a form as a lead or a
 * reviewer that still stands (`readsProgrammesFor`, the flag the admissions
 * tree reads). A reviewer who leads nothing on a combined form is answered
 * none of its programmes. Anybody else is refused before anything is read:
 * 401 signed out, 403 otherwise.
 *
 * The shell asks it once when it mounts, for a reader who could have
 * entries, and draws today's menu until it answers, and if it never does.
 * It reads, and writes nothing.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return answer({ error: "Not signed in" }, 401);
  if (!readsProgrammesFor(user)) {
    return answer({ error: "Only an admin or somebody named on an application form has programmes in the menu." }, 403);
  }
  const db = getAdminDb();
  if (!db) return answer({ error: "Server not configured" }, 500);
  try {
    const now = new Date();
    const [programmes, intakes] = await Promise.all([
      loadProgrammesMenu(db, user, now),
      loadIntakesMenu(db, user, now).catch((err) => {
        console.error("[programmes menu] could not read the intakes", user.uid, err);
        return [];
      }),
    ]);
    return answer({ terms: [...programmes, ...intakes] }, 200);
  } catch (err) {
    console.error("[programmes menu] could not read the programmes", user.uid, err);
    return answer({ error: "The programmes could not be read." }, 500);
  }
}

/**
 * Every answer is one person's, refusals included: no cache, shared or the
 * browser's, may keep it, as the calendar feed and the printables say.
 */
const PERSONAL = { "Cache-Control": "private, no-store" };

function answer(body: object, status: number) {
  return NextResponse.json(body, { status, headers: PERSONAL });
}
