"use client";

import { LoadingLine } from "@/components/nav-progress";
import { useT } from "@/lib/i18n/client";

export default function Loading() {
  const t = useT();
  return (
    <div role="status" aria-label={t("Loading")} className="space-y-4" data-skeleton>
      <div className="skeleton h-8 w-56 rounded-[8px]" />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="skeleton h-72 rounded-[14px] lg:col-span-2" />
        <div className="skeleton h-72 rounded-[14px]" />
      </div>
      <div className="skeleton h-48 rounded-[14px]" />
      <LoadingLine />
    </div>
  );
}
