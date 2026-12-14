import { Bot } from "lucide-react";
import type { Metadata } from "next";
import { ComingPhase } from "@/components/coming-phase";

export const metadata: Metadata = { title: "ASCEND AI" };

export default function CoachPage() {
  return (
    <ComingPhase
      eyebrow="Coach"
      title="ASCEND AI"
      icon={Bot}
      phase={5}
      summary="A coach that knows your goals, challenges and history. Today ASCEND AI already builds your starter plan during onboarding."
      points={["Chat about what to focus on this week", "Weekly and monthly progress reports", "Challenge adjustments based on what you finish"]}
    />
  );
}
