import type { ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

type Variant = "primary" | "secondary" | "danger" | "ghost";

const variants: Record<Variant, string> = {
  primary: "bg-brand-600 border-brand-600 text-white hover:bg-[#1a52b8]",
  secondary: "bg-white border-gray-200 text-gray-900 hover:bg-gray-50",
  danger: "bg-white border-gray-200 text-danger-600 hover:bg-danger-50",
  ghost: "bg-transparent border-transparent text-gray-700 hover:bg-gray-100",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

export function Button({ variant = "secondary", className, type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium whitespace-nowrap",
        "focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-50 disabled:pointer-events-none",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
