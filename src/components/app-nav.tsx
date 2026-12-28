"use client";

import { Compass, Globe, LayoutDashboard, LibraryBig, MessagesSquare, Mountain, Shield, Target, UserRound, Users, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CoachSidebarSlot } from "@/components/coach-sidebar-slot";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";

type Item = { href: string; label: string; short: string; icon: LucideIcon; mobile: boolean };

const ITEMS: Item[] = [
  { href: "/dashboard", label: "Mission Control", short: "Home", icon: LayoutDashboard, mobile: true },
  { href: "/challenges", label: "Challenges", short: "Challenges", icon: Target, mobile: true },
  { href: "/dreams", label: "Dream Builder", short: "Dreams", icon: Mountain, mobile: false },
  { href: "/money", label: "Money", short: "Money", icon: Wallet, mobile: false },
  { href: "/library", label: "Library", short: "Library", icon: LibraryBig, mobile: false },
  { href: "/coach", label: "ASCEND AI", short: "Coach", icon: MessagesSquare, mobile: true },
  { href: "/squad", label: "Squad", short: "Squad", icon: Users, mobile: true },
  { href: "/community", label: "Community", short: "Community", icon: Globe, mobile: false },
  { href: "/journey", label: "My Journey", short: "Journey", icon: Compass, mobile: true },
  { href: "/profile", label: "Profile & Settings", short: "Profile", icon: UserRound, mobile: false },
];

const ADMIN: Item = { href: "/admin", label: "Admin", short: "Admin", icon: Shield, mobile: false };

export function SidebarNav({ admin = false }: { admin?: boolean }) {
  const pathname = usePathname();
  const t = useT();
  return (
    <>
    <nav aria-label={t("Main")} className="flex shrink-0 flex-col gap-1">
      {(admin ? [...ITEMS, ADMIN] : ITEMS).map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-10 items-center gap-3 rounded-[10px] px-3 text-[15px] font-medium transition-colors",
              active ? "bg-surface-2 text-ink" : "text-ink-muted hover:bg-surface-2/60 hover:text-ink",
            )}
          >
            <Icon size={17} className={active ? "text-primary" : undefined} aria-hidden />
            {t(label)}
          </Link>
        );
      })}
    </nav>
    {/* The coach chat fills this with its conversation list (see coach-sidebar-slot.tsx). */}
    {pathname === "/coach" ? <CoachSidebarSlot /> : null}
    </>
  );
}

export function BottomTabs() {
  const pathname = usePathname();
  const t = useT();
  return (
    <nav
      aria-label={t("Main")}
      data-app-chrome=""
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {ITEMS.filter((i) => i.mobile).map(({ href, short, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors",
                  active ? "text-primary" : "text-ink-faint hover:text-ink",
                )}
              >
                <Icon size={20} aria-hidden />
                {t(short)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
