import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { getLevels, getSession } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { PILLAR_META } from "@/lib/pillars";
import { getWeekRecap, weekLabel, weekParam } from "@/lib/recap";

export const dynamic = "force-dynamic";

// The colours of the dark theme, written out: an image has no stylesheet.
const BG = "#070b14";
const INK = "#f2f5fb";
const MUTED = "#8b96ad";
const BLUE = "#3b82f6";
const PILLAR_FILL: Record<string, string> = { wealth: "#f2b84b", body: "#ff7a66", mind: "#a48bff", spirit: "#4fd1e8", heart: "#ff7eb6", freedom: "#4ade80" };

/**
 * The week as a picture, sized for a WhatsApp status or an Instagram story (1080 × 1920).
 * Name, level, verified challenges and streak. With ?detail=1, points and the pillar too.
 * Never money, never proof, never a challenge's title.
 */
export async function GET(request: NextRequest) {
  const { profile } = await getSession();
  const t = await getT();
  const recap = await getWeekRecap(weekParam(request.nextUrl.searchParams.get("week") ?? undefined), false);
  if (!recap) return new Response("Not found", { status: 404 });
  const detail = request.nextUrl.searchParams.get("detail") === "1";
  const level = (await getLevels()).find((l) => l.level === profile.level);
  const name = (profile.display_name || profile.username).slice(0, 28);
  const top = recap.pillars[0];
  const host = (process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin).replace(/^https?:\/\//, "").replace(/\/$/, "");

  const stat = (value: string, label: string, color = INK) => (
    <div style={{ display: "flex", flexDirection: "column", marginTop: 72 }}>
      <div style={{ display: "flex", fontSize: 200, fontWeight: 700, lineHeight: 1, color, letterSpacing: -6 }}>{value}</div>
      <div style={{ display: "flex", marginTop: 16, fontSize: 44, color: MUTED }}>{label}</div>
    </div>
  );

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: BG, color: INK, padding: "150px 96px 130px" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke={BLUE} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2 21 7v10l-9 5-9-5V7z" />
              <path d="m8 14 4-4 4 4" />
            </svg>
            <div style={{ display: "flex", marginLeft: 22, fontSize: 44, fontWeight: 700, letterSpacing: 12 }}>ASCEND</div>
          </div>
          <div style={{ display: "flex", marginTop: 110, fontSize: 46, color: MUTED }}>{t("My week")}</div>
          <div style={{ display: "flex", marginTop: 10, fontSize: 60, fontWeight: 700 }}>{weekLabel(recap.week_start, t, "short")}</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          {stat(String(recap.verified), t.n(recap.verified, "challenge verified", "challenges verified"), BLUE)}
          {stat(String(recap.streak), t.n(recap.streak, "week in a row", "weeks in a row"))}
          {detail ? (
            <div style={{ display: "flex", flexDirection: "column", marginTop: 80, fontSize: 46, color: MUTED }}>
              <div style={{ display: "flex" }}>{t("{n} XP earned", { n: t.num(recap.xp) })}</div>
              {top ? (
                <div style={{ display: "flex", alignItems: "center", marginTop: 18 }}>
                  <div style={{ display: "flex", width: 22, height: 22, borderRadius: 11, background: PILLAR_FILL[top.pillar], marginRight: 18 }} />
                  <div style={{ display: "flex" }}>{t("Moved most: {pillar}", { pillar: t(PILLAR_META[top.pillar].label) })}</div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 58, fontWeight: 700 }}>{name}</div>
          <div style={{ display: "flex", marginTop: 10, fontSize: 42, color: MUTED }}>
            {t("Level {n}", { n: String(profile.level) })}
            {level ? ` · ${t(level.title)}` : ""}
          </div>
          <div style={{ display: "flex", marginTop: 70, fontSize: 34, color: MUTED }}>{host}</div>
        </div>
      </div>
    ),
    { width: 1080, height: 1920, headers: { "Cache-Control": "private, no-store" } },
  );
}
