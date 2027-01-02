"use client";

import { useCallback, useEffect, useState } from "react";
import { MARKER_NOT_LOADED } from "@/lib/applications/intakes/decide/adminFirstWords";
import { loadAdminFirst, ReviewError } from "./reviewClient";

/**
 * Whether "Talk to an admin first" is shown on this application, for its lead
 * (a reviewer's page asks too, and is always answered with no marker): asked
 * of the server once the page is drawn, through a POST,
 * because each showing is recorded before it is answered. Nothing drawn on the
 * server knows it, so the page's first paint is the same for everybody.
 *
 *  - "asking": not answered yet. The decide panel draws nothing that decides.
 *  - "clear": no marker. Always this for an admin, who asks nothing: an admin
 *    reads the flags beside the decision instead.
 *  - "marked": the marker, with the admins to ask.
 *  - "failed": the answer could not be had (the showing could not be recorded,
 *    or the request failed). The decide panel draws nothing that decides and
 *    offers to try again.
 *
 * A press refused because an admin decides it (the flag was set after the
 * page was drawn) carries the marker, its showing recorded by the refusal:
 * `marked` turns the page to it at once, asking nothing again.
 */
export type AdminFirst = { state: "asking" } | { state: "clear" } | { state: "marked"; admins: string[] } | { state: "failed"; error: string };

export function useAdminFirst(
  api: string,
  uid: string,
  admin: boolean,
): { adminFirst: AdminFirst; retry: () => void; marked: (admins: string[]) => void } {
  const [adminFirst, setAdminFirst] = useState<AdminFirst>(admin ? { state: "clear" } : { state: "asking" });
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (admin) return;
    let live = true;
    loadAdminFirst(api, uid).then(
      (marker) => {
        if (live) setAdminFirst(marker ? { state: "marked", admins: marker.admins } : { state: "clear" });
      },
      (err) => {
        if (live) setAdminFirst({ state: "failed", error: err instanceof ReviewError ? err.message : MARKER_NOT_LOADED });
      },
    );
    return () => {
      live = false;
    };
  }, [api, uid, admin, asked]);
  const retry = useCallback(() => {
    setAdminFirst({ state: "asking" });
    setAsked((n) => n + 1);
  }, []);
  // A refusal that carried the marker: the page turns to it. Never for an admin, whom nothing refuses.
  const marked = useCallback(
    (admins: string[]) => {
      if (!admin) setAdminFirst({ state: "marked", admins });
    },
    [admin],
  );
  return { adminFirst: admin ? { state: "clear" } : adminFirst, retry, marked };
}
