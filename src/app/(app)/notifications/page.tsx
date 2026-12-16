import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { getNotifications } from "@/lib/coach-data";
import { getT } from "@/lib/i18n/server";
import { NotificationList } from "./notification-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Notifications") };
}

export default async function NotificationsPage() {
  const notifications = await getNotifications();
  const t = await getT();
  return (
    <div className="rise-in max-w-2xl">
      <PageHeader
        eyebrow={t("Notifications")}
        title={t("What needs your attention")}
        action={
          <Link href="/profile#notifications" className="text-sm text-ink-muted hover:text-ink">
            {t("Notification settings")}
          </Link>
        }
      />
      <NotificationList notifications={notifications} />
    </div>
  );
}
