import "server-only";
import { POST as setFacilitators } from "@/app/api/courses/groups/[groupId]/facilitators/route";
import { POST as allocate } from "@/app/api/courses/runs/[runId]/allocate/route";
import type { DoorAnswer, StartDoors } from "./start";

/**
 * THE DOORS A START GOES THROUGH (`./start.ts`), for a route that starts a
 * group: the route that sets a group's facilitators and the run's allocate
 * route, each CALLED ITSELF with the request's own session, as a browser
 * calls it. So every gate, rule, refusal and history row of each applies
 * exactly as it does to a press on the board, and neither route changes. The
 * one other place a route is reached this way is the university address
 * route, which calls the confirmation send.
 *
 * Only the session cookie is carried across: neither route reads anything
 * else of the request but its body.
 */

async function answerOf(response: Response): Promise<DoorAnswer> {
  const body = (await response.json().catch(() => ({}))) as unknown;
  return { status: response.status, body: body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {} };
}

export function startDoorsFor(req: Request): StartDoors {
  const headers = new Headers({ "content-type": "application/json" });
  const cookie = req.headers.get("cookie");
  if (cookie) headers.set("cookie", cookie);
  const post = (path: string, body: unknown) => new Request(new URL(path, req.url), { method: "POST", headers, body: JSON.stringify(body) });
  return {
    facilitators: async (groupId, uids) =>
      answerOf(await setFacilitators(post(`/api/courses/groups/${encodeURIComponent(groupId)}/facilitators`, { uids }), { params: Promise.resolve({ groupId }) })),
    place: async (runId, placements) =>
      answerOf(await allocate(post(`/api/courses/runs/${encodeURIComponent(runId)}/allocate`, { placements }), { params: Promise.resolve({ runId }) })),
  };
}
