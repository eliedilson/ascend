import type { MetadataRoute } from "next";
import { getT } from "@/lib/i18n/server";
import { THEME_BACKGROUND } from "@/lib/theme/config";
import { getTheme } from "@/lib/theme/server";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const t = await getT();
  // A manifest holds one colour, so "system" takes the light splash screen, the same as a first visit.
  const theme = await getTheme();
  const background = THEME_BACKGROUND[theme === "dark" ? "dark" : "light"];
  return {
    id: "/",
    name: t("ASCEND · The Human Potential Platform"),
    short_name: "ASCEND",
    description: t("Turn your dreams into challenges, prove them, and level up with your friends."),
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: background,
    theme_color: background,
    categories: ["productivity", "lifestyle", "health"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: t("Challenges"), url: "/challenges", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: t("Squad"), url: "/squad", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: t("ASCEND AI"), url: "/coach", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
