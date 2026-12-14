import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-5 text-center">
      <p className="eyebrow">404</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink">This page isn’t on the map.</h1>
      <Link href="/dashboard" className={buttonClass("primary", "md", "mt-6")}>
        Back to Mission Control
      </Link>
    </div>
  );
}
