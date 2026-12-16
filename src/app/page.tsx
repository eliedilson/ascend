import Link from "next/link";
import { HeroPreview } from "@/components/hero-preview";
import { Logo } from "@/components/logo";
import { PillarIcon } from "@/components/pillar";
import { buttonClass } from "@/components/ui/button";
import { PILLARS, PILLAR_META } from "@/lib/pillars";

const CYCLE = ["Dream", "Plan", "Execute", "Verify", "Achieve", "Evolve"];

export default function LandingPage() {
  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div
        className="grid-backdrop pointer-events-none absolute inset-0"
        aria-hidden
      />
      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link href="/login" className={buttonClass("ghost", "sm")}>
            Sign in
          </Link>
          <Link href="/signup" className={buttonClass("primary", "sm")}>
            Get started
          </Link>
        </nav>
      </header>

      <main className="relative mx-auto max-w-6xl px-5 pb-24 sm:px-8">
        <section className="rise-in grid items-center gap-10 pt-16 sm:pt-20 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-8">
          <div>
            <p className="eyebrow">The human potential platform</p>
            <h1 className="mt-5 max-w-3xl text-[2.6rem] font-semibold leading-[1.05] tracking-tight text-ink sm:text-7xl">
              Your life is your greatest project.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-muted">
              ASCEND turns your dreams into structured challenges. Finish them,
              prove them, and level up with the friends who hold you to it — in
              every area of life, not just one.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link href="/signup" className={buttonClass("primary", "lg")}>
                Begin your ascent
              </Link>
              <Link href="/login" className={buttonClass("secondary", "lg")}>
                I already have an account
              </Link>
            </div>
            <ol className="mt-14 flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-xs uppercase tracking-[0.14em] text-ink-faint">
              {CYCLE.map((step, i) => (
                <li key={step} className="flex items-center gap-3">
                  <span className={i === 0 ? "text-primary" : undefined}>
                    {step}
                  </span>
                  {i < CYCLE.length - 1 ? <span aria-hidden>→</span> : null}
                </li>
              ))}
            </ol>
          </div>
          <HeroPreview />
        </section>

        <section className="mt-24" aria-labelledby="pillars-heading">
          <p className="eyebrow">Six pillars</p>
          <h2
            id="pillars-heading"
            className="mt-3 max-w-xl text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
          >
            You can’t level up by maxing out one part of your life.
          </h2>
          <p className="mt-3 max-w-xl text-ink-muted">
            Every level needs a minimum score in all six pillars. Growth here is
            balanced by design.
          </p>
          <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {PILLARS.map((p) => (
              <li
                key={p}
                className="rounded-[14px] border border-line bg-surface p-5"
              >
                <PillarIcon pillar={p} size={22} muted />
                <p className="mt-4 font-medium text-ink">
                  {PILLAR_META[p].label}
                </p>
                <p className="mt-1 text-sm text-ink-muted">
                  {PILLAR_META[p].tagline}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-16 max-w-2xl text-sm leading-relaxed text-ink-faint">
          ASCEND doesn’t promise wealth or success. It helps you build the
          skills, habits and discipline that improve your chances — and it
          measures effort and verified accomplishment, never income or
          appearance.
        </p>
      </main>
    </div>
  );
}
