import Link from "next/link";
import { LanguageSwitch } from "@/components/language-switch";
import { Logo } from "@/components/logo";
import { getT } from "@/lib/i18n/server";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  return (
    <div className="relative flex min-h-dvh flex-col items-center px-5 py-10">
      <div className="grid-backdrop pointer-events-none absolute inset-0" aria-hidden />
      <Link href="/" className="relative" aria-label={t("ASCEND home")}>
        <Logo />
      </Link>
      <main className="rise-in relative mt-12 w-full max-w-sm">{children}</main>
      <LanguageSwitch className="relative mt-8" />
    </div>
  );
}
