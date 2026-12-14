import { Mountain } from "lucide-react";
import type { Metadata } from "next";
import { ComingPhase } from "@/components/coming-phase";

export const metadata: Metadata = { title: "Dream Builder" };

export default function DreamsPage() {
  return (
    <ComingPhase
      eyebrow="Freedom"
      title="Dream Builder"
      icon={Mountain}
      phase={4}
      summary="Register your big dreams and get an honest roadmap for each one."
      points={["Feasibility and required skills", "Full cost, including ongoing costs", "Milestones at 25, 50, 75 and 100%", "Challenges linked to each milestone"]}
    />
  );
}
