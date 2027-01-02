/**
 * THE DOORS A MESSAGE LEAVES THROUGH, in one place.
 *
 * Two guards ask different questions of the same set:
 * `tests/notification-classification.test.mjs` asks which notification class
 * each send belongs to, and `tests/send-recipient-scope.test.mjs` asks who each
 * send may reach. A list a scanner keys off is not a list to keep two of, so
 * both read this one.
 *
 * The classification guard checks this set against the tree in both
 * directions: an exported wrapper with callers that nobody added here fails
 * there. So this file is the shared source and that check is what keeps it
 * honest for both readers.
 */
export const SEND_DOOR_NAMES = [
  // Primitives.
  "sendEmail",
  "sendNotice",
  "sendNoticePush",
  "mirrorTaskEmailToPush",
  "mirrorCourseDecisionToPush",
  "sendPushToUid",
  "sendUnloggedText",
  // Named wrappers.
  "sendRsvpEmail",
  "sendCollaboratorEmail",
  "sendCourseApplicationEmail",
  "sendCourseDroppedOutEmail",
  "notifyWorksheetEvent",
  "sendAdmissionEmail",
  "sendWorksheetDueSoonEmail",
  "sendCourseGroupEmail",
  "sendCourseRunEmail",
  "sendEventAnnouncement",
  "sendAnnouncementToRecipient",
  "sendPushToRowAudience",
  "sendDecisionEmail",
  "sendRegisterReminderEmail",
  "sendNextWeekEmail",
  "sendTeamEmails",
  "sendTeamEmailTest",
  "sendAskTest",
  "sendCertificates",
  "sendCertificateTest",
  "sendFeedbackBatch",
  "sendFeedbackTest",
  "sendFreeReminders",
  "sendSurveyAfter",
  "sendFacilitatorReminder",
  "sendCheckInReminder",
  "sendGroupChangeNotice",
  "sendCoverGivenEmail",
  "sendHandReminders",
  "sendExcusedEmail",
  "sendJoiningOnlineEmail",
  "sendMoveEmail",
  "sendVisitEmail",
  "sendTakenOffEmail",
  "sendTeamReplyEmail",
  "sendIntakeConfirmation",
  "sendIntakeConfirmationTest",
  "sendIntakeOutcome",
  "sendIntakeOutcomeTest",
  "sendSecondPlaceMessage",
  "sendGroupReminder",
  "sendIntakeStageEmail",
  "sendIntakeStageTest",
  "sendFreeAsks",
  "sendFreeAskTest",
  "sendElsewhereTest",
  "sendAddedEmail",
  "sendJoinLink",
  "sendByHandTest",
  "sendAvailabilityAsk",
  "sendFacilitatorAddedTest",
  "sendMissedWeekEmail",
  "sendAskEmail",
  "sendInvitationEmail",
  "sendInvitationTest",
  "sendFacilitatorDecisionEmail",
  "sendFacilitatorDecisionTest",
  "sendCoFacilitatorAnswerEmail",
  "sendPutBackEmail",
];

/** Any of the doors, as a call. */
export const SEND_DOOR_CALL = new RegExp(`\\b(?:${SEND_DOOR_NAMES.join("|")})\\s*\\(`);
