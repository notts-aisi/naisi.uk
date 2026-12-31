/**
 * THE MEMORY A TYPE CHECK OR A BUILD OF THIS TREE NEEDS.
 *
 * `tsc --noEmit` and the type check inside `next build` each load the whole
 * tree's types into one Node process. On a CI runner Node gives that process
 * about 2 GB of heap unless told otherwise, and in December 2026 the tree
 * reached it: the type check on `dev` ended "JavaScript heap out of memory",
 * and so did a build inside the browser suite, each on a commit whose own
 * pull request had passed. A failure of that kind says nothing about the
 * change, and running it again only moves the day it fails for good.
 *
 * So every place that type-checks or builds says how much heap it needs, from
 * this one number: the two browser runners through `withBuildHeap()`, and the
 * workflows by writing the same flag on the step (a workflow cannot import a
 * module; `tests/build-heap.test.mjs` holds the two to each other and walks
 * the workflows for a step that type-checks or builds without it).
 *
 * Raise the number here when the tree outgrows it, and nowhere else.
 */

/** Megabytes of old-space heap for a process that type-checks or builds. */
export const BUILD_HEAP_MB = 4096;

/** The flag, as Node reads it from the command line or from `NODE_OPTIONS`. */
export const BUILD_HEAP_FLAG = `--max-old-space-size=${BUILD_HEAP_MB}`;

/**
 * `NODE_OPTIONS` for a process that type-checks or builds: whatever was
 * there, with this heap in place of any heap it named.
 */
export function withBuildHeap(nodeOptions) {
  const kept = String(nodeOptions ?? "")
    .split(/\s+/)
    .filter((part) => part !== "" && !part.startsWith("--max-old-space-size"));
  return [...kept, BUILD_HEAP_FLAG].join(" ");
}
