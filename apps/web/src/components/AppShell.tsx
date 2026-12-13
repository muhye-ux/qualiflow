"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { cn } from "@qualiflow/ui";
import { authClient } from "@/lib/auth-client";

type NavItem = { href: string; label: string; icon: ReactNode; soon?: boolean };

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-4 shrink-0 opacity-85" aria-hidden>
    <path d={d} />
  </svg>
);

const NAV: NavItem[] = [
  { href: "/app", label: "Dashboard", icon: icon("M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z") },
  { href: "/app/suppliers", label: "Suppliers", icon: icon("M3 21V8l9-5 9 5v13M9 21v-6h6v6"), soon: true },
  { href: "/app/incidents", label: "Incidents", icon: icon("M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"), soon: true },
  { href: "/app/scars", label: "SCARs", icon: icon("M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"), soon: true },
];
const ORG_NAV: NavItem[] = [
  { href: "/app/team", label: "Team", icon: icon("M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M19 8v6M22 11h-6") },
];

export function AppShell({ orgName, userName, userRole, children }: {
  orgName: string; userName: string; userRole: string; children: ReactNode;
}) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const initials = userName.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();

  const link = (item: NavItem) => {
    const active = item.href === "/app" ? path === "/app" : path.startsWith(item.href);
    if (item.soon) {
      return (
        <span key={item.href} className="flex cursor-default items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[#7f8fab]" title="Coming in a later milestone">
          {item.icon}{item.label}<span className="ml-auto rounded-full bg-white/10 px-1.5 text-[10px]">Soon</span>
        </span>
      );
    }
    return (
      <Link key={item.href} href={item.href} onClick={() => setOpen(false)}
        className={cn("flex items-center gap-2.5 rounded-md px-2.5 py-1.5", active ? "bg-navy-700 text-white" : "text-[#c9d4e8] hover:bg-navy-800 hover:text-white")}>
        {item.icon}{item.label}
      </Link>
    );
  };

  return (
    <div className="min-h-screen md:grid md:grid-cols-[232px_1fr]">
      <aside className={cn(
        "fixed inset-y-0 left-0 z-30 flex w-64 flex-col gap-1 bg-navy-900 px-3 py-4 text-sm text-[#c9d4e8] transition-transform md:sticky md:top-0 md:h-screen md:w-auto md:translate-x-0",
        open ? "translate-x-0" : "-translate-x-full",
      )}>
        <div className="flex items-center gap-2.5 px-2 pb-4 text-base font-semibold text-white">
          <span className="grid size-7 place-items-center rounded-md bg-brand-500 text-sm font-bold">Q</span>QualiFlow
        </div>
        <div className="mx-1 mb-3 truncate rounded-lg border border-white/10 px-2.5 py-2 text-[13px] font-semibold text-white">{orgName}</div>
        <nav className="flex flex-col gap-0.5">{NAV.map(link)}</nav>
        <div className="px-2.5 pt-4 pb-1 text-[11px] uppercase tracking-wider text-[#7f8fab]">Organization</div>
        <nav className="flex flex-col gap-0.5">{ORG_NAV.map(link)}</nav>
        <div className="flex-1" />
        <div className="flex items-center gap-2.5 border-t border-white/10 px-2 pt-3 text-[12.5px]">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#2a4573] text-[11px] font-semibold text-white">{initials}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold text-white">{userName}</div>
            <div className="truncate">{userRole}</div>
          </div>
          <button className="rounded px-1.5 py-1 text-xs hover:bg-navy-800 hover:text-white"
            onClick={async () => { await authClient.signOut(); router.push("/signin"); router.refresh(); }}>
            Sign out
          </button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-20 bg-navy-900/30 md:hidden" onClick={() => setOpen(false)} />}
      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-gray-200 bg-white px-4 md:hidden">
          <button aria-label="Open menu" onClick={() => setOpen(true)} className="rounded-md p-1.5 hover:bg-gray-100">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-5"><path d="M3 6h18M3 12h18M3 18h18" /></svg>
          </button>
          <span className="truncate font-semibold">{orgName}</span>
        </header>
        <main className="mx-auto w-full max-w-[1280px] p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
