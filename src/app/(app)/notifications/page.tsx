import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { getNotifications } from "@/lib/coach-data";
import { NotificationList } from "./notification-list";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const notifications = await getNotifications();
  return (
    <div className="rise-in max-w-2xl">
      <PageHeader
        eyebrow="Notifications"
        title="What needs your attention"
        action={
          <Link href="/profile#notifications" className="text-sm text-ink-muted hover:text-ink">
            Notification settings
          </Link>
        }
      />
      <NotificationList notifications={notifications} />
    </div>
  );
}
