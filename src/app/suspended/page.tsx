import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { buttonClass } from "@/components/ui/button";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Account suspended — ASCEND") };
}

export default async function SuspendedPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("suspended_at, suspended_reason").eq("id", user.id).single();
  if (!profile?.suspended_at) redirect("/dashboard");
  const t = await getT();

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <Logo />
      <h1 className="mt-10 text-2xl font-semibold tracking-tight text-ink">{t("Your account is suspended")}</h1>
      <p className="mt-3 text-ink-muted">
        {t("An ASCEND admin has suspended this account, so you cannot use ASCEND for now. Your progress has not been deleted.")}
      </p>
      {profile.suspended_reason ? (
        <div className="mt-6 rounded-[14px] border border-line bg-surface p-5">
          <p className="eyebrow">{t("Reason given")}</p>
          <p className="mt-2 text-ink">{profile.suspended_reason}</p>
        </div>
      ) : null}
      <p className="mt-6 text-sm text-ink-faint">{t("If you think this is a mistake, reply to the team that runs this ASCEND community.")}</p>
      <form action="/auth/signout" method="post" className="mt-8">
        <button type="submit" className={buttonClass("secondary", "md", "w-full")}>
          {t("Sign out")}
        </button>
      </form>
    </main>
  );
}
