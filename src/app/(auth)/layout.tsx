import Link from "next/link";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center px-5 py-10">
      <div className="grid-backdrop pointer-events-none absolute inset-0" aria-hidden />
      <Link href="/" className="relative" aria-label="ASCEND home">
        <Logo />
      </Link>
      <main className="rise-in relative mt-12 w-full max-w-sm">{children}</main>
    </div>
  );
}
