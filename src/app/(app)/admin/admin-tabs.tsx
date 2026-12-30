"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const TABS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/analytics", label: "Analytics" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/payments", label: "Payments" },
  { href: "/admin/library", label: "Library" },
  { href: "/admin/squads", label: "Squads" },
  { href: "/admin/seasons", label: "Seasons" },
  { href: "/admin/programmes", label: "Programmes" },
  { href: "/admin/emails", label: "Emails" },
  { href: "/admin/feedback", label: "Feedback" },
  { href: "/admin/errors", label: "Errors" },
  { href: "/admin/system", label: "System" },
  { href: "/admin/launch", label: "Launch check" },
];

export function AdminTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin sections" className="tabs-scroll -mx-5 mt-3 overflow-x-auto px-5 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b border-line">
        {TABS.map(({ href, label }) => {
          const active = href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px flex h-11 items-center border-b-2 px-3 text-sm font-medium transition-colors",
                  active ? "border-primary text-ink" : "border-transparent text-ink-muted hover:text-ink",
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
