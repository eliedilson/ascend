"use client";

import { ChevronDown, Compass, Globe, Menu, LayoutDashboard, LibraryBig, MessageSquareText, MessagesSquare, Mountain, Shield, Target, Users, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CoachSidebarSlot } from "@/components/coach-sidebar-slot";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";

type Item = { href: string; label: string; short: string; icon: LucideIcon; mobile: boolean };

/** What most days need. Everything else sits under "More"; Profile & Settings is the name at the foot of the sidebar. */
const ITEMS: Item[] = [
  { href: "/dashboard", label: "Mission Control", short: "Home", icon: LayoutDashboard, mobile: true },
  { href: "/challenges", label: "Challenges", short: "Challenges", icon: Target, mobile: true },
  { href: "/coach", label: "ASCEND AI", short: "Coach", icon: MessagesSquare, mobile: true },
  { href: "/squad", label: "Squad", short: "Squad", icon: Users, mobile: true },
  { href: "/journey", label: "My Journey", short: "Journey", icon: Compass, mobile: true },
];

const MORE: Item[] = [
  { href: "/dreams", label: "Dream Builder", short: "Dreams", icon: Mountain, mobile: false },
  { href: "/money", label: "Money", short: "Money", icon: Wallet, mobile: false },
  { href: "/library", label: "Library", short: "Library", icon: LibraryBig, mobile: false },
  { href: "/community", label: "Community", short: "Community", icon: Globe, mobile: false },
  { href: "/feedback", label: "Send feedback", short: "Feedback", icon: MessageSquareText, mobile: false },
];

/** The feedback page is told which page the person came from, so the team knows what the words are about. */
const target = (href: string, pathname: string) => (href === "/feedback" && pathname !== "/feedback" ? `/feedback?from=${encodeURIComponent(pathname)}` : href);

const ADMIN: Item = { href: "/admin", label: "Admin", short: "Admin", icon: Shield, mobile: false };
const MORE_KEY = "ascend_nav_more";
const subscribe = (notify: () => void) => {
  window.addEventListener("ascend-nav-more", notify);
  return () => window.removeEventListener("ascend-nav-more", notify);
};
const wanted = () => {
  try {
    return window.localStorage.getItem(MORE_KEY) === "1";
  } catch {
    return false;
  }
};

export function SidebarNav({ admin = false }: { admin?: boolean }) {
  const pathname = usePathname();
  const t = useT();
  const more = admin ? [...MORE, ADMIN] : MORE;
  const on = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const kept = useSyncExternalStore(subscribe, wanted, () => false);
  // A page from "More" keeps the list open, so the current page is always in view.
  const open = kept || more.some((i) => on(i.href));
  const toggle = () => {
    try {
      window.localStorage.setItem(MORE_KEY, open ? "0" : "1");
    } catch {}
    window.dispatchEvent(new Event("ascend-nav-more"));
  };
  const link = ({ href, label, icon: Icon }: Item) => {
    const active = on(href);
    return (
      <Link
        key={href}
        href={target(href, pathname)}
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
  };
  return (
    <>
    <nav aria-label={t("Main")} className="flex shrink-0 flex-col gap-1">
      {ITEMS.map(link)}
      <button
        type="button"
        aria-expanded={open}
        aria-controls="nav-more"
        onClick={toggle}
        className="mt-2 flex h-10 items-center gap-3 rounded-[10px] px-3 text-[15px] font-medium text-ink-muted transition-colors hover:bg-surface-2/60 hover:text-ink"
        data-nav-more
      >
        <ChevronDown size={17} className={cn("transition-transform", open ? "rotate-180" : undefined)} aria-hidden />
        {t("More")}
      </button>
      <div id="nav-more" className="flex flex-col gap-1" hidden={!open}>
        {more.map(link)}
      </div>
    </nav>
    {/* The coach chat fills this with its conversation list (see coach-sidebar-slot.tsx). */}
    {pathname === "/coach" ? <CoachSidebarSlot /> : null}
    </>
  );
}

/** The phone's top bar: one button that opens the places the bottom tabs do not hold. */
export function MobileMore({ admin = false }: { admin?: boolean }) {
  const pathname = usePathname();
  const t = useT();
  const [openAt, setOpenAt] = useState<string | null>(null);
  // Opening is remembered with the page it happened on, so moving to another page closes the list.
  const open = openAt === pathname;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpenAt(null);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const items = admin ? [...MORE, ADMIN] : MORE;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={t("More")}
        aria-expanded={open}
        aria-controls="mobile-more"
        onClick={() => setOpenAt(open ? null : pathname)}
        className="flex size-9 items-center justify-center rounded-[10px] text-ink-muted hover:bg-surface-2 hover:text-ink"
        data-mobile-more
      >
        <Menu size={19} aria-hidden />
      </button>
      {open ? (
        <nav id="mobile-more" aria-label={t("More")} className="absolute right-0 top-11 z-40 w-56 rounded-[12px] border border-line-strong bg-surface p-1.5 shadow-lg">
          {items.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={target(href, pathname)}
                aria-current={active ? "page" : undefined}
                onClick={() => setOpenAt(null)}
                className={cn("flex h-11 items-center gap-3 rounded-[8px] px-3 text-[15px] font-medium", active ? "bg-surface-2 text-ink" : "text-ink-muted hover:bg-surface-2/60 hover:text-ink")}
              >
                <Icon size={17} className={active ? "text-primary" : undefined} aria-hidden />
                {t(label)}
              </Link>
            );
          })}
        </nav>
      ) : null}
    </div>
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
