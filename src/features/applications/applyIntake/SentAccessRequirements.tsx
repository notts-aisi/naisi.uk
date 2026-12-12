"use client";

import AccessRequirementsBox from "@/features/applications/apply/AccessRequirementsBox";
import { useAccessRequirements } from "@/features/applications/apply/useAccessRequirements";
import { base } from "./client";

/**
 * The access-requirements box on a SENT application's own page. It stays
 * editable after sending: it is kept per term, apart from the application, so
 * what is typed here changes the term's private answer and never the
 * application, which stays as it was sent. It is the form's own box and hook,
 * pointed at the same route; there is no draft to save first.
 */
export default function SentAccessRequirements({ termId, intakeId }: { termId: string; intakeId: string }) {
  const access = useAccessRequirements({
    roundId: termId,
    endpoint: `${base(termId, intakeId)}/access-requirements`,
    enabled: true,
    saveDraftFirst: async () => true,
  });
  return <AccessRequirementsBox access={access} afterSending />;
}
