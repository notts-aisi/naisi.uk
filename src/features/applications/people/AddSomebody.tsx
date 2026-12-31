"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ChoiceCards from "@/components/ui/ChoiceCards";
import EmailedLine from "@/components/ui/EmailedLine";
import { HydratedButton, HydratedUiButton } from "@/components/ui/Hydrated";
import InitialsChip from "@/components/ui/InitialsChip";
import { Field, Input, SearchInput } from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Select from "@/components/ui/Select";
import { changeReviewer } from "@/features/applications/intakeReview/reviewClient";
import { saveIntakeRequest } from "@/features/courses/intakeMutations";
import type { AddRoles } from "@/lib/applications/intakes/byHand/dialog";
import * as R from "@/lib/applications/intakes/byHand/roleWords";
import * as W from "@/lib/applications/intakes/byHand/words";
import styles from "./AddSomebody.module.css";

/**
 * "ADD SOMEBODY", on an intake's People tab: find an account (by name, or one
 * whole address), say what they will be (a participant: the one role this
 * dialog gives), choose their group now or place them later, then "Add
 * without emailing" or "Add and email {first name}". The server decides
 * everything (`POST …/people/add`): a warning comes back as a question, said
 * here with its yes ("Add anyway and email {first name}"), and a refusal as
 * its sentence. Neither email goes from this intake until somebody has sent
 * themselves its test for this intake (`POST …/people/test`, the mechanism
 * every email of an intake is tested by): until then the dialog says so and
 * offers "Send me the … test", as the decide dialogs do, and the button that
 * would send waits; "Add without emailing" never does. Every yes is remembered for the rest of the dialog and sent
 * with each press after it (the union of every kind said yes to), so a new
 * warning appearing between two presses is asked once and the press then
 * goes; choosing another person or another group starts the yeses again,
 * since the questions were about that add. "No account? Send them a link to join first" sends "Join
 * NAISI" to an address typed (`POST …/people/join-link`).
 *
 * It is handed counts and words alone (`AddDialogView`): the groups as the
 * placing board says them, and whether the groups have gone out. Who is found
 * comes from `GET …/people/find`, each person as a uid, a name, its initials
 * and one line. On a phone the dialog is the kit's sheet; every control is the
 * kit's, 44px there.
 *
 * WHAT THEY WILL BE: a participant, as above; or a reviewer (an admin or the
 * lead gives it, through the reviewers' own route, `setIntakeReviewers`); or a
 * lead (an admin's alone, through the intake's own writer, `updateIntake`,
 * which adds them beside the lead). Somebody below the bar a lead and a
 * reviewer stand behind sees both cards shut with "Not on the SU’s committee
 * list", and each writer asks the bar again against their live account. A
 * role emails nobody: those two say so, and their one button names no email.
 * Making somebody a lead first says what a lead can do on this intake (only the
 * lines whose every action exists), who stays a lead, and why they can lead.
 */

type Group = { id: string; label: string };
type Role = "participant" | "reviewer" | "lead";
type Tested = { added: boolean; joinLink: boolean };
type Found = { uid: string; name: string; initials: string; line: string };
type Warning = { kind: string; words: string };

const api = (termId: string, intakeId: string, tail: string) =>
  `/api/admissions/forms/${encodeURIComponent(termId)}/programmes/${encodeURIComponent(intakeId)}/people/${tail}`;

const firstOf = (name: string) => name.replace(/\(.*?\)/g, " ").trim().split(/\s+/)[0] ?? "";

export default function AddSomebody({
  termId,
  intakeId,
  groups,
  tested,
  roles,
}: {
  termId: string;
  intakeId: string;
  groups: Group[];
  groupsOut: boolean;
  tested: Tested;
  roles?: AddRoles;
}) {
  const router = useRouter();
  const ids = useId();
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  return (
    <div className={styles.bar}>
      <HydratedUiButton type="button" onClick={() => setOpen(true)}>
        {W.ADD_SOMEBODY}
      </HydratedUiButton>
      {said ? (
        <p className={styles.said} role="status">
          {said}
        </p>
      ) : null}
      <Modal open={open} onClose={() => setOpen(false)} ariaLabel={W.ADD_SOMEBODY} width="md" sheet>
        {(dismiss) => (
          <AddForm
            idPrefix={ids}
            termId={termId}
            intakeId={intakeId}
            groups={groups}
            tested={tested}
            roles={roles ?? null}
            onDone={(line) => {
              setSaid(line);
              dismiss();
              router.refresh();
            }}
            onCancel={dismiss}
          />
        )}
      </Modal>
    </div>
  );
}

function AddForm({
  idPrefix,
  termId,
  intakeId,
  groups,
  tested: testedAtFirst,
  roles,
  onDone,
  onCancel,
}: {
  idPrefix: string;
  termId: string;
  intakeId: string;
  groups: Group[];
  tested: Tested;
  roles: AddRoles | null;
  onDone: (line: string) => void;
  onCancel: () => void;
}) {
  // Each email's test to yourself for this intake: as the page read it, and true once a test from here went.
  const [tested, setTested] = useState<Tested>(testedAtFirst);
  const [testLine, setTestLine] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [finding, setFinding] = useState(false);
  const [chosen, setChosen] = useState<Found | null>(null);
  const [when, setWhen] = useState<"now" | "later">(groups.length > 0 ? "now" : "later");
  const [groupId, setGroupId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [question, setQuestion] = useState<{ words: string; warnings: Warning[]; email: boolean } | null>(null);
  // Every warning said yes to in this dialog, for this person and this group.
  const [yeses, setYeses] = useState<string[]>([]);
  const [linking, setLinking] = useState(false);
  const [address, setAddress] = useState("");
  const [linkLine, setLinkLine] = useState<string | null>(null);
  const asked = useRef(0);

  // Finding, a moment after the typing stops: the server's answer for what is typed now, never an older one.
  useEffect(() => {
    const typed = query.trim();
    const ready = typed.includes("@") ? /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(typed) : typed.replace(/[^\p{L}]/gu, "").length >= 2;
    if (!ready) return;
    const mine = ++asked.current;
    const timer = setTimeout(async () => {
      setFinding(true);
      try {
        const response = await fetch(`${api(termId, intakeId, "find")}?q=${encodeURIComponent(typed)}`);
        const body = (await response.json().catch(() => null)) as { found?: Found[]; error?: string } | null;
        if (mine !== asked.current) return;
        setFound(response.ok && Array.isArray(body?.found) ? body.found : []);
        setProblem(response.ok ? null : (body?.error ?? W.COULD_NOT_ADD));
      } finally {
        if (mine === asked.current) setFinding(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, termId, intakeId]);

  const [role, setRole] = useState<Role>("participant");
  const first = chosen ? firstOf(chosen.name) : "";
  const { standing, reviews, reviewerShut, leadShut, options: roleOptions } = roleCardsFor(chosen, roles);
  // A card that has shut for the person now chosen is no longer what they will be.
  const chosenRole: Role = (role === "reviewer" && reviewerShut) || (role === "lead" && leadShut) ? "participant" : role;

  /** Give the role chosen: a reviewer through the reviewers' route, one lead added through the intake's writer. */
  async function giveRole() {
    if (!chosen || !roles || busy || chosenRole === "participant") return;
    setBusy(true);
    setProblem(null);
    try {
      if (chosenRole === "reviewer") {
        await changeReviewer(roles.reviewApi, { add: chosen.uid });
        onDone(R.addedAsReviewer(first));
      } else {
        // One lead added, applied by the server to the list it reads: the lead when there is none, else beside them.
        await saveIntakeRequest(termId, intakeId, { addLead: chosen.uid });
        onDone(R.madeALead(first));
      }
    } catch (err) {
      setProblem(err instanceof Error && err.message ? err.message : R.COULD_NOT_GIVE);
    } finally {
      setBusy(false);
    }
  }
  const placing = when === "now" ? groupId || null : null;

  async function add(email: boolean, warningsSeen: string[] = yeses) {
    if (!chosen || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch(api(termId, intakeId, "add"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ uid: chosen.uid, groupId: placing, email, warningsSeen }),
      });
      const body = (await response.json().catch(() => null)) as { said?: string; error?: string; warnings?: Warning[] } | null;
      if (response.ok) return onDone(body?.said ?? "");
      if (response.status === 409 && Array.isArray(body?.warnings) && body.warnings.length > 0) {
        setQuestion({ words: body.error ?? "", warnings: body.warnings, email });
        return;
      }
      setProblem(body?.error ?? W.COULD_NOT_ADD);
    } catch {
      setProblem(W.COULD_NOT_ADD);
    } finally {
      setBusy(false);
    }
  }

  async function sendTest(kind: "added" | "join-link") {
    if (busy) return;
    setBusy(true);
    setTestLine(null);
    try {
      const response = await fetch(api(termId, intakeId, "test"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind }),
      });
      const body = (await response.json().catch(() => null)) as { said?: string; error?: string } | null;
      if (response.ok) setTested((was) => (kind === "added" ? { ...was, added: true } : { ...was, joinLink: true }));
      setTestLine(response.ok ? (body?.said ?? "") : (body?.error ?? W.TEST_NOT_SENT));
    } catch {
      setTestLine(W.TEST_NOT_SENT);
    } finally {
      setBusy(false);
    }
  }

  async function sendLink() {
    if (busy) return;
    setBusy(true);
    setLinkLine(null);
    try {
      const response = await fetch(api(termId, intakeId, "join-link"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: address }),
      });
      const body = (await response.json().catch(() => null)) as { said?: string; error?: string } | null;
      setLinkLine(response.ok ? (body?.said ?? "") : (body?.error ?? W.LINK_NOT_SENT));
    } catch {
      setLinkLine(W.LINK_NOT_SENT);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.form}>
      <h2 className={styles.title}>{W.ADD_SOMEBODY}</h2>

      <Field id={`${idPrefix}-who`} label={W.WHO} hint={chosen || found ? null : W.TYPE_TWO_LETTERS}>
        <SearchInput
          id={`${idPrefix}-who`}
          label={W.FIND_PLACEHOLDER}
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            setChosen(null);
            setQuestion(null);
            setYeses([]);
          }}
          autoComplete="off"
        />
      </Field>
      {finding ? <p className={styles.quiet}>{W.FINDING}</p> : null}
      {found && found.length === 0 && !finding ? <p className={styles.quiet}>{W.NOBODY_FOUND}</p> : null}
      {found && found.length > 0 ? (
        <ul className={styles.found} aria-label={W.WHO}>
          {found.map((person) => {
            const picked = chosen?.uid === person.uid;
            return (
              <li key={person.uid}>
                <HydratedButton
                  type="button"
                  className={`${styles.card} ${picked ? styles.cardPicked : ""}`}
                  aria-pressed={picked}
                  onClick={() => {
                    if (chosen?.uid !== person.uid) setYeses([]);
                    setChosen(person);
                    setQuestion(null);
                    setProblem(null);
                  }}
                >
                  <InitialsChip name={person.name} uid={person.uid} />
                  <span className={styles.cardText}>
                    <span className={styles.cardName}>{person.name}</span>
                    <span className={styles.cardLine}>{person.line}</span>
                  </span>
                </HydratedButton>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className={styles.link}>
        <span className={styles.quiet}>{W.NO_ACCOUNT}</span>{" "}
        <HydratedButton type="button" className={styles.linkButton} onClick={() => setLinking((was) => !was)} aria-expanded={linking}>
          {W.SEND_A_LINK_FIRST}
        </HydratedButton>
      </div>
      {linking ? (
        <div className={styles.linkForm}>
          <Field id={`${idPrefix}-address`} label={W.THEIR_ADDRESS}>
            <Input id={`${idPrefix}-address`} type="email" value={address} onChange={(event) => setAddress(event.currentTarget.value)} autoComplete="off" />
          </Field>
          {!tested.joinLink ? (
            <div className={styles.testFirst}>
              <p className={styles.quiet}>{W.testFirstFor("join-link")}</p>
              <HydratedUiButton type="button" variant="secondary" onClick={() => void sendTest("join-link")} disabled={busy}>
                {W.sendMeTheTest("join-link")}
              </HydratedUiButton>
            </div>
          ) : null}
          <HydratedUiButton type="button" variant="secondary" onClick={() => void sendLink()} disabled={busy || !address.trim() || !tested.joinLink}>
            {W.SEND_THEM_A_LINK}
          </HydratedUiButton>
          <EmailedLine count={address.trim() ? 1 : 0} name={address.trim()} />
          {linkLine ? (
            <p className={styles.quiet} role="status">
              {linkLine}
            </p>
          ) : null}
        </div>
      ) : null}

      <ChoiceCards<Role>
        name={`${idPrefix}-role`}
        legend={W.THEYLL_BE_A}
        options={roleOptions}
        value={chosenRole}
        onChange={(next) => {
          setRole(next);
          setProblem(null);
        }}
      />

      {chosenRole !== "participant" && roles ? (
        <RoleSay role={chosenRole} roles={roles} name={chosen?.name ?? null} first={first} reviews={reviews} admin={standing?.admin === true} />
      ) : null}
      {chosenRole !== "participant" && roles ? (
        <>
          {problem ? (
            <p className={styles.problem} role="alert">
              {problem}
            </p>
          ) : null}
          <div className={styles.actions}>
            <HydratedUiButton type="button" variant="ghost" onClick={onCancel} disabled={busy}>
              {reviews && chosenRole === "lead" ? R.KEEP_AS_REVIEWER : W.CANCEL}
            </HydratedUiButton>
            <HydratedUiButton type="button" onClick={() => void giveRole()} disabled={busy || !chosen}>
              {/* A plain label until somebody is chosen, never "Make Lead a lead". */}
              {chosenRole === "lead" ? (first ? R.makeALead(first) : R.LEAD) : first ? R.addAsReviewer(first) : R.REVIEWER}
            </HydratedUiButton>
          </div>
        </>
      ) : null}

      {chosenRole === "participant" ? (
      <>
      <fieldset className={styles.group}>
        <legend className={styles.legend}>{W.GROUP}</legend>
        <div className={styles.groupRow}>
          <SegmentedControl<"now" | "later">
            value={when}
            onChange={(next) => {
              setWhen(next);
              setYeses([]);
            }}
            ariaLabel={W.GROUP}
            touch
            options={[
              { value: "now", label: W.CHOOSE_NOW },
              { value: "later", label: W.PLACE_LATER },
            ]}
          />
          {when === "now" ? (
            <Select
              aria-label={W.CHOOSE_A_GROUP}
              value={groupId}
              onChange={(event) => {
                setGroupId(event.currentTarget.value);
                setYeses([]);
              }}
            >
              <option value="">{W.CHOOSE_A_GROUP}</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.label}
                </option>
              ))}
            </Select>
          ) : null}
        </div>
      </fieldset>

      {question ? (
        <Notice
          tone="warning"
          role="alert"
          actions={
            <>
              <HydratedUiButton
                type="button"
                onClick={() => {
                  // This yes and every one before it: a warning answered earlier stays answered.
                  const all = [...new Set([...yeses, ...question.warnings.map((warning) => warning.kind)])];
                  setYeses(all);
                  void add(question.email, all);
                }}
                disabled={busy}
              >
                {W.addAnyway(first, question.email)}
              </HydratedUiButton>
              <HydratedUiButton type="button" variant="ghost" onClick={() => setQuestion(null)} disabled={busy}>
                {W.GO_BACK}
              </HydratedUiButton>
            </>
          }
        >
          {question.words}
        </Notice>
      ) : null}
      {problem ? (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      ) : null}

      {!tested.added ? (
        <div className={styles.testFirst}>
          <p className={styles.quiet}>{W.testFirstFor("added")}</p>
          <HydratedUiButton type="button" variant="secondary" onClick={() => void sendTest("added")} disabled={busy}>
            {W.sendMeTheTest("added")}
          </HydratedUiButton>
        </div>
      ) : null}
      {testLine ? (
        <p className={styles.quiet} role="status">
          {testLine}
        </p>
      ) : null}
      <EmailedLine count={chosen ? 1 : 0} name={chosen?.name ?? null} />
      <div className={styles.actions}>
        <HydratedUiButton type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          {W.CANCEL}
        </HydratedUiButton>
        <HydratedUiButton type="button" variant="secondary" onClick={() => void add(false)} disabled={busy || !chosen || (when === "now" && !groupId)}>
          {W.ADD_WITHOUT_EMAILING}
        </HydratedUiButton>
        <HydratedUiButton type="button" onClick={() => void add(true)} disabled={busy || !chosen || (when === "now" && !groupId) || !tested.added}>
          {W.addAndEmail(first)}
        </HydratedUiButton>
      </div>
      </>
      ) : null}
    </div>
  );
}

/**
 * THE ROLE CARDS for the person chosen, or for nobody chosen yet (every card
 * open, each with its role's line): what each card says and whether it is
 * shut. Who may hold a role is decided by the bar, asked again by each writer.
 * Pure, so a test draws the cards for any person without a browser.
 */
export function roleCardsFor(chosen: { uid: string } | null, roles: AddRoles | null) {
  const standing = chosen && roles ? roles.eligible.find((each) => each.uid === chosen.uid) ?? null : null;
  const reviews = Boolean(chosen && roles?.reviewerUids.includes(chosen.uid));
  const leads = Boolean(chosen && roles && (roles.leadUid === chosen.uid || roles.coLeadUids.includes(chosen.uid)));
  const reviewerShut = Boolean(chosen) && (!standing || reviews);
  const leadShut = Boolean(chosen) && (!standing || leads || !roles?.roomForALead);
  const shutWhy = (shut: boolean, already: boolean, line: string, alreadyWords: string) =>
    !shut ? line : already ? alreadyWords : !standing ? R.NOT_ON_THE_LIST : R.NO_ROOM_FOR_A_LEAD;
  const options: { value: Role; label: string; note: string; disabled?: boolean }[] = [
    { value: "participant" as const, label: W.PARTICIPANT, note: W.PARTICIPANT_LINE },
    ...(roles
      ? [{ value: "reviewer" as const, label: R.REVIEWER, note: shutWhy(reviewerShut, reviews, R.REVIEWER_LINE, R.ALREADY_REVIEWS), disabled: reviewerShut }]
      : []),
    ...(roles?.reader === "admin"
      ? [{ value: "lead" as const, label: R.LEAD, note: shutWhy(leadShut, leads, R.LEAD_LINE, R.ALREADY_LEADS), disabled: leadShut }]
      : []),
  ];
  return { standing, reviews, reviewerShut, leadShut, options };
}

/**
 * What giving a role says before it is done. A reviewer: nobody is emailed. A lead: who they are now and will be,
 * what a lead can do on this intake, who stays a lead, why they can lead, and that nobody is emailed. Exported so
 * every place that gives a role says the same words.
 */
export function RoleSay({
  role,
  roles,
  name,
  first,
  reviews,
  admin,
  now,
}: {
  role: "reviewer" | "lead";
  roles: AddRoles;
  name: string | null;
  first: string;
  reviews: boolean;
  admin: boolean;
  /** What they are on the course now, as their row's pills say it (People); without it, Reviewer when they review. */
  now?: readonly string[];
}) {
  if (role === "reviewer" || !name) return <p className={styles.quiet}>{R.NOBODY_EMAILED}</p>;
  const stays = R.staysALead(roles.leadNames);
  return (
    <div className={styles.roleSay}>
      <h3 className={styles.roleTitle}>{R.makeLeadTitle(name)}</h3>
      <p className={styles.quiet}>{R.nowAndAfter(first, now ?? (reviews ? [R.REVIEWER] : []))}</p>
      <p className={styles.roleCanTitle}>{R.leadCanTitle(roles.courseName, roles.termLabel)}</p>
      <ul className={styles.roleCan}>
        {R.LEAD_CAN.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {stays ? <p>{stays}</p> : null}
      <p>{R.canLeadBecause(first, admin)}</p>
      <p>{R.findsItUnderCourses(first)}</p>
    </div>
  );
}
