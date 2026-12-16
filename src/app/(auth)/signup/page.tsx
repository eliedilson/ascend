import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";
import { AuthForm } from "../auth-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Create account") };
}

export default function SignupPage() {
  return <AuthForm mode="signup" />;
}
