/**
 * The site's own sentences, loaded from the files that hold them, so a change
 * of wording is one edit and never two. Nothing here is copied from them.
 */
import { createLoader } from "../../../tests/lib/tsLoader.mjs";

const { loadTs } = createLoader({ stubs: [["server-only", "export {};"]] });

/** The apply screens' words (src/features/applications/applyIntake/words.ts). */
export const applyWords = () => loadTs("features/applications/applyIntake/words.ts");
/** The confirmation email's lines (src/lib/applications/intakes/confirmationWords.ts). */
export const confirmationWords = () => loadTs("lib/applications/intakes/confirmationWords.ts");
/** The apply routes' own sentences and limits (src/lib/applications/intakes/apply/model.ts). */
export const applyModel = () => loadTs("lib/applications/intakes/apply/model.ts");
/** The deciders' own sentences (src/lib/applications/intakes/decide/model.ts). */
export const decideModel = () => loadTs("lib/applications/intakes/decide/model.ts");
/** Why a place is not sent while its course has no day for its groups to go out (src/lib/applications/intakes/apply/offerDays.ts). */
export const offerDaysWords = () => loadTs("lib/applications/intakes/apply/offerDays.ts");
/** The apply answers' own sentences (src/lib/applications/intakes/apply/answers.ts). */
export const applyAnswers = () => loadTs("lib/applications/intakes/apply/answers.ts");
/** What a waiting account is told and asked when it adds an address (src/lib/applications/applicant/uniEmailWords.ts). */
export const addressWords = () => loadTs("lib/applications/applicant/uniEmailWords.ts");
/** The deciders' review sentences, including the second step of a let-through (src/lib/applications/intakes/review/model.ts). */
export const reviewModel = () => loadTs("lib/applications/intakes/review/model.ts");
/** The marker on an answer whose question changed after sending (src/lib/applications/intakes/apply/answerFit.ts). */
export const answerFitWords = () => loadTs("lib/applications/intakes/apply/answerFit.ts");
/** The site's date format for "Sent 10 Dec 2026" (src/lib/datetime/siteTime.ts). */
export const siteTime = () => loadTs("lib/datetime/siteTime.ts");
/** Where a test email may go (src/lib/applications/intakes/testDestination.ts). */
export const testDestination = () => loadTs("lib/applications/intakes/testDestination.ts");
/** Adding a facilitator by hand and the list of facilitators with no group (src/lib/courses/facilitating/words.ts). */
export const facilitatingWords = () => loadTs("lib/courses/facilitating/words.ts");
/** Applying to facilitate a course, and its Settings card (src/lib/courses/facilitating/applyWords.ts). */
export const facilitateApplyWords = () => loadTs("lib/courses/facilitating/applyWords.ts");
/** The free page's own part, under When you're free (src/features/applications/applyIntake/freeWords.ts). */
export const freeConfirmWords = () => loadTs("features/applications/applyIntake/freeWords.ts");
/** An intake's People list: its words, its filters and its pills (src/lib/applications/people/intakeListView.ts). */
export const peopleListWords = () => loadTs("lib/applications/people/intakeListView.ts");
/** A person's panel on People: its words and its heading's id (src/lib/courses/personPage/panel.ts). */
export const panelWords = () => loadTs("lib/courses/personPage/panel.ts");
/** The roles given and taken from People, and what each says once done (src/lib/applications/people/roleActionWords.ts). */
export const roleActionWords = () => loadTs("lib/applications/people/roleActionWords.ts");
/** Add somebody's role words, which People's question about making a lead says (src/lib/applications/intakes/byHand/roleWords.ts). */
export const roleWords = () => loadTs("lib/applications/intakes/byHand/roleWords.ts");
/** The team's notes about a person (src/lib/memberNotes/words.ts). */
export const notesWords = () => loadTs("lib/memberNotes/words.ts");
/** Inviting somebody to facilitate: the email, the dialog, the invited list and the person's page (src/lib/courses/facilitating/invitationWords.ts). */
export const invitationWords = () => loadTs("lib/courses/facilitating/invitationWords.ts");
/** An invitation's days as the site writes them, a London day with its weekday (src/lib/courses/facilitating/invitation.ts). */
export const invitationDays = () => loadTs("lib/courses/facilitating/invitation.ts");
/** Reading and deciding an application to facilitate, and its two emails (src/lib/courses/facilitating/decideWords.ts). */
export const facilitatorDecideWords = () => loadTs("lib/courses/facilitating/decideWords.ts");
/** The week's codec, to write a saved week as the site stores one (src/lib/admissions/availability.ts). */
export const availabilityCodec = () => loadTs("lib/admissions/availability.ts");
/** A person's saved week and its grid (src/lib/applications/availability/model.ts). */
export const availabilityModel = () => loadTs("lib/applications/availability/model.ts");
/** The id an address is kept under on the suppression list, as the one mail door reads it (src/lib/firestore/emailDocId.ts). */
export const emailDocIds = () => loadTs("lib/firestore/emailDocId.ts");
