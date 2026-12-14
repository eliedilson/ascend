import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { getSession } from "@/lib/data";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profile & Settings" };

export default async function ProfilePage() {
  const { profile, user } = await getSession();

  return (
    <div className="rise-in max-w-3xl">
      <PageHeader eyebrow="Profile & Settings" title={profile.display_name || `@${profile.username}`} description={user.email ?? undefined} />

      <ProfileForm profile={profile} />

      <Card className="mt-4">
        <CardHeader eyebrow="Onboarding" title="Your answers" />
        <p className="text-sm text-ink-muted">
          Life changes. Revisit your onboarding answers any time — ASCEND AI will draft an updated mission and a fresh
          set of challenges for you to review. Your earned scores and XP are never reset.
        </p>
        <Link href="/onboarding" className={buttonClass("secondary", "sm", "mt-4")}>
          Revisit onboarding
        </Link>
      </Card>

      <Card className="mt-4">
        <CardHeader eyebrow="Account" title="Session" />
        <form action="/auth/signout" method="post">
          <button type="submit" className={buttonClass("danger", "sm")}>
            Sign out
          </button>
        </form>
      </Card>
    </div>
  );
}
