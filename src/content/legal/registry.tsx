import type { ReactNode } from "react";
import type { PolicyKey } from "@/lib/legal/policies";
import TermsContentV1 from "./terms/v1";
import PrivacyContentV1 from "./privacy/v1";
import PrivacyContentV2 from "./privacy/v2";
import PrivacyContentV3 from "./privacy/v3";
import PrivacyContentV4 from "./privacy/v4";
import PrivacyContentV5 from "./privacy/v5";
import PrivacyContentV6 from "./privacy/v6";
import PrivacyContentV7 from "./privacy/v7";
import PrivacyContentV8 from "./privacy/v8";
import PrivacyContentV9 from "./privacy/v9";
import PrivacyContentV10 from "./privacy/v10";
import PrivacyContentV11 from "./privacy/v11";
import PrivacyContentV12 from "./privacy/v12";
import PrivacyContentV13 from "./privacy/v13";
import PrivacyContentV14 from "./privacy/v14";
import PrivacyContentV15 from "./privacy/v15";
import PrivacyContentV16 from "./privacy/v16";
import PrivacyContentV17 from "./privacy/v17";
import PrivacyContentV18 from "./privacy/v18";
import PrivacyContentV19 from "./privacy/v19";
import PrivacyContentV20 from "./privacy/v20";
import PrivacyContentV21 from "./privacy/v21";
import PrivacyContentV22 from "./privacy/v22";
import PrivacyContentV23 from "./privacy/v23";
import PrivacyContentV24 from "./privacy/v24";
import PrivacyContentV25 from "./privacy/v25";

/** A version's self-contained content component, with header slots. */
export type LegalContent = (props: {
  meta?: ReactNode;
  banner?: ReactNode;
}) => ReactNode;

/**
 * Maps each policy version to its frozen content component. Add a new file +
 * entry here when a policy changes (and prepend the version in POLICIES).
 */
export const LEGAL_CONTENT: Record<PolicyKey, Record<number, LegalContent>> = {
  terms: { 1: TermsContentV1 },
  privacy: {
    1: PrivacyContentV1,
    2: PrivacyContentV2,
    3: PrivacyContentV3,
    4: PrivacyContentV4,
    5: PrivacyContentV5,
    6: PrivacyContentV6,
    7: PrivacyContentV7,
    8: PrivacyContentV8,
    9: PrivacyContentV9,
    10: PrivacyContentV10,
    11: PrivacyContentV11,
    12: PrivacyContentV12,
    13: PrivacyContentV13,
    14: PrivacyContentV14,
    15: PrivacyContentV15,
    16: PrivacyContentV16,
    17: PrivacyContentV17,
    18: PrivacyContentV18,
    19: PrivacyContentV19,
    20: PrivacyContentV20,
    21: PrivacyContentV21,
    22: PrivacyContentV22,
    23: PrivacyContentV23,
    24: PrivacyContentV24,
    25: PrivacyContentV25,
  },
};
