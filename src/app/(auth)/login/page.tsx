import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";
import { AuthForm } from "../auth-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Sign in") };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const t = await getT();
  return (
    <AuthForm
      mode="login"
      next={next}
      initialError={error === "link" ? t("That sign-in link is invalid or has expired. Sign in again.") : undefined}
    />
  );
}
