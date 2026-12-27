import type {
  ComponentPropsWithRef,
  InputHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
  ReactNode,
} from "react";
import styles from "./Input.module.css";

type FieldProps = {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  id: string;
};

export function Field({
  label,
  hint,
  error,
  id,
  children,
}: FieldProps & { children: ReactNode }) {
  return (
    <div className={styles.field}>
      {label && (
        <label htmlFor={id} className={styles.label}>
          {label}
        </label>
      )}
      {children}
      {error ? (
        <p className={styles.error}>{error}</p>
      ) : hint ? (
        <p className={styles.hint}>{hint}</p>
      ) : null}
    </div>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${styles.control} ${props.className ?? ""}`} />;
}

/**
 * A SEARCH BOX: the kit's field, drawn `type="search"`, with a magnifier
 * inside its leading edge. `label` names it for a screen reader and is its
 * placeholder unless one is given; `className` is the box it sits in, for the
 * caller's layout. Every other prop, a `ref` among them, is the field's own.
 */
export function SearchInput({
  label,
  className,
  placeholder,
  ...props
}: Omit<ComponentPropsWithRef<"input">, "type"> & { label: string }) {
  return (
    <label className={[styles.searchBox, className ?? ""].filter(Boolean).join(" ")}>
      <span className={styles.srOnly}>{label}</span>
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={styles.searchIcon}
      >
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16l4 4" />
      </svg>
      <input {...props} type="search" placeholder={placeholder ?? label} className={`${styles.control} ${styles.search}`} />
    </label>
  );
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={`${styles.control} ${styles.textarea} ${props.className ?? ""}`}
    />
  );
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`${styles.control} ${styles.select} ${props.className ?? ""}`}
    />
  );
}
