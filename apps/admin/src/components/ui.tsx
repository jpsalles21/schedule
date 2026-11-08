import type * as React from "react";

export function Heading({ title, text }: { title: string; text?: string }) {
  return (
    <header className="mb-6">
      <h1 className="text-2xl font-medium tracking-tight">{title}</h1>
      {text ? <p className="mt-2 text-sm leading-6 text-ink-2">{text}</p> : null}
    </header>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {hint ? <span className="text-xs leading-5 text-ink-3">{hint}</span> : null}
    </label>
  );
}

/** 16px text, so iOS doesn't zoom into the field. */
export function Input({ className = "", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      {...props}
      className={`h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base outline-none focus:border-ink ${className}`}
    />
  );
}

export function Button({ className = "", ...props }: React.ComponentProps<"button">) {
  return (
    <button
      {...props}
      className={`h-11 w-full cursor-pointer rounded-md bg-ink px-4 text-sm font-medium text-bg transition-opacity hover:opacity-85 disabled:cursor-default disabled:opacity-40 ${className}`}
    />
  );
}

export function ErrorMessage({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="text-sm leading-5 text-negative">
      {children}
    </p>
  );
}

export function Loading() {
  return (
    <p role="status" className="text-sm text-ink-3">
      Checking your session…
    </p>
  );
}

function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  return (
    <button
      type="button"
      className="cursor-pointer rounded px-2 py-1 text-xs font-medium hover:bg-line"
      onClick={() => void navigator.clipboard.writeText(value)}
    >
      {label}
    </button>
  );
}

export function CopyBox({ value }: { value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-md border border-line bg-surface-2 p-2 pl-3">
      <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink-2">
        {value}
      </code>
      <CopyButton value={value} />
    </div>
  );
}

export function RecoveryCodes({ codes }: { codes: string[] }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2 rounded-md border border-line bg-surface-2 p-4 font-mono text-sm tabular-nums">
        {codes.map((code) => (
          <span key={code}>{code}</span>
        ))}
      </div>
      <div className="mt-2 text-right">
        <CopyButton value={codes.join("\n")} label="Copy all" />
      </div>
    </>
  );
}
