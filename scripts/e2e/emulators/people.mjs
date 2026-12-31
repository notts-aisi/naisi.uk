/**
 * Everybody the emulator browser suite seeds, and the ids it seeds around
 * them. Imported by the seed and by every spec, so a name, an address or an id
 * is written once.
 *
 * Every name is plainly invented and every address is on a reserved domain
 * (`example.com`; RFC 2606), so nothing here can reach an inbox, and
 * `tests/e2e-emulators-harness.test.mjs` fails a file in this folder that
 * carries any other domain. The one exception, a university address typed by
 * a person signing up through the site's own form, is in the applicant spec,
 * and mail in this mode goes only to the catcher the runner starts.
 */

/**
 * THE ONE UNIVERSITY ADDRESS IN THE SEED. "Confirm it now" sends a confirmation to the university address on the
 * account, and the site only sends one to a university address, so the person who presses it has to have one. It is on
 * the reserved domain `university.example`, which the site's university-email rule accepts ONLY in emulator mode (the
 * emulator build flag and a reserved project id: `src/lib/firebase/emulatorWiring.ts`), so nothing here is on the
 * university's own domain. The address belongs to nobody, and the mail goes only to the catcher on loopback (the
 * server's SMTP is forced to it, and its blocker refuses every other connection: tests/e2e-emulators-blocker.test.mjs).
 */
export const CONFIRMABLE_ADDRESS = "una.fenwick@university.example";
/** A mistyped university address, on the same reserved domain, for the person who corrects it. */
export const MISTYPED_ADDRESS = "tamsin.oldcastel@university.example";
export const CORRECTED_ADDRESS = "tamsin.oldcastle@university.example";
/** The address the person with none adds from the form. */
export const ADDED_ADDRESS = "addie.brightwater@university.example";

const person = (uid, displayName, role, over = {}) => ({
  uid,
  displayName,
  role,
  email: `${uid}@example.com`,
  /** False for an address on the account that has not been confirmed. */
  uniConfirmed: true,
  /** The university address on the account: reserved domain, confirmed unless `uniConfirmed` says not. */
  universityEmail: `${uid}@students.example.com`,
  suRecognised: false,
  ...over,
});

/** The committee, then the members. `waiting` is still waiting to be approved and has not confirmed a university email. */
export const PEOPLE = {
  admin: person("spec-admin", "Ada Quillfeather", "admin"),
  lead: person("spec-lead", "Lena Marchbank", "committee", { suRecognised: true }),
  reviewerOne: person("spec-reviewer-one", "Rowan Thistlewood", "committee", { suRecognised: true }),
  reviewerTwo: person("spec-reviewer-two", "Sabine Oakhurst", "committee", { suRecognised: true }),
  /** The lead of the invitation-only course and of nothing else. */
  otherLead: person("spec-other-lead", "Odette Fairweather", "committee", { suRecognised: true }),
  bea: person("spec-bea", "Bea Lindenmoor", "member"),
  carl: person("spec-carl", "Carl Ashdown", "member"),
  dara: person("spec-dara", "Dara Wintergreen", "member"),
  elio: person("spec-elio", "Elio Brackenridge", "member"),
  finn: person("spec-finn", "Finn Hawthorne", "member"),
  /** Started an application and never sent it. */
  gus: person("spec-gus", "Gus Mortimer", "member"),
  /** Sent to the closed intake while it was open, so every application of hers is on a course that no longer takes them. */
  ivy: person("spec-ivy", "Ivy Rosewood", "member"),
  /** Started an application and never sent it, as Gus did. */
  hal: person("spec-hal", "Hal Pennington", "member"),
  /** A member who has applied to nothing and holds no role. */
  nobody: person("spec-nobody", "Nell Cartwright", "member"),
  /** Sends to the late intake in the lead spec, whose course has no day for its groups to go out: a place for them is refused. */
  lateApplicant: person("spec-late-applicant", "Lark Merriweather", "member"),
  /** Applied on Autumn's combined form, one sent application, as the older form stores it. */
  autumn: person("spec-autumn", "Aubrey Cobbleford", "member"),
  /** An account still waiting, with NO university address at all: it can send, is kept back, and has no button. */
  waiting: person("spec-waiting", "Wren Dunmore", "pending", { universityEmail: null }),
  /** Waiting, with a university address it has not confirmed: kept back, and offered "Confirm it now". */
  unconfirmed: person("spec-unconfirmed", "Una Fenwick", "pending", { uniConfirmed: false, universityEmail: CONFIRMABLE_ADDRESS }),
  /** Waiting with NO university address, who adds one from "Confirm it now" (the second waiting spec). */
  adder: person("spec-adder", "Addie Brightwater", "pending", { universityEmail: null }),
  /** Waiting, with a mistyped university address not confirmed, who uses a different one. */
  typo: person("spec-typo", "Tamsin Oldcastle", "pending", { uniConfirmed: false, universityEmail: MISTYPED_ADDRESS }),
  /** Waiting, address not confirmed: sent a place in a batch beside a member, and stays waiting. */
  batchWaiting: person("spec-batch-waiting", "Bryn Ellerby", "pending", { uniConfirmed: false }),
  /** A member given a place in the same batch. */
  batchMember: person("spec-batch-member", "Mira Holloway", "member"),
  /** Waiting, address not confirmed, whose application's questions change after it was sent. */
  drift: person("spec-drift", "Dale Wyndham", "pending", { uniConfirmed: false }),
  /** Waiting, with a CONFIRMED university address: not kept back, and a place approves the account. */
  confirmedWaiting: person("spec-confirmed-waiting", "Corin Halloway", "pending"),
  // The running course's people (`RUNNING` below; who may change what is in the header of the seed's running world).
  /** Facilitates the running course's group A, which met yesterday. */
  runFacA: person("spec-run-fac-a", "Tobin Hartigan", "member"),
  /** Facilitates group B, which meets tomorrow. */
  runFacB: person("spec-run-fac-b", "Greer Penhallow", "member"),
  /** Facilitates group C, which meets the day after tomorrow. */
  runFacC: person("spec-run-fac-c", "Ansel Brightwood", "member"),
  /** Facilitates group D, which met yesterday afternoon and whose register for it nobody has taken. */
  runFacD: person("spec-run-fac-d", "Delphine Fairclough", "member"),
  /** In A: came to both weeks, the one the session report's journey notes. */
  runRhys: person("spec-run-rhys", "Rhys Tallowmere", "member"),
  /** In A: said "joining online" for this week's session and came online. */
  runJuno: person("spec-run-juno", "Juno Pembrook", "member"),
  /** In A: said "can't make it" for this week's session. */
  runCass: person("spec-run-cass", "Cass Underhill", "member"),
  /** In A: goes to B's session this week instead of A's. */
  runWynn: person("spec-run-wynn", "Wynn Calloway", "member"),
  /** In A: placed late, from this week. */
  runOttilie: person("spec-run-ottilie", "Ottilie Graves", "member"),
  /** In B, with C later in the week to swap into. */
  runPerrin: person("spec-run-perrin", "Perrin Ashby", "member"),
  /** In B, with C later in the week to swap into. */
  runSloane: person("spec-run-sloane", "Sloane Merrow", "member"),
  /** In C: goes to D's session this week instead of C's, a visitor on D's register. */
  runHollis: person("spec-run-hollis", "Hollis Venn", "member"),
  /** In D: said "joining online" for yesterday's session. */
  runFenna: person("spec-run-fenna", "Fenna Rook", "member"),
  /** In D: said "can't make it" for yesterday's session. */
  runLowen: person("spec-run-lowen", "Lowen Crane", "member"),
  /** In D: said nothing for yesterday's session. */
  runBram: person("spec-run-bram", "Bram Ostler", "member"),
};

export const ALL_PEOPLE = Object.values(PEOPLE);

/** The term, its three courses' intakes and the extra intakes the negative checks use. */
export const TERM = "spring-2027__bspec001";
export const INTAKE = {
  /** A fellowship taking applications: shared sections, its own, a link question and a time question. */
  foundations: "foundations-fellowship-sp27",
  /** A second fellowship taking applications, for a second application and a ranking. */
  policy: "policy-fellowship-sp27",
  /** An invitation-only course, invited from the first. */
  incubator: "research-incubator-sp27",
  /** Switched closed. */
  closed: "closed-fellowship-sp27",
  /** Never opened: a draft. */
  draft: "draft-fellowship-sp27",
  /** Still switched open after its apply-by day, so it takes an application and marks it late. */
  late: "late-fellowship-sp27",
};

export const COURSE = {
  foundations: "foundations-fellowship__bsc0001",
  policy: "policy-fellowship__bsc0002",
  incubator: "research-incubator__bsc0003",
  closed: "closed-fellowship__bsc0004",
  draft: "draft-fellowship__bsc0005",
  late: "late-fellowship__bsc0007",
  autumn: "autumn-fellowship__bsc0006",
};

export const RUN = {
  foundations: "foundations-spring-2027__bsr00001",
  policy: "policy-spring-2027__bsr00002",
  incubator: "incubator-spring-2027__bsr00003",
  closed: "closed-spring-2027__bsr00004",
  draft: "draft-spring-2027__bsr00005",
  late: "late-spring-2027__bsr00007",
  autumn: "autumn-fellowship-autumn-2026__bsr00006",
};

/** Question set ids on the term. */
export const SETS = {
  sharedAbout: "sh-about-ai",
  sharedWeek: "sh-your-week",
  foundationsOwn: "fd-reading",
  foundationsTime: "fd-times",
  policyOwn: "pl-own",
  incubatorOwn: "ri-own",
  closedOwn: "cl-own",
  draftOwn: "dr-own",
  lateOwn: "lt-own",
};

/** Autumn's combined form. */
export const AUTUMN = {
  round: "autumn-2026__bspec000",
  programme: "autumn-fellowship",
  set: "autumn-why",
  // The words the seeded application holds, which its page must draw.
  answer: "I keep returning to how reading groups change what people believe.",
  motivation: "I want to know which arguments survive being argued with.",
};

/**
 * THE RUNNING COURSE: a second per-course term, apart from `TERM`, with one
 * intake whose run is under way (week 2 of 3). What each group, session and
 * person is, and which journey may change which, is the header of the
 * running world in `seed.mjs`.
 */
export const RUNNING = {
  term: "running-term__brun0001",
  intake: "running-fellowship-rt",
  course: "running-fellowship__brc00001",
  run: "running-fellowship-term__brr00001",
  /** The course's title, as its pages draw it. */
  title: "Running Fellowship",
  /** A week's title, as its page draws it. */
  weekTitle: (weekNumber) => `Running week ${weekNumber}`,
  /** The week under way. */
  currentWeek: 2,
  groups: {
    a: "alder-running__brg00001",
    b: "birch-running__brg00002",
    c: "cedar-running__brg00003",
    d: "damson-running__brg00004",
  },
  /** Each week's written answer, by its block's id. */
  answer: (weekNumber) => `rt${weekNumber}-wa`,
  /** The one piece of feedback not yet emailed: on Rhys's week 1 answer, by A's facilitator. */
  feedback: "running-feedback__brf00001",
};

/** Words the specs assert on, set in the seed so the two cannot drift. */
export const WORDS = {
  hope: "I hope to learn how to judge which safety claims hold up under pressure.",
  explain: "The reading argues that oversight gets harder as systems get more capable.",
  link: "https://docs.google.com/document/d/browser-spec-example/edit",
  /** About fifty-five words, so a check that reads only long answers has enough to read. */
  long: "I have spent the year reading about how AI systems fail and how people try to make them safer, and what I keep coming back to is how little anybody can say with confidence about systems that are still changing. I would like to learn with other people who are willing to disagree politely and to change their minds when the evidence moves.",
  /** What Bea writes in the access-requirements box: a made-up need, found nowhere else. */
  access: "I would like the printed material in a larger type, and a seat near the door (browser-spec access sentence).",
  policyOther: "I want to understand how rules for AI get written and enforced.",
};
