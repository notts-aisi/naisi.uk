"use client";

import { useCallback, useRef, useState } from "react";
import type { PreviewEmail } from "@/lib/courses/getReady/preview";
import { EMAIL_FIELD, THE_EMAIL } from "@/lib/courses/getReady/words";
import styles from "./PublishGroups.module.css";

/**
 * ONE EMAIL OF PUBLISH, AS ITS PERSON WILL GET IT: who it is from, where
 * replies go, who it is to and its subject, over the email itself as the
 * mail door draws it (the preview route's `html`), in a frame that runs no
 * script. Publish's own page draws each kind's first email with it, and an
 * intake's "Send groups" dialog draws the first person's.
 */

/** A frame that grows to the email inside it, which runs no script. */
export function EmailFrame({ email }: { email: PreviewEmail }) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  const fit = useCallback(() => {
    const doc = frame.current?.contentDocument;
    const tall = doc?.documentElement?.scrollHeight ?? 0;
    if (tall > 0) setHeight(tall);
  }, []);
  return (
    <iframe
      ref={frame}
      srcDoc={email.html}
      title={`${THE_EMAIL}: ${email.subject}`}
      className={styles.frame}
      style={height ? { height: `${height}px` } : undefined}
      sandbox="allow-same-origin"
      onLoad={fit}
    />
  );
}

export function Letter({ email, label }: { email: PreviewEmail; label: string }) {
  return (
    <div className={styles.emailSideItem}>
      <h3 className={styles.eyebrow}>{label}</h3>
      <div className={styles.letter}>
        <dl className={styles.envelope}>
          <div className={styles.envelopeRow}>
            <dt>{EMAIL_FIELD.from}</dt>
            <dd>{email.from}</dd>
          </div>
          {email.replyTo ? (
            <div className={styles.envelopeRow}>
              <dt>{EMAIL_FIELD.replyTo}</dt>
              <dd>{email.replyTo}</dd>
            </div>
          ) : null}
          <div className={styles.envelopeRow}>
            <dt>{EMAIL_FIELD.to}</dt>
            <dd>{email.to}</dd>
          </div>
          <div className={styles.envelopeRow}>
            <dt>{EMAIL_FIELD.subject}</dt>
            <dd className={styles.subject}>{email.subject}</dd>
          </div>
        </dl>
        <EmailFrame email={email} />
      </div>
    </div>
  );
}
