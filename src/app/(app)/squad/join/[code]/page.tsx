import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getSession } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { getSquad } from "@/lib/squad-data";
import { JoinButton } from "./join-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Join a squad") };
}

export default async function JoinSquadPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const [{ supabase }, current, t] = await Promise.all([getSession(), getSquad(), getT()]);
  const valid = /^[a-f0-9]{16}$/i.test(code);
  const { data } = valid ? await supabase.rpc("squad_invite_preview", { p_code: code.toLowerCase() }) : { data: null };
  const preview = data as { name: string; description: string; members: number; full: boolean } | null;

  return (
    <div className="rise-in max-w-xl">
      <PageHeader eyebrow={t("Squad invite")} title={preview ? t("Join {name}", { name: preview.name }) : t("This invite isn’t valid")} />
      <Card>
        {!preview ? (
          <>
            <p className="text-sm text-ink-muted">{t("The link may have been replaced by the squad’s admin. Ask your friend for a new one.")}</p>
            <Link href="/squad" className={buttonClass("secondary", "sm", "mt-4")}>
              {t("Go to Squad")}
            </Link>
          </>
        ) : current ? (
          <>
            <p className="text-sm text-ink-muted">
              {current.squad.invite_code === code.toLowerCase() ? t("You’re already a member of this squad.") : t("You’re already in {name}. You can be in one squad at a time — leave it first if you want to join this one.", { name: current.squad.name })}
            </p>
            <Link href="/squad" className={buttonClass("secondary", "sm", "mt-4")}>
              {t("Go to my squad")}
            </Link>
          </>
        ) : (
          <>
            {preview.description ? <p className="leading-relaxed text-ink-muted">{preview.description}</p> : null}
            <p className="mt-2 font-mono text-sm text-ink-faint">
              {t("{n} of 15 members", { n: preview.members })}
            </p>
            <p className="mt-4 text-sm text-ink-muted">{t("Members see your name, level and XP, what you post, and the challenges you choose to share. Private challenges and money amounts stay private.")}</p>
            {preview.full ? <p className="mt-4 text-sm text-warning">{t("This squad is full.")}</p> : <JoinButton code={code.toLowerCase()} />}
          </>
        )}
      </Card>
    </div>
  );
}
