// The ids are stored in the database and never change; only the names people see do.
export const PILLARS = ["wealth", "body", "mind", "spirit", "heart", "freedom"] as const;
export type Pillar = (typeof PILLARS)[number];

export type PillarMeta = {
  id: Pillar;
  label: string;
  /** One word, for tight places: chart axes, chips, phone layouts. */
  short: string;
  tagline: string;
  /** The colour of the pillar where progress is drawn: bars, the radar, a medal. */
  fill: string;
  /** CSS custom property holding the pillar colour, e.g. `var(--pillar-wealth)`. */
  color: string;
};

export const PILLAR_META: Record<Pillar, PillarMeta> = {
  wealth: { id: "wealth", label: "Financial", short: "Financial", tagline: "Financial literacy, career, responsible money habits", color: "var(--pillar-wealth)", fill: "var(--pillar-wealth-fill)" },
  body: { id: "body", label: "Physical", short: "Physical", tagline: "Sustainable fitness, health and wellbeing", color: "var(--pillar-body)", fill: "var(--pillar-body-fill)" },
  mind: { id: "mind", label: "Intellectual", short: "Intellectual", tagline: "Knowledge, reading, creativity, problem-solving", color: "var(--pillar-mind)", fill: "var(--pillar-mind-fill)" },
  spirit: { id: "spirit", label: "Spiritual", short: "Spiritual", tagline: "Values, faith, reflection and purpose", color: "var(--pillar-spirit)", fill: "var(--pillar-spirit-fill)" },
  heart: { id: "heart", label: "Social & Emotional", short: "Social", tagline: "Relationships, communication, emotional maturity", color: "var(--pillar-heart)", fill: "var(--pillar-heart-fill)" },
  freedom: { id: "freedom", label: "Lifestyle & Freedom", short: "Lifestyle", tagline: "Independence, meaningful experiences, life ambitions", color: "var(--pillar-freedom)", fill: "var(--pillar-freedom-fill)" },
};

export function isPillar(value: unknown): value is Pillar {
  return typeof value === "string" && (PILLARS as readonly string[]).includes(value);
}
