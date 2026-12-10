"use client";

import type { ButtonHTMLAttributes, ComponentProps } from "react";
import Button from "@/components/ui/Button";
import { useHydrated } from "@/hooks/useHydrated";

/**
 * BUTTONS THAT CANNOT BE PRESSED BEFORE THE PAGE IS LIVE.
 *
 * A page drawn on the server puts its buttons on screen before React has taken it over, and a press in that window
 * reaches no handler: no request, no message, and nothing to say it did nothing. These two are the site's own button
 * and the plain one, each `disabled` in the server markup and until hydration (`useHydrated`, the same gate
 * `IntakeApply.tsx` and `OutcomeReply.tsx` use), and otherwise exactly what they wrap, `disabled` from the caller
 * included. `tests/hydrated-buttons.test.mjs` walks the application, course and testimonial screens and fails one
 * that draws a pressable button that is neither of these nor gated by `useHydrated` itself.
 */
export function HydratedButton({ disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const hydrated = useHydrated();
  return <button {...rest} disabled={!hydrated || disabled} />;
}

export function HydratedUiButton({ disabled, ...rest }: ComponentProps<typeof Button>) {
  const hydrated = useHydrated();
  return <Button {...rest} disabled={!hydrated || disabled} />;
}
