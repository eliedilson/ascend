"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { reportClientError } from "@/lib/report-client-error";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  // Server errors carry a digest and were already recorded on the server.
  useEffect(() => {
    if (!error.digest) reportClientError(error);
  }, [error]);
  return (
    <div className="mx-auto max-w-md py-20 text-center" role="alert">
      <p className="eyebrow">{t("Something went wrong")}</p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink">{t("This page couldn’t load.")}</h1>
      <p className="mt-2 text-sm text-ink-muted">
        {error.digest ? t("The problem has been logged. ") : ""}
        {t("Try again — if it keeps happening, check your connection.")}
      </p>
      <Button className="mt-6" onClick={reset}>
        {t("Try again")}
      </Button>
    </div>
  );
}
