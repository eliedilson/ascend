export const PILLARS = ["wealth", "body", "mind", "spirit", "heart", "freedom"] as const;
export type Pillar = (typeof PILLARS)[number];

export type PillarMeta = {
  id: Pillar;
  label: string;
  tagline: string;
  /** CSS custom property holding the pillar colour, e.g. `var(--pillar-wealth)`. */
  color: string;
};

export const PILLAR_META: Record<Pillar, PillarMeta> = {
  wealth: { id: "wealth", label: "Wealth", tagline: "Money skills, saving, building", color: "var(--pillar-wealth)" },
  body: { id: "body", label: "Body", tagline: "Movement, sleep, nutrition", color: "var(--pillar-body)" },
  mind: { id: "mind", label: "Mind", tagline: "Books, skills, thinking", color: "var(--pillar-mind)" },
  spirit: { id: "spirit", label: "Spirit", tagline: "Purpose, reflection, values", color: "var(--pillar-spirit)" },
  heart: { id: "heart", label: "Heart", tagline: "Relationships and emotions", color: "var(--pillar-heart)" },
  freedom: { id: "freedom", label: "Freedom", tagline: "Dreams and independence", color: "var(--pillar-freedom)" },
};

export function isPillar(value: unknown): value is Pillar {
  return typeof value === "string" && (PILLARS as readonly string[]).includes(value);
}
