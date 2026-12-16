import { Bell } from "lucide-react";
import Link from "next/link";
import { getT } from "@/lib/i18n/server";

export async function NotificationBell({ unread, wide = false }: { unread: number; wide?: boolean }) {
  const t = await getT();
  const label = unread ? t("Notifications, {n} unread", { n: unread }) : t("Notifications");
  const dot = unread ? (
    <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary-fill px-1 text-xs font-semibold tabular-nums text-white">{unread > 99 ? "99+" : unread}</span>
  ) : null;

  if (wide) {
    return (
      <Link href="/notifications" aria-label={label} className="mb-2 flex h-10 items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-2/60 hover:text-ink">
        <Bell size={17} aria-hidden />
        <span className="flex-1">{t("Notifications")}</span>
        {dot}
      </Link>
    );
  }
  return (
    <Link href="/notifications" aria-label={label} className="relative grid h-10 w-10 place-items-center rounded-full text-ink-muted hover:bg-surface-2 hover:text-ink">
      <Bell size={19} aria-hidden />
      {unread ? <span className="absolute right-0.5 top-0.5">{dot}</span> : null}
    </Link>
  );
}
