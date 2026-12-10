/**
 * ENTERING ONE TERM'S SHARED SECTIONS AND ONE INTAKE'S COURSE SECTIONS FROM A
 * DATA FILE, through the same writers the routes use
 * (`src/lib/applications/intakes/formWrite.ts`), so every rule the screens
 * are held to is held here too: the limits, the one grid, the one time
 * question, the lock, and a term that is being deleted or archived.
 *
 * The plan is worked out first and is what a dry run prints. Nothing is
 * written unless `write` is true. SAFE TO RUN TWICE: a section is matched by
 * its name inside its scope, so a second run finds the first run's sections
 * and replaces their contents with the same contents, leaving one copy. That
 * includes a section of the same name a lead has edited by hand: it is
 * replaced, as long as it has not locked. A
 * question keeps its id when a question with the same text is already in the
 * section. A scope whose questions have locked is reported and left alone, and
 * so is a term that takes no writes: this replaces nothing that has locked.
 *
 * Pure of any project: it is handed a database and the loaded modules, so a
 * test runs it against an in-memory store (`tests/intake-starter-questions.test.mjs`).
 */

/** The account the writers act as: an admin, which is what the routes' own gate asks. */
export const SCRIPT_ACTOR = Object.freeze({
  uid: "intake-starter-script",
  email: "",
  displayName: "Starter questions script",
  role: "admin",
  suRecognised: true,
  admissionsReviewer: false,
  permissions: {},
});

/** The production projects, which this refuses by name with a sentence of its own. */
export const REFUSED_PROJECTS = Object.freeze(["naisi-uk", "naisi-website"]);

/** The only projects this may write to. */
export const ALLOWED_PROJECTS = Object.freeze(["naisi-uk-dev"]);

export function checkProject(project) {
  if (typeof project !== "string" || project.trim() === "") return "Say which project with --project.";
  const name = project.trim().toLowerCase();
  if (REFUSED_PROJECTS.includes(name)) return `${project} is the production project. This never writes there.`;
  if (!ALLOWED_PROJECTS.includes(name)) {
    return `${project} is not a project this may write to. It writes to ${ALLOWED_PROJECTS.join(", ")} only.`;
  }
  return null;
}

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The data file's questions as the writers take them, keeping the ids of questions already in the section. */
function questionsFor(section, existing) {
  return section.questions.map((question) => {
    const keep = existing?.questions.find((each) => each.text === question.text);
    return {
      id: keep ? keep.id : null,
      text: question.text,
      help: question.help ?? "",
      type: question.type,
      options: question.options ?? [],
      minWords: question.minWords ?? null,
      maxWords: question.maxWords ?? null,
      required: question.required === true,
      scored: question.scored === true,
      ...(question.googleOnly === true ? { googleOnly: true } : {}),
    };
  });
}

/** What would be done, one line each. Reads the term and its sections; writes nothing. */
export async function planStarter({ db, normalise, termId, intakeId, data }) {
  const termRef = db.collection("admissionRounds").doc(termId);
  const termSnap = await termRef.get();
  if (!termSnap.exists) return { error: `There is no term ${termId}.`, steps: [] };
  const stored = termSnap.data();
  if (stored.formVersion !== 3) return { error: `${termId} is not a term whose courses each take their own applications.`, steps: [] };
  if (!Array.isArray(stored.programmeIds) || !stored.programmeIds.includes(intakeId)) {
    return { error: `There is no intake ${intakeId} on ${termId}.`, steps: [] };
  }
  const setsSnap = await termRef.collection("questionSets").get();
  const sets = [];
  for (const doc of setsSnap.docs) {
    const set = normalise.normaliseFormSet(doc.id, termId, doc.data());
    if (set) sets.push(set);
  }
  const settings = await db.collection("intakeSettings").doc(`${termId}__${intakeId}`).get();
  // Read as the writers read them: open only when the field is there and null.
  const locked = {
    shared: normalise.lockStateOf(stored, "sharedLockedAt"),
    course: settings.exists ? normalise.lockStateOf(settings.data(), "questionsLockedAt") : "unreadable",
  };
  const closed = stored.archived === true || stored.destroying === true;
  const steps = [];
  for (const [scope, list] of [["shared", data.shared], ["course", data.course]]) {
    for (const section of list) {
      const existing = sets.find(
        (set) =>
          same(set.label, section.label) &&
          (scope === "shared" ? set.scope.kind === "shared" : set.scope.kind === "intake" && set.scope.intakeId === intakeId),
      );
      const step = { scope, section, existing: existing ?? null, action: existing ? "replace" : "create", why: "" };
      if (closed) Object.assign(step, { action: "skip", why: "the term is being deleted or archived" });
      else if (locked[scope] === "locked") Object.assign(step, { action: "skip", why: "its questions have locked" });
      else if (locked[scope] !== "open") Object.assign(step, { action: "skip", why: "its settings could not be read" });
      steps.push(step);
    }
  }
  return { error: null, steps };
}

/** The line a step is printed as. */
export const describeStep = (step) =>
  `${step.action.padEnd(7)} ${step.scope === "shared" ? "shared" : "course"} section “${step.section.label}” (${step.section.questions.length} questions)${step.why ? `: ${step.why}` : ""}`;

/**
 * Do the plan, through the writers. `lib` is `{ write, normalise }`, the two
 * loaded modules. Returns what was done, line by line; a writer's refusal is
 * returned as the line and never thrown, and stops nothing else.
 */
export async function applyStarter({ db, lib, termId, intakeId, data, write = false, log = () => {} }) {
  const plan = await planStarter({ db, normalise: lib.normalise, termId, intakeId, data });
  if (plan.error) return { ok: false, lines: [plan.error] };
  const lines = [];
  for (const step of plan.steps) {
    const line = describeStep(step);
    lines.push(line);
    log(line);
    if (!write || step.action === "skip") continue;
    const owner = step.scope === "shared" ? null : intakeId;
    // What is about to be sent goes through the routes' own parsers first,
    // and a refusal stops the run.
    const change = {
      label: step.section.label,
      intro: step.section.intro ?? "",
      ...(owner !== null ? { timeQuestion: step.section.timeQuestion === true } : {}),
      questions: questionsFor(step.section, step.existing),
    };
    const newOk = lib.parse.parseNewFormSet({ label: step.section.label, intakeId: owner });
    const changeOk = lib.parse.parseFormSetChange(change);
    if (!newOk.ok || !changeOk.ok) {
      const stopped = `  stopped: the routes would refuse this: ${(newOk.ok ? changeOk : newOk).error}`;
      lines.push(stopped);
      log(stopped);
      return { ok: false, lines };
    }
    let id = step.existing?.id ?? null;
    if (id === null) {
      const made = await lib.write.createFormSet(db, SCRIPT_ACTOR, termId, newOk.value);
      if (!made.ok) {
        const refused = `  refused: ${made.error}`;
        lines.push(refused);
        log(refused);
        continue;
      }
      id = made.value.id;
    }
    const saved = await lib.write.changeFormSet(db, SCRIPT_ACTOR, termId, id, changeOk.value);
    const done = saved.ok ? "  written" : `  refused: ${saved.error}`;
    lines.push(done);
    log(done);
  }
  return { ok: true, lines };
}
