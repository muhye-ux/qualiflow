import Link from "next/link";
import type { ReactNode } from "react";

export function AuthShell({ title, subtitle, children, footer }: {
  title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <Link href="/" className="mb-6 flex items-center gap-2.5 text-lg font-semibold text-navy-900">
        <span className="grid size-8 place-items-center rounded-lg bg-brand-500 text-sm font-bold text-white">Q</span>
        QualiFlow
      </Link>
      <div className="w-full max-w-[420px] rounded-card border border-gray-200 bg-white p-6 shadow-xs sm:p-8">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-gray-500">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>
      {footer && <div className="mt-4 text-sm text-gray-500">{footer}</div>}
    </main>
  );
}
