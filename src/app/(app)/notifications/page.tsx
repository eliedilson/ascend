import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { getNotifications } from "@/lib/coach-data";
import { getT } from "@/lib/i18n/server";
import { getPendingReviews } from "@/lib/squad-data";
import { NotificationList } from "./notification-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Notifications") };
}

export default async function NotificationsPage() {
  const [notifications, pending] = await Promise.all([getNotifications(), getPendingReviews()]);
  const t = await getT();
  return (
    <div className="max-w-2xl">
      <PageHeader
        eyebrow={t("Notifications")}
        title={t("What needs your attention")}
        action={
          <Link href="/profile#notifications" className="text-sm text-ink-muted hover:text-ink">
            {t("Notification settings")}
          </Link>
        }
      />
      <NotificationList notifications={notifications} reviews={pending.reviews} media={pending.media} />
    </div>
  );
}
