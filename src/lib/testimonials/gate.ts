import "server-only";
import { NextResponse } from "next/server";
import type { Firestore } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { REFUSALS } from "./words";

/**
 * The step of every testimonial route after the view-as guard, the session
 * and the admin check, which each route makes itself at the top of its
 * handler: the database handle, and a refusal for an id from the address that
 * is not one path segment. The body is read only after this has answered.
 */
export function openDatabase(
  routeSegments: Record<string, string>,
): { ok: true; db: Firestore } | { ok: false; response: Response } {
  const db = getAdminDb();
  if (!db) return { ok: false, response: NextResponse.json({ error: REFUSALS.notConfigured }, { status: 500 }) };
  for (const segment of Object.values(routeSegments)) {
    if (!segment || segment.includes("/") || segment === "." || segment === ".." || segment.length > 200) {
      return { ok: false, response: NextResponse.json({ error: REFUSALS.noTestimonial }, { status: 404 }) };
    }
  }
  return { ok: true, db };
}
