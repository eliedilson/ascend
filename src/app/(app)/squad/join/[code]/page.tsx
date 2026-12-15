import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getSession } from "@/lib/data";
import { getSquad } from "@/lib/squad-data";
import { JoinButton } from "./join-button";

export const metadata: Metadata = { title: "Join a squad" };

export default async function JoinSquadPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const [{ supabase }, current] = await Promise.all([getSession(), getSquad()]);
  const valid = /^[a-f0-9]{16}$/i.test(code);
  const { data } = valid ? await supabase.rpc("squad_invite_preview", { p_code: code.toLowerCase() }) : { data: null };
  const preview = data as { name: string; description: string; members: number; full: boolean } | null;

  return (
    <div className="rise-in max-w-xl">
      <PageHeader eyebrow="Squad invite" title={preview ? `Join ${preview.name}` : "This invite isn’t valid"} />
      <Card>
        {!preview ? (
          <>
            <p className="text-sm text-ink-muted">The link may have been replaced by the squad’s admin. Ask your friend for a new one.</p>
            <Link href="/squad" className={buttonClass("secondary", "sm", "mt-4")}>
              Go to Squad
            </Link>
          </>
        ) : current ? (
          <>
            <p className="text-sm text-ink-muted">
              {current.squad.invite_code === code.toLowerCase() ? "You’re already a member of this squad." : `You’re already in ${current.squad.name}. You can be in one squad at a time — leave it first if you want to join this one.`}
            </p>
            <Link href="/squad" className={buttonClass("secondary", "sm", "mt-4")}>
              Go to my squad
            </Link>
          </>
        ) : (
          <>
            {preview.description ? <p className="leading-relaxed text-ink-muted">{preview.description}</p> : null}
            <p className="mt-2 font-mono text-sm text-ink-faint">
              {preview.members} of 15 members
            </p>
            <p className="mt-4 text-sm text-ink-muted">Members see your name, level and XP, what you post, and the challenges you choose to share. Private challenges and money amounts stay private.</p>
            {preview.full ? <p className="mt-4 text-sm text-warning">This squad is full.</p> : <JoinButton code={code.toLowerCase()} />}
          </>
        )}
      </Card>
    </div>
  );
}
