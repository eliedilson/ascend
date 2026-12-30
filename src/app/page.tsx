import Link from "next/link";
import type { ReactNode } from "react";
import { DeletedNotice } from "@/components/deleted-notice";
import { HeroInstall } from "@/components/hero-install";
import { HeroPreview } from "@/components/hero-preview";
import { LanguageSwitch } from "@/components/language-switch";
import { Logo } from "@/components/logo";
import { PillarIcon } from "@/components/pillar";
import { PwaSetup } from "@/components/pwa";
import { ThemeSwitch } from "@/components/theme-switch";
import { buttonClass } from "@/components/ui/button";
import { getT } from "@/lib/i18n/server";
import { PILLARS, PILLAR_META } from "@/lib/pillars";

const NAV = [
  { href: "#how", label: "How it works" },
  { href: "#pillars", label: "Pillars" },
  { href: "#inside", label: "What’s inside" },
  { href: "#principles", label: "Principles" },
];

const FACTS = [
  { value: "6", label: "pillars of life" },
  { value: "10", label: "levels to climb" },
  { value: "Private", label: "by default" },
];

const CYCLE = [
  { step: "Dream", text: "Name what you want your life to look like." },
  { step: "Plan", text: "Break it into challenges with clear steps and dates." },
  { step: "Execute", text: "Do the work, one day at a time." },
  { step: "Verify", text: "Add proof. Your squad confirms it." },
  { step: "Achieve", text: "Earn XP, levels and badges for verified work." },
  { step: "Evolve", text: "Raise the bar and set the next dream." },
];

const FEATURES = [
  {
    title: "Challenges with proof",
    text: "Build your own or start from a template. Every step needs proof before it counts.",
  },
  { title: "Squads", text: "A small group of friends who verify your work and keep you honest." },
  {
    title: "Dream Builder",
    text: "Turn a big dream into milestones, a timeline and the challenges that get you there.",
  },
  {
    title: "ASCEND AI coach",
    text: "A coach that knows your goals and suggests the next step. The app works fully without it.",
  },
  {
    title: "Community",
    text: "Share wins publicly if you choose, follow people, and use challenges others have published.",
  },
  {
    title: "Connected apps",
    text: "Link Strava, Fitbit and Open Library to bring in your runs, activity and reading.",
  },
];

const PRINCIPLES = [
  {
    title: "Effort, not income",
    text: "Progress is measured by verified work. Leaderboards never rank people by money.",
  },
  {
    title: "Private by default",
    text: "Money amounts stay private. You choose, item by item, what your squad or the public can see.",
  },
  {
    title: "No false promises",
    text: "ASCEND doesn’t promise wealth or success. It helps you build the skills, habits and discipline that improve your chances.",
  },
];

function Section({
  id,
  eyebrow,
  title,
  lead,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  lead?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-20 border-t border-line py-20 sm:py-24">
      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="max-w-md">
          <p className="eyebrow">{eyebrow}</p>
          <h2 id={`${id}-heading`} className="mt-3 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {title}
          </h2>
          {lead ? <p className="mt-4 leading-relaxed text-ink-muted">{lead}</p> : null}
        </div>
        <div>{children}</div>
      </div>
    </section>
  );
}

export default async function LandingPage() {
  const t = await getT();
  return (
    <div className="relative min-h-dvh overflow-hidden" data-glass>
      <div className="glass-field" aria-hidden />
      <PwaSetup />
      <DeletedNotice />
      <div className="grid-backdrop pointer-events-none absolute inset-x-0 top-0 h-[900px]" aria-hidden />

      <header className="relative mx-auto flex max-w-6xl items-center justify-between gap-6 px-5 py-5 sm:px-8">
        <Link href="/" aria-label={t("ASCEND home")}>
          <Logo />
        </Link>
        <nav aria-label={t("On this page")} className="hidden items-center gap-7 text-sm text-ink-muted md:flex">
          {NAV.map((item) => (
            <a key={item.href} href={item.href} className="transition-colors hover:text-ink">
              {t(item.label)}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <LanguageSwitch compact className="mr-1" />
          {/* Three more buttons do not fit beside the logo on a phone; the footer has the full switch. */}
          <ThemeSwitch compact className="mr-1 max-sm:hidden" />
          {/* On a phone the hero's own "I already have an account" covers this. */}
          <Link href="/login" className={buttonClass("ghost", "sm", "max-sm:hidden")}>
            {t("Sign in")}
          </Link>
          <Link href="/signup" className={buttonClass("primary", "sm")}>
            {t("Get started")}
          </Link>
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl px-5 sm:px-8">
        {/* Hero */}
        <section className="rise-in grid items-start gap-14 pb-20 pt-14 sm:pb-24 sm:pt-20 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div>
            <p className="eyebrow">{t("Goals, proof and a squad")}</p>
            <h1 className="mt-5 max-w-2xl text-[2.6rem] font-semibold leading-[1.05] tracking-tight text-ink sm:text-6xl lg:text-7xl">
              {t("Your life is your greatest project.")}
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-muted">
              {t(
                "ASCEND turns your dreams into structured challenges. Finish them, prove them, and level up with the friends who hold you to it. In every area of life, not just one.",
              )}
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link href="/signup" className={buttonClass("primary", "lg")}>
                {t("Create your account")}
              </Link>
              <Link href="/login" className={buttonClass("secondary", "lg")}>
                {t("I already have an account")}
              </Link>
            </div>
            <dl className="mt-14 grid max-w-xl grid-cols-3 border-t border-line">
              {FACTS.map((fact, i) => (
                <div key={fact.label} className={`pt-5 ${i > 0 ? "border-l border-line pl-5" : ""}`}>
                  <dt className="sr-only">{t(fact.label)}</dt>
                  <dd>
                    <span className="block text-2xl font-semibold tracking-tight text-ink">{t(fact.value)}</span>
                    <span className="mt-1 block text-sm text-ink-muted">{t(fact.label)}</span>
                  </dd>
                </div>
              ))}
            </dl>
            <HeroInstall layout="row" className="mt-10 hidden lg:block" />
          </div>
          <HeroPreview />
        </section>

        <Section
          id="how"
          eyebrow={t("How it works")}
          title={t("One loop, repeated until it becomes who you are.")}
          lead={t("Every dream goes through the same six steps. Nothing counts until it is proven.")}
        >
          <ol className="grid gap-x-10 sm:grid-cols-2">
            {CYCLE.map((item, i) => (
              <li key={item.step} className="flex gap-5 border-t border-line py-5 first:border-t-0 sm:[&:nth-child(2)]:border-t-0">
                <span className="tabular-nums text-xs leading-6 text-ink-faint">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <p className="font-medium text-ink">{t(item.step)}</p>
                  <p className="mt-1 text-sm leading-relaxed text-ink-muted">{t(item.text)}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>

        <Section
          id="pillars"
          eyebrow={t("Six pillars")}
          title={t("You can’t level up by maxing out one part of your life.")}
          lead={t("Every level needs a minimum score in all six pillars. Growth here is balanced by design.")}
        >
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {PILLARS.map((p) => (
              <li key={p} className="rounded-[14px] border border-line bg-surface p-5">
                <PillarIcon pillar={p} size={20} muted />
                <p className="mt-4 font-medium text-ink">{t(PILLAR_META[p].label)}</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">{t(PILLAR_META[p].tagline)}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          id="inside"
          eyebrow={t("What’s inside")}
          title={t("Everything you need to plan, prove and keep going.")}
          lead={t("One place for your goals, the people who hold you to them, and the record of what you have done.")}
        >
          <dl className="grid gap-x-10 sm:grid-cols-2">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="border-t border-line py-5 first:border-t-0 sm:[&:nth-child(2)]:border-t-0">
                <dt className="font-medium text-ink">{t(feature.title)}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-ink-muted">{t(feature.text)}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="principles" eyebrow={t("Principles")} title={t("What we measure, and what we never will.")}>
          <ul className="divide-y divide-line">
            {PRINCIPLES.map((item) => (
              <li key={item.title} className="py-5 first:pt-0 last:pb-0">
                <p className="font-medium text-ink">{t(item.title)}</p>
                <p className="mt-1 max-w-xl text-sm leading-relaxed text-ink-muted">{t(item.text)}</p>
              </li>
            ))}
          </ul>
        </Section>

        {/* Closing call to action */}
        <section aria-labelledby="start-heading" className="border-t border-line py-20 sm:py-24">
          <div className="rounded-[14px] border border-line bg-surface px-6 py-14 text-center sm:px-12">
            <h2 id="start-heading" className="mx-auto max-w-xl text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              {t("Start with one challenge.")}
            </h2>
            <p className="mx-auto mt-4 max-w-md leading-relaxed text-ink-muted">
              {t("Create an account, pick a pillar, and prove your first step today.")}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link href="/signup" className={buttonClass("primary", "lg")}>
                {t("Create your account")}
              </Link>
              <Link href="/login" className={buttonClass("ghost", "lg")}>
                {t("Sign in")}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div>
            <Logo />
            <p className="mt-3 text-sm text-ink-faint">{t("Become everything you are capable of becoming.")}</p>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
              <LanguageSwitch />
              <ThemeSwitch />
            </div>
          </div>
          <nav aria-label={t("Footer")} className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-muted">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} className="transition-colors hover:text-ink">
                {t(item.label)}
              </a>
            ))}
            <Link href="/login" className="transition-colors hover:text-ink">
              {t("Sign in")}
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-ink">
              {t("Privacy")}
            </Link>
            <Link href="/terms" className="transition-colors hover:text-ink">
              {t("Terms")}
            </Link>
            <Link href="/contact" className="transition-colors hover:text-ink">
              {t("Contact")}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
