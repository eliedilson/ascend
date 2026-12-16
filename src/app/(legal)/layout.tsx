import Link from "next/link";
import { Logo } from "@/components/logo";

export default function LegalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5 sm:px-8">
          <Link href="/" aria-label="ASCEND home">
            <Logo />
          </Link>
          <nav aria-label="Legal" className="flex gap-5 text-sm text-ink-muted">
            <Link href="/privacy" className="hover:text-ink">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-ink">
              Terms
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
            Home
          </Link>
          <Link href="/privacy" className="hover:text-ink">
            Privacy policy
          </Link>
          <Link href="/terms" className="hover:text-ink">
            Terms of use
          </Link>
        </div>
      </footer>
    </div>
  );
}
