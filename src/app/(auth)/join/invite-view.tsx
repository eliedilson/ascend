import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { PillarChip } from "@/components/pillar";
import { buttonClass } from "@/components/ui/button";
import { getT } from "@/lib/i18n/server";
import { isPillar } from "@/lib/pillars";
import { daysLabel } from "@/lib/plan";
import { createClient } from "@/lib/supabase/server";
import { AcceptInvite } from "./accept-invite";

type Preview = {
  squad: { id: string; name: string; description: string; members: number; full: boolean; verified_week: number } | null;
  inviter: { id: string; name: string; avatar_url: string | null; level: number } | null;
  challenge: { title: string; description: string; source: string; pillars: string[]; difficulty: number; target_value: number; unit: string; duration_days: number } | null;
};

/**
 * What an invite link opens, for anyone: the squad, who sent the link and, for a challenge link,
 * the challenge. Someone signed in can take it here; anyone else is one sign-up away, and the
 * link follows them through it.
 */
export async function InviteView({ code, by, token }: { code?: string; by?: string; token?: string }) {
  const t = await getT();
  const supabase = await createClient();
  const [{ data: auth }, { data }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.rpc("invite_preview", { p_code: code ?? null, p_by: by ?? null, p_token: token ?? null }),
  ]);
  const preview = (data ?? null) as Preview | null;
  const user = auth.user;
  const path = token ? `/join/challenge/${token}` : `/join/${code}${by ? `?by=${by}` : ""}`;

  if (!preview) {
    return (
      <div className="rounded-[14px] border border-line bg-surface p-6" data-invite-page="invalid">
        <h1 className="text-xl font-semibold tracking-tight text-ink">{t("This invite isn’t valid")}</h1>
        <p className="mt-2 text-sm text-ink-muted">{t("The link may have been replaced by the squad’s admin. Ask your friend for a new one.")}</p>
        <Link href={user ? "/dashboard" : "/"} className={buttonClass("secondary", "sm", "mt-4")}>
          {user ? t("Go to Mission Control") : t("See what ASCEND is")}
        </Link>
      </div>
    );
  }

  const { squad, inviter, challenge } = preview;
  let mine: { squad_id: string | null; onboarded: boolean; name: string } | null = null;
  if (user) {
    const [{ data: profile }, { data: member }] = await Promise.all([
      supabase.from("profiles").select("display_name, onboarding_completed_at").eq("id", user.id).maybeSingle(),
      supabase.from("squad_members").select("squad_id").eq("user_id", user.id).maybeSingle(),
    ]);
    mine = { squad_id: member?.squad_id ?? null, onboarded: Boolean(profile?.onboarding_completed_at), name: profile?.display_name ?? "" };
  }
  const own = Boolean(user && inviter && inviter.id === user.id);
  const alreadyIn = Boolean(mine && squad && mine.squad_id === squad.id);
  const inAnother = Boolean(mine?.squad_id && squad && mine.squad_id !== squad.id);
  // A squad link has nothing left to give someone who is already in a squad; a challenge link still has the challenge.
  const nothingToTake = own || (!challenge && (alreadyIn || inAnother || Boolean(squad?.full)));
  const title = challenge ? (challenge.source === "template" ? t(challenge.title) : challenge.title) : null;
  const unit = challenge ? (challenge.source === "template" ? t(challenge.unit) : challenge.unit) : "";

  return (
    <div className="rounded-[14px] border border-line bg-surface p-6" data-invite-page={challenge ? "challenge" : "squad"}>
      {inviter ? (
        <div className="mb-5 flex items-center gap-3" data-invite-from>
          <Avatar url={inviter.avatar_url} name={inviter.name} size={44} />
          <p className="min-w-0 text-sm text-ink-muted">
            <span className="block truncate font-medium text-ink">{inviter.name}</span>
            {challenge ? t("invites you to do this together") : t("invites you to their squad")}
          </p>
        </div>
      ) : null}

      {challenge ? (
        <>
          <p className="eyebrow">{t("A challenge to do together")}</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">{title}</h1>
          <p className="mt-2 text-sm text-ink-muted" data-invite-challenge>
            {t.num(Number(challenge.target_value))} {unit} · {daysLabel(challenge.duration_days, t)}
          </p>
          {challenge.description ? <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-muted">{challenge.source === "template" ? t(challenge.description) : challenge.description}</p> : null}
          <div className="mt-3 flex flex-wrap gap-2">
            {challenge.pillars.filter(isPillar).map((p) => (
              <PillarChip key={p} pillar={p} />
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="eyebrow">{t("Squad invite")}</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">{t("Join {name}", { name: squad!.name })}</h1>
          {squad!.description ? <p className="mt-2 text-sm leading-relaxed text-ink-muted">{squad!.description}</p> : null}
        </>
      )}

      {squad ? (
        <dl className="mt-5 grid grid-cols-2 gap-2" data-invite-squad>
          <div className="rounded-[10px] bg-surface-2/60 p-3">
            <dt className="text-xs text-ink-faint">{challenge ? t("Their squad, {name}", { name: squad.name }) : t("Members")}</dt>
            <dd className="mt-0.5 text-sm font-medium tabular-nums text-ink">{t("{n} of 15 members", { n: squad.members })}</dd>
          </div>
          <div className="rounded-[10px] bg-surface-2/60 p-3">
            <dt className="text-xs text-ink-faint">{t("This week")}</dt>
            <dd className="mt-0.5 text-sm font-medium tabular-nums text-ink">{t.n(squad.verified_week, "{n} challenge verified", "{n} challenges verified", { n: String(squad.verified_week) })}</dd>
          </div>
        </dl>
      ) : null}

      <p className="mt-5 text-sm leading-relaxed text-ink-muted">
        {t("ASCEND is where you set real-life challenges, prove you did them and grow with a few people who hold you to it. Squad mates see your name, level and what you choose to share. Private challenges and money amounts stay private.")}
      </p>

      <div className="mt-6" data-invite-action>
        {!user ? (
          <div className="space-y-3">
            <Link href="/signup" className={buttonClass("primary", "md", "w-full justify-center")} data-invite-signup>
              {challenge ? t("Create an account and start") : t("Create an account and join")}
            </Link>
            <Link href={`/login?next=${encodeURIComponent(path)}`} className={buttonClass("secondary", "md", "w-full justify-center")} data-invite-login>
              {t("I already have an account")}
            </Link>
            <p className="text-center text-xs text-ink-faint">{t("It takes a few seconds. The invite waits for you.")}</p>
          </div>
        ) : nothingToTake ? (
          <div className="space-y-3" data-invite-nothing>
            <p className="text-sm text-ink-muted">
              {own
                ? t("This is your own invite link. Send it to the person you have in mind.")
                : alreadyIn
                  ? t("You’re already a member of this squad.")
                  : inAnother
                    ? t("You’re already in a squad. You can be in one squad at a time. Leave it first if you want to join this one.")
                    : t("This squad is full.")}
            </p>
            <Link href={own || !alreadyIn ? "/dashboard" : "/squad"} className={buttonClass("secondary", "sm")}>
              {alreadyIn && !own ? t("Go to my squad") : t("Go to Mission Control")}
            </Link>
          </div>
        ) : (
          <AcceptInvite
            code={code}
            by={by}
            token={token}
            askName={!mine?.onboarded}
            name={mine?.name ?? ""}
            label={challenge ? (squad && !mine?.squad_id && !squad.full ? t("Start it and join the squad") : t("Start this challenge")) : t("Join {name}", { name: squad!.name })}
            note={
              challenge && inAnother
                ? t("You keep your own squad. You get your own copy of the challenge, starting today.")
                : challenge
                  ? t("You get your own copy of the challenge, starting today.")
                  : null
            }
          />
        )}
      </div>
    </div>
  );
}
