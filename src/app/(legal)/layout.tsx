import Link from "next/link";
import { LanguageSwitch } from "@/components/language-switch";
import { Logo } from "@/components/logo";
import { getT } from "@/lib/i18n/server";

export default async function LegalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const t = await getT();
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5 sm:px-8">
          <Link href="/" aria-label={t("ASCEND home")}>
            <Logo />
          </Link>
          <nav aria-label={t("Legal")} className="flex gap-5 text-sm text-ink-muted">
            <Link href="/privacy" className="hover:text-ink">
              {t("Privacy")}
            </Link>
            <Link href="/terms" className="hover:text-ink">
              {t("Terms")}
            </Link>
          </nav>
        </div>
      </header>
      <main className="legal mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        {children}
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-3xl flex-wrap gap-x-6 gap-y-2 px-5 py-8 text-sm text-ink-muted sm:px-8">
          <Link href="/" className="hover:text-ink">
            {t("Home")}
          </Link>
          <Link href="/privacy" className="hover:text-ink">
            {t("Privacy policy")}
          </Link>
          <Link href="/terms" className="hover:text-ink">
            {t("Terms of use")}
          </Link>
          <LanguageSwitch className="-my-1 ml-auto" />
        </div>
      </footer>
    </div>
  );
}
