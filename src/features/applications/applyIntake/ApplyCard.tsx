import type { ReactNode } from "react";
import Link from "next/link";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import form from "@/features/applications/apply/form.module.css";

/**
 * The card a person meets instead of the form: signed out, no profile yet, a
 * rejected account, an intake that is not taking applications, an
 * application already sent. One plain sentence or two, and where to go next.
 * A Server Component with no state; it takes fields only.
 */
export default function ApplyCard({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: { href: string; label: string; primary?: boolean }[];
}) {
  return (
    <ApplicationsRoot className={`${form.tokens} ${form.root}`}>
      <div className={form.shell}>
        <div className={form.stateCard}>
          <h1 className={form.stateTitle}>{title}</h1>
          {children}
          {actions && actions.length > 0 ? (
            <div className={form.stateActions}>
              {actions.map((action) => (
                <Link key={action.href + action.label} href={action.href} className={form.ghost}>
                  {action.label}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </ApplicationsRoot>
  );
}

export const Body = ({ children }: { children: ReactNode }) => <p className={form.stateBody}>{children}</p>;
