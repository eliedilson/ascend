import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { challengeText } from "@/lib/challenge-text";
import { getUserChallenges } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { getRhythm } from "@/lib/rhythm";
import { getToday } from "@/lib/today";
import { DoneNow } from "./done-now";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Done today") };
}

/**
 * Where the "Done today" shortcut on the installed app's icon lands. Opened that way, it
 * logs today's share of the next challenge by itself; opened any other way it shows the one
 * button, so that a link alone never logs anything.
 */
export default async function DonePage() {
  const [t, challenges, rhythm] = await Promise.all([getT(), getUserChallenges(), getRhythm()]);
  const today = await getToday(challenges, rhythm);
  const next = today.next;
  const running = challenges.some((c) => c.status === "active");
  const item =
    next && next.kind !== "complete" && next.suggested > 0
      ? {
          id: next.row.id,
          title: challengeText(next.row.challenge, next.row.challenge.title, t),
          unit: challengeText(next.row.challenge, next.row.challenge.unit, t),
          suggested: next.suggested,
          progress: Number(next.row.progress),
          target: Number(next.row.challenge.target_value),
        }
      : null;

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center" data-done-page={next ? next.kind : running ? "all-done" : "none"}>
      <DoneNow next={item} date={today.date}>
        <div className="rounded-[14px] bg-surface-2/60 p-6 text-center">
          <h1 className="text-xl font-semibold tracking-tight text-ink">
            {next ? t("Target reached. It is ready to complete.") : running ? t("Today is done.") : t("Nothing is running yet.")}
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            {next ? challengeText(next.row.challenge, next.row.challenge.title, t) : running ? t("Everything open today is logged. See you tomorrow.") : t("Start one challenge and this shortcut will log it for you.")}
          </p>
          <Link href={next ? `/challenges/${next.row.id}` : running ? "/dashboard" : "/challenges/new"} className={`${buttonClass("primary", "md")} mt-5`}>
            {next ? t("Open it") : running ? t("Open Mission Control") : t("New challenge")}
          </Link>
        </div>
      </DoneNow>
    </div>
  );
}
