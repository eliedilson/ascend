"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

/** Opens the browser's print window, where the page can also be saved as a PDF. */
export function PrintButton() {
  const t = useT();
  return (
    <Button variant="secondary" data-print="" data-print-hide="" onClick={() => window.print()}>
      <Printer size={16} aria-hidden />
      {t("Print or save as PDF")}
    </Button>
  );
}
