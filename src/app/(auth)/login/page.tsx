import type { Metadata } from "next";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <AuthForm
      mode="login"
      next={next}
      initialError={error === "link" ? "That sign-in link is invalid or has expired. Sign in again." : undefined}
    />
  );
}
