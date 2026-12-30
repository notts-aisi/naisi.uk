import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import Badge from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import { bypass } from "@/lib/devBypass";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentCollaborator, getCurrentUser } from "@/lib/firebase/session";
import { needsPolicyAcceptance } from "@/lib/legal/acceptance";
import { currentPolicy } from "@/lib/legal/policies";
import ReConsentActions from "./ReConsentActions";

export const metadata: Metadata = {
  title: "Review our updated policies",
  robots: { index: false, follow: false },
};

const SUPPORT_EMAIL = "ai-safety@uonsu.com";

/**
 * Does this uid have a `users` doc for the accept action to stamp?
 *
 * `getCurrentUser()` cannot answer it: an account with no doc resolves to a
 * default shape with role "pending", which is indistinguishable from a real
 * applicant awaiting approval. One addressed read, on a page almost nobody
 * loads, is the cheapest honest answer. A missing Admin SDK reads as "no
 * doc", the same conservative default the rest of the page takes.
 */
async function hasMemberDoc(uid: string): Promise<boolean> {
  const db = getAdminDb();
  if (!db) return false;
  try {
    const snap = await db.collection("users").doc(uid).get();
    return snap.exists;
  } catch {
    return false;
  }
}

/**
 * Re-consent gate landing. Reached from the authed layout (members) or the
 * collaborator layout (collaborators) when a user's stored agreement needs the
 * accept page (`needsPolicyAcceptance`: older than privacy v15, the last
 * version anybody is asked to accept, or than the current terms). Lives
 * OUTSIDE the (app) / collaborator shells so those gates don't loop, and
 * renders only the gate (no nav chrome to slip past).
 */
export default async function ReConsentPage() {
  // The local dev bypass has no real account to re-consent — never park it here.
  // No-op in deployed builds (committed stub has isActive: false).
  if (bypass.isActive) redirect("/dashboard");

  // Collaborators are detected first (they have no users doc; getCurrentUser
  // would still resolve a default member shape for them).
  const collaborator = await getCurrentCollaborator();
  const user = collaborator ? null : await getCurrentUser();
  if (!collaborator && !user) redirect("/login");

  // Who the gate is FOR. Anyone whose acceptance we can record, which means
  // anyone with a doc to stamp: a member, a collaborator, and now also a
  // role-pending applicant who has finished registering, because an applicant
  // holding a course place reaches authed pages and must be asked like anybody
  // else. What is still turned away is a session with NOTHING to stamp: an
  // unfinished signup that never wrote a users doc, which resolves to a default
  // role of "pending" here and would otherwise sit on a dead-end gate whose
  // accept button has no document to write to. A rejected account is not an
  // audience for anything. Send both where the normal layouts would, so
  // /re-consent is never a trap.
  if (!collaborator && user) {
    if (user.role === "rejected") redirect("/");
    if (user.role === "pending" && !(await hasMemberDoc(user.uid))) {
      redirect("/pending-approval");
    }
  }

  const isMember = !collaborator;
  const policyVersion = collaborator ? collaborator.policyVersion : user!.policyVersion;
  const homeHref = collaborator ? "/collaborator" : "/dashboard";

  // Nothing to accept (accepted in another tab, or navigated here directly):
  // don't trap somebody the gates would not send here. The same rule as both
  // layouts, so the page and the gates never disagree about who is asked.
  if (!needsPolicyAcceptance(policyVersion)) redirect(homeHref);

  const privacy = currentPolicy("privacy");

  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "var(--space-6) var(--space-4)",
      }}
    >
      <Card padding="lg" style={{ width: "100%", maxWidth: "38rem" }}>
        <Badge>Updated</Badge>
        <h1 style={{ fontSize: "var(--text-2xl)", margin: "var(--space-3) 0 var(--space-2)" }}>
          We&apos;ve updated our Privacy Policy
        </h1>
        <p style={{ color: "var(--color-text-muted)", margin: 0, lineHeight: 1.6 }}>
          To keep using your NAISI account, please review and accept our updated
          Privacy Policy (version {privacy.version}, {privacy.lastUpdated}).
        </p>
        {/* What changed in version 15, said before Accept: the last version
            anybody is asked to accept (`needsPolicyAcceptance`), so these four
            paragraphs replace what every earlier version said here, and each
            later version that changes how information is used adds one line
            after them for anybody still asked. A version that changes nothing
            about that adds none (version 19, which names one more small
            preference kept in the browser): the policy's own first paragraph
            says what it changed. Version 20 adds the AI at Nottingham survey,
            so it adds a line, and version 21 emails everybody a reminder
            before each of their sessions, so it adds one too, as does
            version 22, which says who opens a message about access needs,
            version 23, which says what we record and who is told when we
            take somebody off a programme, version 24, which says what
            applying to each course on its own keeps about you, and version
            25, which no longer says we tell you about a decision a concern
            on your conduct record caused, says a conduct record can count
            for or against you when admins choose people, and says what we
            record when a place is given without an application, held
            alongside another, chased, withdrawn, given back or ended.
            Each clause is held to the current policy's own sentence by
            tests/privacy-policy.test.mjs. */}
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          <strong style={{ color: "var(--color-text)" }}>What changed in version 15.</strong>{" "}
          This policy is now arranged by what we use your information for, and
          it is the last version you&apos;ll be asked to accept: from now on,
          if a change affects how we use your information, we&apos;ll tell you
          on the site.
        </p>
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          What&apos;s new: the people running a programme may rate your written
          work for each other, and you never see those ratings; before a
          session we may remind you of what&apos;s left of that week&apos;s
          work; the people leading your programme may keep notes about you, as
          admins already do; facilitators may see their own group&apos;s
          check-in totals, never who said what; and if your week locks before
          you send your work, the people running your group may read what you
          wrote.
        </p>
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          Claude may help admins review coursework, survey answers and session
          reports, and draft a short weekly note on how each person is doing
          from the work they submitted and the team&apos;s feedback. It never
          receives your name, and only admins see what comes back.
        </p>
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          Admins can see which events you signed up for and whether you came,
          and missing two in a row may be taken into account when places are
          decided. When you ask for a place at an event, its organisers may see
          whether you&apos;re on a programme, whether you facilitate, and
          whether you hold SU membership.
        </p>
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          <strong style={{ color: "var(--color-text)" }}>What changed in version 16.</strong>{" "}
          Registers record whether you were in the room or joined online, and
          you can tell us in advance that you are joining online.
        </p>
        {/* Version 17's line is the policy's own "What's changed in version
            17", word for word. Since version 17 a change is told on the site,
            so the paragraph about version 15 above says "on the site" too. */}
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          <strong style={{ color: "var(--color-text)" }}>What changed in version 17.</strong>{" "}
          Who can take and correct a register; asking to change session or
          group, to be excused, or to message the team; work added after a
          session, and reminders after it; a second form that never records who
          fills it in; conduct records that can note good things as well as
          concerns; how long we keep reasons and messages; and that we tell you
          about changes to this policy on the site.
        </p>
        {/* Version 18's line is the policy's own "What's changed in version
            18", word for word. It follows version 15's paragraph about the
            weekly note, which says what version 15 changed. */}
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          <strong style={{ color: "var(--color-text)" }}>What changed in version 18.</strong>{" "}
          The short note Claude may draft each week, or when an admin asks for
          one, now uses your work as it stands after your session, so it may
          use a written answer you haven&apos;t sent; and we say that the tools
          get a number or a label in place of each name.
        </p>
        {/* Version 20's line is the policy's own "What's changed in version
            20", word for word. */}
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          <strong style={{ color: "var(--color-text)" }}>What changed in version 20.</strong>{" "}
          This version adds the AI at Nottingham survey, an anonymous survey
          with a privacy notice of its own. It is now named where the policy
          describes surveys, Google reCAPTCHA and what your browser keeps.
        </p>
        {/* Version 21's line is the policy's own "What's changed in version
            21", word for word. */}
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          <strong style={{ color: "var(--color-text)" }}>What changed in version 21.</strong>{" "}
          We now email everybody a reminder of each session&apos;s day, time
          and place three days and one day before it, where before we only
          emailed people with work left to do. Anonymous feedback from the
          second form is kept for up to two years and deleted by hand once a
          year, where before we said two years from the day it is sent. We now
          say that our database&apos;s recovery copies can hold the time at
          which something sent through an anonymous form arrived, for up to 14
          days. We now say that in a week where facilitators give out pathways
          or cases, a group&apos;s other facilitators can see which ones a
          facilitator who also takes part in the group has.
        </p>
        {/* Version 22's line is the policy's own "What's changed in version
            22", word for word. */}
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          <strong style={{ color: "var(--color-text)" }}>What changed in version 22.</strong>{" "}
          We now say that only admins can open a message about the access you
          need, that we record each time one does, and that we rely on your
          explicit consent for anything about health or disability in it. We
          now say that if you go to another group&apos;s session and said
          you&apos;d join it online, that group&apos;s facilitators are told.
        </p>
        {/* Version 23's line is the policy's own "What's changed in version
            23", word for word. */}
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          <strong style={{ color: "var(--color-text)" }}>What changed in version 23.</strong>{" "}
          We now say that if we take you off a programme, we record who did it
          and when, and may email you and your group&apos;s facilitators to say
          your place has ended.
        </p>
        {/* Version 24's line is the policy's own "What's changed in version
            24", word for word. */}
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          <strong style={{ color: "var(--color-text)" }}>What changed in version 24.</strong>{" "}
          From Spring 2027 you apply to each course on its own. We now say what
          that keeps about you: your saved answers, the order you put your
          courses in and when you are free; who reads an application; how you
          hear a decision and how you answer it; and that past fellows’ words
          can appear on a course’s page with their agreement.
        </p>
        {/* Version 25's line is the policy's own "What's changed in version
            25", word for word. */}
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          <strong style={{ color: "var(--color-text)" }}>What changed in version 25.</strong>{" "}
          We no longer say that we&apos;ll tell you if a decision goes against
          you because of a concern on your conduct record, or that you can
          reply to one. Your conduct record is still personal data about you,
          and you can still ask us for it. We now say that admins may take
          what is on your conduct record into account when they choose people
          for something, and that it can count for you as well as against
          you. We now say that an admin or a programme&apos;s lead may give you
          a place without an application, that we record who did it and when,
          and that if you have no account yet they may ask us to email you a
          link to make one. On courses from Spring 2027, we now say that you
          may hold a place on two courses taken alongside each other; that a
          course&apos;s lead, as well as an admin, may remind you about an
          offer you haven&apos;t answered, give you more time or withdraw it,
          and what we record when they do; and that we keep which campuses
          you can get to. We now say that we may record why we took somebody
          off a programme, and who reads it, and that the email telling them
          may carry the leaving survey&apos;s link; where a reason for giving
          a place back before a programme begins is kept; and that we may
          keep what you had written when the people running a programme
          change how a question is answered.
        </p>
        <p style={{ color: "var(--color-text-muted)", marginTop: "var(--space-4)", lineHeight: 1.6 }}>
          Read the full{" "}
          <Link href="/privacy" target="_blank" style={{ color: "var(--color-accent-text)" }}>
            Privacy Policy
          </Link>{" "}
          ·{" "}
          <Link href="/privacy/versions" target="_blank" style={{ color: "var(--color-accent-text)" }}>
            version history
          </Link>{" "}
          ·{" "}
          <Link href="/terms" target="_blank" style={{ color: "var(--color-accent-text)" }}>
            Terms of Use
          </Link>
          .
        </p>

        <ReConsentActions
          isMember={isMember}
          homeHref={homeHref}
          supportEmail={SUPPORT_EMAIL}
        />
      </Card>
    </main>
  );
}
