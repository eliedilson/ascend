import type { MetadataRoute } from "next";
import { getT } from "@/lib/i18n/server";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const t = await getT();
  return {
    id: "/",
    name: t("ASCEND — The Human Potential Platform"),
    short_name: "ASCEND",
    description: t("Turn your dreams into challenges, prove them, and level up with your friends."),
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#060a13",
    theme_color: "#060a13",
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
