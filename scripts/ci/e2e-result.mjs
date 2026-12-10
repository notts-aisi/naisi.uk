#!/usr/bin/env node
/**
 * "End-to-end result": the one check the branch rules require from the
 * end-to-end workflow, and the reasoning behind its answer.
 *
 * WHY A SEPARATE CHECK. A branch rule requires a check by NAME, and GitHub
 * counts a job that was skipped by its own `if:` as a success. The suite's job
 * skips in three situations, and they are not the same situation:
 *
 *  - the run was started by Dependabot, or comes from a fork, so it is given
 *    none of the repository's secrets and the suite could not sign in; or it
 *    is the weekly dependency update's own branch, which is kept away from
 *    them for the same reason Dependabot is (UNREAD_BRANCH_PREFIXES);
 *  - the repository has no test identity configured at all;
 *  - something else nobody has thought of yet.
 *
 * Requiring the suite's own job would let all three through as "passed". This
 * check reads WHY the job has the result it has and answers for it:
 *
 *   ran and passed                          pass
 *   failed, or was cancelled                fail
 *   skipped: no test identity               fail. A suite that cannot run has
 *                                           not passed, and a quiet skip is how
 *                                           a broken setup goes unnoticed.
 *   skipped: Dependabot, a fork, or the
 *     weekly dependency update's branch
 *     into a branch that deploys to
 *     production (MUST_RUN_BASES)           fail, as a HOLD: a maintainer runs
 *                                           the suite by pushing a commit to
 *                                           the branch, which makes the next
 *                                           run theirs (for the weekly
 *                                           update: opens the pull request
 *                                           again from a branch of their own).
 *     into any other branch                 pass, with a notice. The nightly
 *                                           run against the deployed dev site
 *                                           and the promotion pull request
 *                                           both run the suite before the
 *                                           change can reach production.
 *   skipped for any other reason            fail
 *
 * WHY A HOLD RATHER THAN SECRETS FOR DEPENDABOT. GitHub withholds secrets from
 * a Dependabot run because the code under test is a dependency nobody has read
 * yet. Handing that run the suite's credentials would undo the point. A
 * maintainer's push is the act that says somebody has looked.
 *
 * The decision is a pure function so `tests/ci-e2e-result.test.mjs` can hold
 * the table above line by line.
 */

import { pathToFileURL } from "node:url";

/** Branches where a change deploys to production the moment it merges. */
export const MUST_RUN_BASES = ["main"];

const DEPENDABOT = "dependabot[bot]";

/**
 * Branches whose pull requests carry dependency updates nobody has read yet,
 * by the start of the branch's name. The weekly dependency update opens its
 * pull request under a maintainer's account, so the actor cannot tell it from
 * a person's: the name it gives its branch is the mark. The suite's own `if:`
 * in e2e.yml names the same prefix (tests/ci-e2e-result.test.mjs).
 */
export const UNREAD_BRANCH_PREFIXES = ["chore/dependency-updates-"];

const RUN_IT =
  "To run it, a maintainer pushes a commit to this branch (an empty one is enough): " +
  '`git commit --allow-empty -m "ci: run the end-to-end suite" && git push`. ' +
  "That makes the next run theirs, with the access the suite needs.";

const RUN_IT_FROM_ANOTHER_BRANCH =
  "To run it, a maintainer who has read the updates pushes the same commits to a branch of their own, " +
  "under a name that does not start this way, and opens the pull request from that: the name is what " +
  "marks the updates as unread, so a new commit on this branch changes nothing.";

/**
 * @param {{ localResult: string, baseRef: string, actor: string, headRef?: string,
 *           headRepo: string, repo: string, identityConfigured: boolean }} run
 * @returns {{ ok: boolean, message: string }}
 */
export function decide(run) {
  const { localResult, baseRef, actor, headRepo, repo, identityConfigured } = run;
  const headRef = typeof run.headRef === "string" ? run.headRef : "";

  if (localResult === "success") {
    return { ok: true, message: "The end-to-end suite ran against this pull request and passed." };
  }
  if (localResult === "failure") {
    return {
      ok: false,
      message: "The end-to-end suite failed. The step that failed is in the 'Local mode' job of this run.",
    };
  }
  if (localResult === "cancelled") {
    return {
      ok: false,
      message:
        "The end-to-end run was cancelled before it finished, so there is no result. Re-run the workflow.",
    };
  }
  if (localResult !== "skipped") {
    return { ok: false, message: `The end-to-end job reported "${localResult}", which this check does not know how to read.` };
  }

  // Skipped. Which kind?
  if (!identityConfigured) {
    return {
      ok: false,
      message:
        "The end-to-end suite could not run: the repository has no test identity configured " +
        "(the GCP_WORKLOAD_IDENTITY_PROVIDER variable is empty). A suite that cannot run has not " +
        "passed. See scripts/e2e/README.md, 'In CI'.",
    };
  }

  const fromFork = headRepo !== repo;
  const byDependabot = actor === DEPENDABOT;
  const unreadBranch = UNREAD_BRANCH_PREFIXES.some((prefix) => headRef.startsWith(prefix));
  if (!fromFork && !byDependabot && !unreadBranch) {
    return {
      ok: false,
      message:
        "The end-to-end job was skipped, and not for a reason this check recognises " +
        "(not Dependabot, not a fork, not the weekly dependency update's branch, and the test identity is configured). Read the job's `if:`.",
    };
  }

  // A fork and Dependabot are GIVEN nothing; the weekly update's branch is KEPT from it, by its name.
  const who = fromFork ? "a run from a fork" : byDependabot ? "a run started by Dependabot" : "a pull request from the weekly dependency update's branch";
  const why = fromFork || byDependabot ? "is not given the repository's secrets" : "carries updates nobody has read yet, and is kept away from the repository's secrets";
  const how = fromFork || byDependabot ? RUN_IT : RUN_IT_FROM_ANOTHER_BRANCH;
  if (MUST_RUN_BASES.includes(baseRef)) {
    return {
      ok: false,
      message:
        `The end-to-end suite has not run on this pull request: ${who} ${why}. ` +
        `Nothing merges into ${baseRef} on the other checks alone. ${how}`,
    };
  }
  return {
    ok: true,
    message:
      `The end-to-end suite did not run here: ${who} ${why}. ` +
      `It is not held for ${baseRef || "this branch"}: the nightly run against the deployed dev site and ` +
      `the promotion pull request both run the suite before the change can reach production. ${how}`,
  };
}

function main() {
  const env = process.env;
  const verdict = decide({
    localResult: env.LOCAL_RESULT ?? "",
    baseRef: env.BASE_REF ?? "",
    actor: env.ACTOR ?? "",
    headRef: env.HEAD_REF ?? "",
    headRepo: env.HEAD_REPO ?? "",
    repo: env.REPO ?? "",
    identityConfigured: env.IDENTITY_CONFIGURED === "true",
  });
  // Shown on the pull request itself, not only in the log.
  console.log(`::${verdict.ok ? "notice" : "error"} title=End-to-end result::${verdict.message}`);
  process.exit(verdict.ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
