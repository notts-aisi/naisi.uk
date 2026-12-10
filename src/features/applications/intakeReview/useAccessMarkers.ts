"use client";

import { useEffect, useState } from "react";
import { loadAccessMarkers } from "./reviewClient";

/**
 * Where an applicant has written something under Access requirements, for an
 * ADMIN: the marker's words by applicant, or null while it is being asked for
 * (and for good when it cannot be: the markers are a convenience, never a
 * reason a screen fails).
 *
 * `admin` is whether the caller is an admin. For anybody else this asks
 * nothing, and the server would refuse it anyway: a lead and a reviewer are
 * never sent the key.
 */
export function useAccessMarkers(api: string, admin: boolean): Record<string, string> | null {
  const [markers, setMarkers] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (!admin) return;
    let live = true;
    loadAccessMarkers(api)
      .then((found) => {
        if (live) setMarkers(found);
      })
      .catch(() => {
        if (live) setMarkers(null);
      });
    return () => {
      live = false;
    };
  }, [api, admin]);
  return admin ? markers : null;
}
