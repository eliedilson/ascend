import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ErrorReporter } from "@/components/error-reporter";
import { I18nProvider } from "@/lib/i18n/client";
import { messagesFor } from "@/lib/i18n/messages";
import { getLocale, getT } from "@/lib/i18n/server";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: { default: t("ASCEND · The Human Potential Platform"), template: "%s · ASCEND" },
    description: t("Become everything you are capable of becoming. Turn your dreams into challenges, prove them, and level up with your friends."),
    applicationName: "ASCEND",
    appleWebApp: { capable: true, title: "ASCEND", statusBarStyle: "black-translucent" },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  themeColor: "#060a13",
  width: "device-width",
  initialScale: 1,
  // Lets the installed app draw under the phone's status bar and home indicator.
  viewportFit: "cover",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  return (
    <html lang={locale === "pt" ? "pt-PT" : "en"} className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="min-h-dvh">
        <ErrorReporter />
        <I18nProvider locale={locale} messages={messagesFor(locale)}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
