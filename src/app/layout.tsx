import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ErrorReporter } from "@/components/error-reporter";
import { Splash } from "@/components/splash";
import { I18nProvider } from "@/lib/i18n/client";
import { messagesFor } from "@/lib/i18n/messages";
import { getLocale, getT } from "@/lib/i18n/server";
import { ThemeProvider } from "@/lib/theme/client";
import { THEME_BACKGROUND } from "@/lib/theme/config";
import { getTheme } from "@/lib/theme/server";
import { DataSaverProvider } from "@/lib/data-saver/client";
import { getDataSaver } from "@/lib/data-saver/server";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  const [t, theme] = await Promise.all([getT(), getTheme()]);
  return {
    title: { default: t("ASCEND · The Human Potential Platform"), template: "%s · ASCEND" },
    description: t("Become everything you are capable of becoming. Turn your dreams into challenges, prove them, and level up with your friends."),
    applicationName: "ASCEND",
    // The translucent bar draws white clock and battery icons over the page: right on dark, unreadable on white.
    appleWebApp: { capable: true, title: "ASCEND", statusBarStyle: theme === "dark" ? "black-translucent" : "default" },
    formatDetection: { telephone: false },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const theme = await getTheme();
  return {
    // The browser's own bars take the page background of the theme in use.
    themeColor:
      theme === "system"
        ? [
            { media: "(prefers-color-scheme: light)", color: THEME_BACKGROUND.light },
            { media: "(prefers-color-scheme: dark)", color: THEME_BACKGROUND.dark },
          ]
        : THEME_BACKGROUND[theme],
    colorScheme: theme === "system" ? "light dark" : theme,
    width: "device-width",
    initialScale: 1,
    // Lets the installed app draw under the phone's status bar and home indicator.
    viewportFit: "cover",
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [locale, theme, dataSaver] = await Promise.all([getLocale(), getTheme(), getDataSaver()]);
  return (
    <html lang={locale === "pt" ? "pt-PT" : "en"} data-theme={theme} className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="min-h-dvh">
        <Splash />
        <ErrorReporter />
        <I18nProvider locale={locale} messages={messagesFor(locale)}>
          <ThemeProvider theme={theme}>
            <DataSaverProvider value={dataSaver}>{children}</DataSaverProvider>
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
