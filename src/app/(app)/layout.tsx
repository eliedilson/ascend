import { OfflineSync } from "@/components/offline/offline-sync";
import { Globe, LibraryBig, Shield, Wallet } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { BottomTabs, SidebarNav } from "@/components/app-nav";
import { AutoSync } from "@/components/auto-sync";
import { Avatar } from "@/components/avatar";
import { Celebration } from "@/components/celebration";
import { Logo } from "@/components/logo";
import { NavProgress } from "@/components/nav-progress";
import { NotificationBell } from "@/components/notification-bell";
import { ThemeSwitch } from "@/components/theme-switch";
import { InstallBanner, PwaSetup } from "@/components/pwa";
import { getCelebration, refreshNotifications } from "@/lib/coach-data";
import { getLevels, getSession } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { syncIsDue } from "@/lib/integration-data";
import { dispatchPushes, pushConfigured } from "@/lib/push";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile, supabase } = await getSession();
  if (!profile.onboarding_completed_at) redirect("/onboarding");

  const [levels, unread, celebration, { data: isAdmin }, syncDue] = await Promise.all([
    getLevels(),
    refreshNotifications(),
    getCelebration(),
    supabase.rpc("is_platform_admin"),
    syncIsDue(),
  ]);
  const admin = isAdmin === true;
  const t = await getT();
  // Pushes are sent right after the page or action that created them, without delaying the response.
  if (pushConfigured()) after(() => dispatchPushes());
  const title = levels.find((l) => l.level === profile.level)?.title ?? "Explorer";
  const name = profile.display_name || profile.username;

  return (
    <div className="min-h-dvh lg:pl-64" data-app-shell="">
      <NavProgress />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[8px] focus:bg-primary-fill focus:px-3 focus:py-2 focus:text-sm focus:text-white">
        {t("Skip to content")}
      </a>

      <aside data-app-chrome="" className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-line bg-bg px-4 py-6 lg:flex">
        <Link href="/dashboard" className="px-2" aria-label={t("ASCEND · Mission Control")}>
          <Logo />
        </Link>
        <div className="mt-8 flex min-h-0 flex-1 flex-col">
          <SidebarNav admin={admin} />
        </div>
        <ThemeSwitch compact className="mb-2 self-start px-2" />
        <NotificationBell unread={unread} wide />
        <Link href="/profile" className="flex items-center gap-3 rounded-[10px] px-2 py-2 transition-colors hover:bg-surface-2">
          <Avatar url={profile.avatar_url} name={name} frame={profile.frame} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-ink">{name}</span>
            <span className="block truncate text-xs text-ink-faint">
              {t("Level {n}", { n: profile.level })} · {t(title)}
            </span>
          </span>
        </Link>
      </aside>

      <header data-app-chrome="" className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-bg/90 px-5 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] backdrop-blur-lg lg:hidden">
        <Link href="/dashboard" aria-label={t("ASCEND · Mission Control")}>
          <Logo />
        </Link>
        <div className="flex items-center gap-1 sm:gap-2">
          {admin ? (
            <Link href="/admin" aria-label={t("Admin")} className="flex size-9 items-center justify-center rounded-[10px] text-ink-muted hover:bg-surface-2 hover:text-ink">
              <Shield size={18} aria-hidden />
            </Link>
          ) : null}
          <Link href="/money" aria-label={t("Money")} data-money-link="" className="flex size-9 items-center justify-center rounded-[10px] text-ink-muted hover:bg-surface-2 hover:text-ink">
            <Wallet size={18} aria-hidden />
          </Link>
          <Link href="/library" aria-label={t("Library")} data-library-link="" className="flex size-9 items-center justify-center rounded-[10px] text-ink-muted hover:bg-surface-2 hover:text-ink">
            <LibraryBig size={18} aria-hidden />
          </Link>
          <Link href="/community" aria-label={t("Community")} className="flex size-9 items-center justify-center rounded-[10px] text-ink-muted hover:bg-surface-2 hover:text-ink">
            <Globe size={18} aria-hidden />
          </Link>
          <NotificationBell unread={unread} />
          <Link href="/profile" aria-label={t("Profile and settings")}>
            <Avatar url={profile.avatar_url} name={name} size={32} frame={profile.frame} />
          </Link>
        </div>
      </header>

      <OfflineSync userId={profile.id} />
      <main id="main" className="mx-auto w-full max-w-6xl px-5 pb-28 pt-6 sm:px-8 lg:pb-12 lg:pt-10">
        <InstallBanner />
        {children}
      </main>
      <PwaSetup />
      <BottomTabs />
      {syncDue ? <AutoSync /> : null}
      {celebration ? <Celebration key={`${celebration.level?.level ?? 0}-${celebration.badges.map((b) => b.id).join(",")}`} data={celebration} /> : null}
    </div>
  );
}
