"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { HydratedButton, HydratedUiButton } from "@/components/ui/Hydrated";
import Modal from "@/components/ui/Modal";
import { ArchivePanel, type ArchiveFixLinks } from "@/features/courses/groupPage/ArchiveGroup";
import { REMOVE_QUESTION_BODY, REMOVING, removeGroupWords, removeQuestionTitle } from "@/lib/applications/intakes/placing/sendWords";
import { ARCHIVE_NOT_YOURS, ARCHIVE_SIGNED_OUT, NOBODY_IS_EMAILED, keepButtonWords } from "@/lib/courses/groupArchive/words";
import styles from "./SendGroups.module.css";

/**
 * "REMOVE {GROUP}" ON AN EMPTY GROUP of an intake's placing board, its column
 * and its short card alike. An empty group stops groups being sent, and this
 * is the remedy.
 *
 * FOR AN ADMIN, the board first asks whether removing it now would delete it
 * (`GET /api/courses/groups/[groupId]/remove`): a group nobody is in, that
 * has never met and that nothing names goes for good, after its own question,
 * through that route's DELETE, which checks everything again in one
 * transaction and writes nothing if anything changed. Any other group is
 * archived instead, through today's archive route and its own panel
 * (`ArchivePanel`), with its refusals and its words.
 *
 * FOR THE INTAKE'S LEAD, removing always archives, whatever the group's
 * history: the archive's panel, and nothing is deleted.
 *
 * Nobody is emailed either way.
 */

async function call(path: string, method: "GET" | "DELETE"): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
  try {
    const response = await fetch(path, { method, cache: "no-store" });
    return { ok: response.ok, status: response.status, body: (await response.json().catch(() => ({}))) as Record<string, unknown> };
  } catch {
    return { ok: false, status: 0, body: {} };
  }
}

/** Never the route's bare "Forbidden": the archive panel's own sentences for a press this account may not make, else the route's sentence. */
const problemOf = (answer: { status: number; body: Record<string, unknown> }) =>
  answer.status === 401
    ? ARCHIVE_SIGNED_OUT
    : answer.status === 403
      ? ARCHIVE_NOT_YOURS
      : typeof answer.body.error === "string" && answer.body.error
        ? answer.body.error
        : "That didn’t go. Try again in a minute.";

/** The question before a group goes for good. */
function DeletePanel({ groupId, groupName, onClose, onDone }: { groupId: string; groupName: string; onClose: () => void; onDone: () => void }) {
  const ids = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setProblem(null);
    const answer = await call(`/api/courses/groups/${encodeURIComponent(groupId)}/remove`, "DELETE");
    if (answer.ok && answer.body.deleted === true) return onDone();
    setBusy(false);
    setProblem(problemOf(answer));
  };
  const titleId = `${ids}-title`;
  return (
    <div className={styles.dialog} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>
        {removeQuestionTitle(groupName)}
      </h2>
      <p className={styles.line}>{REMOVE_QUESTION_BODY}</p>
      <p className={styles.line}>{NOBODY_IS_EMAILED}</p>
      {problem ? (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      ) : null}
      <div className={styles.actions}>
        <HydratedUiButton type="button" variant="secondary" onClick={onClose} disabled={busy}>
          {keepButtonWords(groupName)}
        </HydratedUiButton>
        <HydratedUiButton type="button" variant="danger" onClick={() => void remove()} disabled={busy}>
          {busy ? REMOVING : removeGroupWords(groupName)}
        </HydratedUiButton>
      </div>
    </div>
  );
}

export default function RemoveGroup({
  groupId,
  groupName,
  admin,
  links,
  className,
}: {
  groupId: string;
  groupName: string;
  /** An admin is looking, as the server page decided: only an admin is ever asked whether it goes for good. */
  admin: boolean;
  /** Where the archive panel's ways to put a refusal right go. */
  links: ArchiveFixLinks;
  className?: string;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState<"reading" | "delete" | "archive" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const open = async () => {
    setProblem(null);
    if (!admin) return setAsking("archive");
    setAsking("reading");
    const answer = await call(`/api/courses/groups/${encodeURIComponent(groupId)}/remove`, "GET");
    if (!answer.ok) {
      setAsking(null);
      return setProblem(problemOf(answer));
    }
    setAsking(answer.body.deletes === true ? "delete" : "archive");
  };
  const done = () => {
    setAsking(null);
    router.refresh();
  };

  return (
    <>
      <HydratedButton type="button" className={className} onClick={() => void open()} disabled={asking === "reading"}>
        {removeGroupWords(groupName)}
      </HydratedButton>
      {problem ? (
        <span className={styles.problem} role="alert">
          {problem}
        </span>
      ) : null}
      {asking === "delete" || asking === "archive" ? (
        <Modal open onClose={() => setAsking(null)} ariaLabel={removeGroupWords(groupName)} width="md">
          {(dismiss) =>
            asking === "delete" ? (
              <DeletePanel groupId={groupId} groupName={groupName} onClose={dismiss} onDone={done} />
            ) : (
              <ArchivePanel groupId={groupId} groupName={groupName} links={links} onClose={dismiss} onDone={done} />
            )
          }
        </Modal>
      ) : null}
    </>
  );
}
