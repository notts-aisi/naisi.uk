import { YOUR_SESSION } from "@/lib/courses/placeNoGroup/words";
import weekly from "./weekly/weekly.module.css";

/**
 * "YOUR SESSION" FOR SOMEBODY WITH A PLACE AND NO GROUP YET: where the
 * session card goes, on the course's home and on the right of a week's page.
 * Its heading and the one sentence the overview worded for them
 * (`yourSessionLine`, handed in as `line`), and nothing else: no day, time,
 * room, group or name. Drawn as the programme page's own cards are.
 */
export default function YourSessionCard({ line, className }: { line: string; className?: string }) {
  return (
    <section className={[weekly.card, className ?? ""].filter(Boolean).join(" ")}>
      <h2 className={weekly.cardTitle}>{YOUR_SESSION}</h2>
      <p className={weekly.cardLine}>{line}</p>
    </section>
  );
}
