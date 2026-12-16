"use client";

import { useT } from "@/lib/i18n/client";

export default function Loading() {
  const t = useT();
  return (
    <div role="status" aria-label={t("Loading")} className="animate-pulse space-y-4">
      <div className="h-8 w-56 rounded-[8px] bg-surface-2" />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="h-72 rounded-[14px] bg-surface lg:col-span-2" />
        <div className="h-72 rounded-[14px] bg-surface" />
      </div>
      <div className="h-48 rounded-[14px] bg-surface" />
    </div>
  );
}
