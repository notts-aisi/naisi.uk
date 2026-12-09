import "server-only";
import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import type { Answer } from "./read";

/**
 * What the review routes share: the answer to a read, with nothing cached,
 * and the one check of the ids in the address. A refusal is its one sentence
 * and its status and nothing else.
 */

export const NOT_KEPT = { "Cache-Control": "no-store" };

export const idsOk = (roundId: string, programmeId: string) => isAddressableId(roundId) && isAddressableId(programmeId);

export function answerRead<T>(result: Answer<T>, body: (value: T) => Record<string, unknown>): NextResponse {
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status, headers: NOT_KEPT });
  return NextResponse.json(body(result.value), { headers: NOT_KEPT });
}

export const notSignedIn = () => NextResponse.json({ error: "Not signed in" }, { status: 401, headers: NOT_KEPT });
export const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404, headers: NOT_KEPT });
export const notConfigured = () => NextResponse.json({ error: "Server not configured" }, { status: 500, headers: NOT_KEPT });
