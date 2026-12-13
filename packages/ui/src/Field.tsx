import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { cn } from "./cn";

const control =
  "w-full rounded-lg border border-gray-200 bg-white px-2.5 text-sm text-gray-900 placeholder:text-gray-400 " +
  "focus:border-brand-500 focus:outline-2 focus:outline-[#bcd3fb] disabled:bg-gray-50 disabled:text-gray-500 " +
  "aria-[invalid=true]:border-danger-600";

export function Field({ label, htmlFor, hint, error, required, children }: {
  label: string; htmlFor: string; hint?: ReactNode; error?: string; required?: boolean; children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-gray-700">
        {label}
        {required && <span className="text-danger-600"> *</span>}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="mt-1 text-xs text-danger-600">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-gray-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, "h-9", className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(control, "h-9", className)} {...props}>{children}</select>;
}

export function Alert({ tone = "red", children }: { tone?: "red" | "green" | "blue" | "amber"; children: ReactNode }) {
  const tones = {
    red: "border-red-200 bg-danger-50 text-danger-600",
    green: "border-green-200 bg-success-50 text-success-600",
    blue: "border-blue-200 bg-brand-50 text-brand-600",
    amber: "border-amber-200 bg-warning-50 text-warning-600",
  };
  return <div role={tone === "red" ? "alert" : "status"} className={cn("rounded-lg border px-3 py-2 text-sm", tones[tone])}>{children}</div>;
}
