"use client";

import { useState } from "react";
import { HydratedButton } from "@/components/ui/Hydrated";
import type { PreviewView } from "@/lib/applications/intakes/decide/read";
import { OFFER_DIALOG } from "@/lib/applications/intakes/decide/model";
import styles from "./decide.module.css";
import review from "./intakeReview.module.css";

/**
 * AN OUTCOME EMAIL AS A DECIDER READS IT: what the server drew for one person
 * (`PreviewView`), every word from the email's own words module, with no
 * address in it. A place's promise is drawn with its day in bold, then the day
 * to answer by in bold, and its two choices as the labels the email's buttons
 * carry: here they are words, not links, because nothing a decider presses
 * here may answer for the person.
 *
 * `clipped` shows the subject and the first lines with "Read all of it",
 * which opens the rest in place, as the offer's confirm draws it.
 */
export default function OutcomeEmailBox({ email, heading, clipped = false }: { email: PreviewView; heading?: string; clipped?: boolean }) {
  const [open, setOpen] = useState(!clipped);
  const offer = email.offer;
  return (
    <div className={styles.previewBox} aria-label={heading ?? email.subject}>
      {heading || clipped ? (
        <div className={styles.between}>
          {heading ? <span className={styles.eyebrow}>{heading}</span> : <span />}
          {clipped && !open ? (
            <HydratedButton type="button" className={styles.textButton} onClick={() => setOpen(true)}>
              {OFFER_DIALOG.readAll}
            </HydratedButton>
          ) : null}
        </div>
      ) : null}
      <strong>{email.subject}</strong>
      {email.greeting ? <span>{email.greeting}</span> : null}
      <span>{email.first}</span>
      {offer?.promise ? (
        <span>
          {offer.promise.before}
          <strong>{offer.promise.day}</strong>
          {offer.promise.after}
        </span>
      ) : null}
      {offer?.box
        ? offer.box.map((line, at) => (at === 0 ? <strong key={at}>{line}</strong> : <span key={at}>{line}</span>))
        : null}
      {open ? (
        <>
          {email.paragraphs.map((text, at) => (
            <span key={at}>{text}</span>
          ))}
          {offer?.answerBy ? <strong>{offer.answerBy}</strong> : null}
          {offer ? (
            <span className={styles.choiceWords}>
              {offer.choices.map((choice) => (
                <span key={choice} className={review.pill}>
                  {choice}
                </span>
              ))}
            </span>
          ) : null}
          {email.button ? <span className={review.pill}>{email.button.label}</span> : null}
          {email.signOff ? <span>{email.signOff}</span> : null}
        </>
      ) : null}
    </div>
  );
}
