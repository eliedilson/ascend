import type { T } from "@/lib/i18n/translate";

/**
 * A badge's description in the person's language. The fixed badges are in the dictionary; a
 * community mission's badge carries a sentence the database wrote around the mission's own title.
 */
export function badgeDescription(description: string, t: T): string {
  const season = /^Took part in the community mission “(.+)” and helped finish it\.$/.exec(description);
  return season ? t("Took part in the community mission “{title}” and helped finish it.", { title: season[1] }) : t(description);
}
