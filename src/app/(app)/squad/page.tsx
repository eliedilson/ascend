import { Users } from "lucide-react";
import type { Metadata } from "next";
import { ComingPhase } from "@/components/coming-phase";

export const metadata: Metadata = { title: "Squad" };

export default function SquadPage() {
  return (
    <ComingPhase
      eyebrow="Community"
      title="Squad"
      icon={Users}
      phase={3}
      summary="Private groups of 3 to 15 friends who hold each other accountable."
      points={["Invite links, feed and chat", "Peer verification of challenges", "Accountability partners", "Squad missions and leaderboard"]}
    />
  );
}
