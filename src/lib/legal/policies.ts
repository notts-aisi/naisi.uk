/**
 * Versioned, dated legal policies — the single source of truth for the Terms of
 * Use and Privacy Policy version history.
 *
 * When a policy's wording changes: add a new content module under
 * `src/content/legal/<policy>/v<N>.tsx`, register it in
 * `src/content/legal/registry.tsx`, and PREPEND a new entry here (newest first).
 * `CURRENT_POLICY_VERSION` changes with it. We store the version a user accepted
 * and when (`policyVersion` + `policyAgreedAt`), and `needsPolicyAcceptance` in
 * `./acceptance.ts` decides from the stored version whether the member area
 * and a collaborator's space send somebody to accept (since privacy v15, only
 * an agreement older than v15 or than the current terms).
 *
 * The /<policy> page renders the current version; /<policy>/versions lists the
 * history; /<policy>/v/[version] renders a specific archived version.
 */
export type PolicyKey = "terms" | "privacy";

export type PolicyVersion = {
  version: number;
  lastUpdated: string;
  /**
   * True on a version that changed how people's information is used. For a
   * week from `lastUpdated`, Home says the policy changed, with a link to
   * what changed, to anybody who has not dismissed the line
   * (`policyUpdateLine` in `./updateLine.ts`). Absent on a version that
   * changed nothing about that: its date and the policy's own "What's
   * changed" are what tell it, and Home says nothing.
   */
  toldOnHome?: true;
};

export const POLICIES: Record<
  PolicyKey,
  {
    label: string;
    href: string;
    /** Newest first — entry [0] is the current version. */
    versions: PolicyVersion[];
  }
> = {
  terms: {
    label: "Terms of Use",
    href: "/terms",
    versions: [{ version: 1, lastUpdated: "25 May 2026" }],
  },
  privacy: {
    label: "Privacy Policy",
    href: "/privacy",
    // v4 went out with the 6 September 2026 release, so its words are words
    // members agreed to at that sign-in. It is frozen: a digest in
    // tests/privacy-policy.test.mjs holds the file, and it renders unchanged
    // at /privacy/v/4.
    //
    // v5 is the notification grid's version, 7 September 2026. It names the
    // four rows and the two choices per row, and it puts important notices
    // from an event organiser or a group facilitator under performance of a
    // contract rather than consent, which is a new legal basis for a class of
    // message the notification settings do not switch off. That is a material
    // change to what v4 promised, so it moved the version rather than editing
    // v4, and every member is asked again at their next sign-in. It is frozen
    // in its turn: a digest holds the file, and it renders unchanged at
    // /privacy/v/5.
    //
    // v6 is the application form's version. v5 said reviewers scored with
    // names hidden unless a round's author switched that off, and that the
    // form would say so. On an application form everybody who reads an
    // application sees whose it is, and the form does not say so, so the
    // policy does. That reverses a promise v5 made, which is a material
    // change, so it moved the version and every member is asked again at
    // their next sign-in. It also says who reads an application, what is kept
    // beside it and what decision day sends. It is frozen in its turn: a
    // digest holds the file, and it renders unchanged at /privacy/v/6.
    //
    // v7 is the course hub's version: a programme while it runs and when it
    // ends. v6 said a person mints their own certificate and nothing is
    // issued unless they choose to. Under v7 certificates are sent to the
    // people who finished and to facilitators, each private until its owner
    // turns the link on. That takes back a promise v6 made, which is a
    // material change, so it moved the version and every member is asked
    // again the next time they open the member area. It also says what a
    // programme's lead sees, pitching week and teams on an incubator, what
    // leaving does and who reads the reason, a place that comes back, how who
    // finished is recorded, that facilitators see names only, and that a
    // programme's attendance is a third logged download.
    //
    // v8 is the second reader's version. An admin can ask Claude (Anthropic)
    // to read an application with its reviews, and Pangram to check its
    // longer answers for writing produced with AI. Two new processors, and a
    // new use of what an applicant wrote, so it moved the version and every
    // member is asked again at their next sign-in. It says what is sent and
    // what is left out, that only admins see what comes back, and that
    // nothing is done because of it alone.
    //
    // v9 is the whole term's version. Claude reads an application blind
    // first, then with its reviews, and before decision day an admin can ask
    // it to look across every programme at once: who might suit which
    // programme, and who would make a good facilitator, including people who
    // did not offer. A new use of what an applicant wrote, and of each
    // programme's decision on them, so it moved the version.
    //
    // v10 is confirming a place. A term may ask everybody holding a place to
    // confirm it by a day, with a daily reminder, and after the day a person
    // may take somebody off so the place goes to somebody else; and an admin
    // may ask somebody who did not offer to facilitate. A new email, a new
    // field on the application and a new consequence, so it moved the version.
    //
    // v11 is a personal note with an invitation. An admin may add a few
    // sentences to a pooled applicant's invitation email on why the programme
    // suits them, and Claude may draft them from the application. Until now
    // nothing Claude wrote reached an applicant, so it moved the version.
    //
    // v12 is the notes in two emails that are not the same for everybody: a
    // note with your group for somebody placed outside the times they gave,
    // and the sentence asking somebody who did not offer to facilitate. Claude
    // may draft either, from the application alone and never anybody's times.
    // v11 said the invitation's note was the one place Claude's words could
    // reach somebody, so this took that back and moved the version.
    //
    // v13 is Claude and Pangram on coursework, and the notes admins keep about
    // a person. v12 promised "we will not use anything you write in a course
    // to make decisions about you outside the programme". v13 takes that back
    // from its own agreement on: what somebody writes on a course after they
    // first agree to v13 or a later version, and the notes admins keep about
    // them, may be used when they are considered for something else with us
    // later. Anything written before stays inside its programme, and the site
    // keeps the moment of that first agreement once (`courseworkUseAgreedAt`,
    // `src/lib/legal/courseworkUse.ts`). It also names admins' notes, Claude
    // picking a week's strongest answers and Pangram checking coursework. A
    // taken-back promise is a material change, so it moved the version and
    // every member is asked again at their next sign-in.
    //
    // v14 is required survey questions. v13 said "Every question can be
    // skipped." v14 says every question needs an answer unless it is marked
    // optional, and the boxes that ask permission (follow-ups, Kairos, being
    // quoted) are always up to the person (`isQuestionRequired` in
    // `src/lib/surveys/items.ts`). It also says an admin may send somebody a
    // link to answer just the questions they left blank, which shows none of
    // their earlier answers and adds to them without changing them. A
    // taken-back promise is a material change, so it moved the version and
    // every member is asked again at their next visit.
    //
    // v15 is the whole policy arranged by kind of use, with a summary at the
    // top, and THE LAST VERSION ANYBODY IS ASKED TO ACCEPT. It takes back
    // several of v14's promises (facilitators never see anything of a survey,
    // notes are admins' alone, not coming is recorded nowhere, a tick never
    // counts, an unsent answer is never read, a conduct flag never shows where
    // applications are scored, sign-ups are seen by admins and SU-recognised
    // committee only), so everybody is asked once more. From v15 on, the gate
    // asks only an account whose stored agreement is older than privacy v15
    // or the current terms (`needsPolicyAcceptance` in `./acceptance.ts`): a
    // later privacy version is a notice on the site and by email before it
    // takes effect, as v15's "Changes to this policy" says, and moves the date
    // and the version here as every version has. The outside services moved
    // to /privacy/services (`src/content/legal/services.ts`), so adding one
    // is a change to that page and a notice, not a new version.
    //
    // v16 is joining a session online: a register keeps whether somebody who
    // came was in the room or joined online, and somebody may say in advance
    // that they are joining online, which their facilitators see. The first
    // version told rather than asked: `LAST_PRIVACY_VERSION_ASKED` stays 15,
    // so nobody who accepted v15 is asked again. Its date is the day it goes
    // live, set when it is promoted.
    //
    // v17 is taking part in a programme, written for what comes next:
    // who takes and corrects a register, requests and messages to the team,
    // visiting another group's session, work added after a session and
    // reminders after it, a second anonymous form, and conduct records, each
    // opening of which is recorded first. It also says a change to how we use
    // somebody's information is told on the site, and no longer by email. Told,
    // not asked, like v16: `LAST_PRIVACY_VERSION_ASKED` stays 15. Told on Home
    // (`toldOnHome`). Its date is the day it went live.
    //
    // v18 is the short note Claude may draft each week: it is drafted after
    // the person's session and uses their work on that week as it stands
    // then, sent or not, no longer only the work they submitted; "Changing
    // your work" says an unsent answer may be used in it from the session on,
    // and the tools are said to get a number or a label for each name.
    // "What's changed" keeps v17's line under v18's.
    // Told, not asked: `LAST_PRIVACY_VERSION_ASKED` stays 15. Told on Home
    // (`toldOnHome`). Its date is the day it went live.
    //
    // v19 names a fifth small preference kept in the browser: that somebody
    // dismissed the line on Home saying the policy changed
    // (`naisi.policyNotice.dismissed`, `./updateLineDismissal.ts`). Nothing
    // about how anybody's information is used changes, so Home says nothing
    // of it: no `toldOnHome`, and its date and "What's changed in version 19"
    // tell it. "What's changed" keeps v18's and v17's lines under v19's, each
    // with its date. Told, not asked: `LAST_PRIVACY_VERSION_ASKED` stays 15.
    // Its date is the day it went live.
    //
    // v20 names the AI at Nottingham survey (`/ai-survey`), which is anonymous
    // and has a privacy notice of its own: in "Surveys and check-ins", in the
    // forms Google reCAPTCHA runs on (its email step), and in what the browser
    // keeps (`naisi.aiSurvey.pass` while somebody is part way through).
    // "What's changed" keeps v19's, v18's and v17's lines under v20's, each
    // with its date. It adds a use of information, so it is told on Home
    // (`toldOnHome`). Told, not asked: `LAST_PRIVACY_VERSION_ASKED` stays 15.
    // Its date is the day it went live.
    //
    // v21 is the reminders before a session for everybody due at it: three
    // days and one day before each of somebody's sessions, its day, time and
    // place, how to say they can't make it, and what is left of that week's
    // work if anything is (`courses-week-reminders`). They no longer stop
    // once the week is done, so "Reminders." loses that clause. It also says
    // anonymous feedback from the second form (`src/lib/societyFeedback/`) is
    // kept for up to two years and cleared by hand once a year, every entry
    // more than a year old, where v20 said "two years from the day it is
    // sent". And "If you facilitate your own group." says that in a week
    // whose pathways or cases are given out, the group's other facilitators
    // see which ones a facilitator who takes part in it has, a pathway they
    // picked before the week was changed to given out included.
    // "What's changed" says each, and keeps v20's, v19's, v18's and
    // v17's lines under v21's, each
    // with its date. It changes how information is used, so it is told on
    // Home (`toldOnHome`). Told, not asked: `LAST_PRIVACY_VERSION_ASKED`
    // stays 15. Its date is the day it reached the site.
    //
    // v22 is telling the admins what access you need, through Ask the team:
    // only admins can open what was written, one ask at a time, and each
    // opening is recorded (`src/lib/courses/teamAsk/openAccessNeeds.ts`); the
    // basis for health or disability in it is explicit consent, given by
    // sending it, and it can be deleted on request. The explicit-consent
    // basis and the logs' list of recorded openings name such a message. And
    // "If you go to another group's session" says that group's facilitators
    // are told if the person said they'd join it online (the tick on a
    // request to go to another group's session, said in the visit's email to
    // them). "What's changed" says both, and keeps v21's, v20's, v19's, v18's
    // and v17's lines under v22's, each with its date. It changes how
    // information is used, so it is told on Home (`toldOnHome`). Told, not
    // asked: `LAST_PRIVACY_VERSION_ASKED` stays 15. Its date is the day it
    // reached the site, the same day as v21's: two versions may share a day,
    // and the newer is the one above it here, so every reader that takes the
    // first entry (the current version, Home's line) took v22.
    //
    // v23 is being taken off a programme: "Leaving." says that if staff take
    // somebody off, we record who did it and when (`removedByUid` and
    // `droppedOutAt`, written by the remove route), and may email them and
    // their group's facilitators to say their place has ended (the person
    // whenever their account has an address, the facilitators only once
    // Publish had told the person their group: `planTakeOff` in
    // `src/lib/courses/takeOff/plan.ts`). "What's changed" says so, and keeps
    // v22's, v21's, v20's, v19's, v18's and v17's lines under v23's, each
    // with its date. It changes how information is used, so it is told on
    // Home (`toldOnHome`). Told, not asked: `LAST_PRIVACY_VERSION_ASKED`
    // stays 15. Its date was the day it reached the site.
    //
    // v24 is applying to each course on its own, from Spring 2027: the new
    // part at the end of "Applying to a programme" says what an application
    // keeps (the saved answers, the order of a person's courses, when they
    // are free), who reads it, how a decision is sent and answered, which
    // emails are about an application and that a course's page may show
    // words from past fellows with their agreement; four other places gain a
    // sentence or a line. "What's changed" says so, and keeps v23's, v22's,
    // v21's, v20's, v19's, v18's and v17's lines under v24's, each with its
    // date. It changes how information is used, so it is told on Home
    // (`toldOnHome`). Told, not asked: `LAST_PRIVACY_VERSION_ASKED` stays 15.
    // Its date is the day it reaches the site.
    //
    // v25 is a conduct record as a note for admins and nothing more: one
    // sentence comes out of "Conduct", the one that said we would tell
    // somebody when a decision went against them because of a concern and
    // that they could reply, since nothing on the site does either. The
    // sentence after it stays: a person can still ask for their conduct
    // record. "What's changed" says so, and keeps v24's, v23's, v22's, v21's,
    // v20's, v19's, v18's and v17's lines under v25's, each with its date. It
    // takes back something a person was told they would hear, so it is told
    // on Home (`toldOnHome`). Told, not asked: `LAST_PRIVACY_VERSION_ASKED`
    // stays 15. Its date is the day it reaches the site, set when it is
    // promoted, together with the date v25's "What changed in version 24"
    // line quotes.
    //
    // Keep this comment ABOVE `versions:`, never between the `[` and the first
    // `{`: tests/funnel-harness-guards.test.mjs reads the current version out
    // of this file with a regex that allows only whitespace across that gap,
    // so a comment sitting there leaves the guard unable to read the very
    // number it exists to pin. Anywhere else in the file is fine.
    versions: [
      { version: 25, lastUpdated: "26 December 2026", toldOnHome: true },
      { version: 24, lastUpdated: "10 December 2026", toldOnHome: true },
      { version: 23, lastUpdated: "29 November 2026", toldOnHome: true },
      { version: 22, lastUpdated: "22 November 2026", toldOnHome: true },
      { version: 21, lastUpdated: "22 November 2026", toldOnHome: true },
      { version: 20, lastUpdated: "17 November 2026", toldOnHome: true },
      { version: 19, lastUpdated: "13 November 2026" },
      { version: 18, lastUpdated: "13 November 2026", toldOnHome: true },
      { version: 17, lastUpdated: "12 November 2026", toldOnHome: true },
      { version: 16, lastUpdated: "6 November 2026" },
      { version: 15, lastUpdated: "2 November 2026" },
      { version: 14, lastUpdated: "30 October 2026" },
      { version: 13, lastUpdated: "30 October 2026" },
      { version: 12, lastUpdated: "29 October 2026" },
      { version: 11, lastUpdated: "28 October 2026" },
      { version: 10, lastUpdated: "28 October 2026" },
      { version: 9, lastUpdated: "28 October 2026" },
      { version: 8, lastUpdated: "28 October 2026" },
      { version: 7, lastUpdated: "27 October 2026" },
      { version: 6, lastUpdated: "7 October 2026" },
      { version: 5, lastUpdated: "7 September 2026" },
      { version: 4, lastUpdated: "6 September 2026" },
      { version: 3, lastUpdated: "3 September 2026" },
      { version: 2, lastUpdated: "29 June 2026" },
      { version: 1, lastUpdated: "25 May 2026" },
    ],
  },
};

/** The current (newest) version of a policy. */
export function currentPolicy(key: PolicyKey): PolicyVersion {
  return POLICIES[key].versions[0];
}

/**
 * A single agreement version string covering BOTH policies, stored against a
 * user when they accept. Changes whenever either policy's version changes.
 */
export const CURRENT_POLICY_VERSION = `terms.${currentPolicy("terms").version}+privacy.${currentPolicy("privacy").version}`;
