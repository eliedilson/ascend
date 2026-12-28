"use client";

import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from "recharts";
import { useT } from "@/lib/i18n/client";
import type { PillarScores } from "@/lib/levels";
import { PILLARS, PILLAR_META, type Pillar } from "@/lib/pillars";

type TickProps = { x?: number | string; y?: number | string; cx?: number | string; cy?: number | string; payload?: { value: string } };

/**
 * Radar of the six pillar scores. The dashed outline is the minimum every pillar
 * needs for the next level (the balance rule); the scale stretches to fit it so
 * early progress is readable instead of a dot in the middle of a 0–100 chart.
 */
export function LifeRadar({
  scores,
  gate,
  height = 300,
  muted = false,
}: {
  scores: PillarScores;
  gate: number | null;
  height?: number;
  /** Draw the pillar names in the muted text colour. */
  muted?: boolean;
}) {
  const t = useT();
  const highest = Math.max(...PILLARS.map((p) => scores[p]), gate ?? 0, 10);
  const max = Math.min(100, Math.ceil(highest / 5) * 5);
  const data = PILLARS.map((p) => ({ pillar: p, score: scores[p], gate: gate ?? 0 }));

  const renderTick = ({ x = 0, y = 0, cx = 0, cy = 0, payload }: TickProps) => {
    const pillar = payload?.value as Pillar;
    const px = Number(x);
    const py = Number(y);
    const dx = px - Number(cx);
    const dy = py - Number(cy);
    const anchor = Math.abs(dx) < 8 ? "middle" : dx > 0 ? "start" : "end";
    return (
      <g transform={`translate(${px + Math.sign(dx) * 4},${py + (dy < -8 ? -14 : dy > 8 ? 8 : -4)})`}>
        <text textAnchor={anchor} fill={muted ? "var(--text-muted)" : PILLAR_META[pillar].color} fontSize={12} fontWeight={600} dy={4}>
          {t(PILLAR_META[pillar].short)}
        </text>
        <text textAnchor={anchor} fill={muted ? "var(--text-faint)" : "var(--text-muted)"} fontSize={11} dy={19} fontFamily="var(--tabular-nums)">
          {scores[pillar]}
        </text>
      </g>
    );
  };

  return (
    <figure className="m-0">
      <div style={{ height }} aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data} outerRadius="66%" margin={{ top: 18, right: 46, bottom: 18, left: 46 }}>
            <PolarGrid stroke="var(--border)" />
            <PolarRadiusAxis domain={[0, max]} tick={false} axisLine={false} tickCount={5} />
            <PolarAngleAxis dataKey="pillar" tick={renderTick} tickLine={false} axisLine={false} />
            {gate ? (
              <Radar dataKey="gate" stroke="var(--text-faint)" strokeDasharray="4 4" strokeWidth={1.25} fill="none" isAnimationActive={false} />
            ) : null}
            <Radar
              dataKey="score"
              stroke="var(--primary)"
              strokeWidth={2}
              fill="var(--primary)"
              fillOpacity={0.18}
              dot={({ cx, cy, index }: { cx?: number; cy?: number; index?: number }) => (
                <circle key={index} cx={cx} cy={cy} r={4} fill={PILLAR_META[PILLARS[index ?? 0]].fill} stroke="var(--surface)" strokeWidth={1.5} data-pillar-fill={PILLARS[index ?? 0]} />
              )}
              isAnimationActive={false}
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="sr-only">
        {t("Pillar scores out of 100: {scores}.", { scores: PILLARS.map((p) => `${t(PILLAR_META[p].label)} ${scores[p]}`).join(", ") })}
        {gate ? ` ${t("The next level needs at least {n} in every pillar.", { n: gate })}` : ""}
      </figcaption>
      {gate ? (
        <p className="mt-1 flex items-center justify-center gap-2 text-xs text-ink-faint">
          <svg width="22" height="4" aria-hidden>
            <line x1="0" y1="2" x2="22" y2="2" stroke="var(--text-faint)" strokeWidth="1.25" strokeDasharray="4 4" />
          </svg>
          {t("Next level needs {n} in every pillar", { n: gate })}
        </p>
      ) : null}
    </figure>
  );
}
