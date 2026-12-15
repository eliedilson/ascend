"use client";

import { RefreshCw, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function RoadmapButton({ dreamId, hasRoadmap }: { dreamId: string; hasRoadmap: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function build() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/dreams/${dreamId}/roadmap`, { method: "POST" });
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) setError(data?.error ?? "The roadmap could not be built. Try again.");
      else router.refresh();
    } catch {
      setError("The roadmap could not be built. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Button variant={hasRoadmap ? "secondary" : "primary"} size={hasRoadmap ? "sm" : "md"} onClick={build} disabled={busy}>
        {hasRoadmap ? <RefreshCw size={15} aria-hidden className={busy ? "animate-spin" : undefined} /> : <Sparkles size={16} aria-hidden />}
        {busy ? "Building… up to a minute" : hasRoadmap ? "Rebuild roadmap" : "Build my roadmap"}
      </Button>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
