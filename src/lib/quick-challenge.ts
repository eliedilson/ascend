/**
 * One line becomes a challenge: "Walk 30 minutes a day for a month", "Ler 12 capítulos este
 * mês", "Gym 3 times a week for 8 weeks". Plain rules, no AI, so it works the same with no
 * credit, and the page can show what it understood before anything is created.
 *
 * The same function runs on the page (for the preview) and on the server (for the real thing).
 */
import type { ChallengeFormValues } from "./challenge-schema";
import type { Pillar } from "./pillars";

export type QuickLocale = "en" | "pt";
export type QuickChallenge = Pick<ChallengeFormValues, "title" | "target_value" | "unit" | "duration_days" | "cadence"> & { pillar: Pillar };

const WORDS: Record<QuickLocale, { days: string; times: string; sessions: string }> = {
  en: { days: "days", times: "times", sessions: "sessions" },
  pt: { days: "dias", times: "vezes", sessions: "sessões" },
};

const SMALL: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, um: 1, uma: 1, dois: 2, duas: 2, três: 3, tres: 3, quatro: 4, cinco: 5, seis: 6 };
const SPAN: [RegExp, number][] = [
  [/^(days?|dias?)$/, 1],
  [/^(weeks?|semanas?)$/, 7],
  [/^(months?|m[eê]s|meses)$/, 30],
  [/^(years?|anos?)$/, 365],
];
const spanOf = (word: string) => SPAN.find(([re]) => re.test(word))?.[1] ?? 0;
const count = (raw: string) => SMALL[raw] ?? Number(raw.replace(/[\s.](?=\d{3}\b)/g, "").replace(",", "."));

/** Keywords per pillar, in both languages. The first pillar with a hit wins; order puts the specific ones first. */
const PILLAR_WORDS: [Pillar, RegExp][] = [
  ["wealth", /\b(sav\w*|budget\w*|invest\w*|money|income|debt|expens\w*|sell\w*|earn\w*|salary|business|client\w*|poupar?\w*|or[çc]ament\w*|dinheiro|rendimento|d[ií]vida\w*|despesa\w*|gasto\w*|vend\w*|ganh\w*|sal[aá]rio|neg[oó]cio\w*|kz|kwanzas?|aoa|usd|eur|kixikila)\b/],
  ["body", /\b(walk\w*|run\w*|jog\w*|gym|workout\w*|exercis\w*|train\w*|swim\w*|cycl\w*|bike|yoga|stretch\w*|push-?ups?|squats?|sleep\w*|water|steps|km|kms|miles?|weight|football|caminh\w*|corr\w*|gin[aá]sio|trein\w*|exerc[ií]c\w*|nadar?\w*|pedal\w*|bicicleta|along\w*|flex[oõ]es|agachamento\w*|dormir|sono|[aá]gua|passos|peso|futebol|andar)\b/],
  ["spirit", /\b(pray\w*|meditat\w*|bible|church|faith|gratitude|journal\w*|reflect\w*|fast\w*|devotion\w*|quran|mosque|or(ar|a[çc][aã]o|a[çc][oõ]es)|rez\w*|medit\w*|b[ií]blia|igreja|f[eé]|gratid[aã]o|di[aá]rio|reflex\w*|reflet\w*|jeju\w*|devocional)\b/],
  ["mind", /\b(read\w*|book\w*|chapters?|pages?|stud\w*|learn\w*|course\w*|lessons?|practi[cs]\w*|writ\w*|cod\w*|language|english|portuguese|french|guitar|piano|ler|leio|livro\w*|cap[ií]tulo\w*|p[aá]gina\w*|estud\w*|aprend\w*|curso\w*|aula\w*|li[çc][aã]o|li[çc][oõ]es|pratic\w*|escrev\w*|program\w*|l[ií]ngua|ingl[eê]s|franc[eê]s|guitarra|viol[aã]o)\b/],
  ["heart", /\b(call\w*|famil\w*|friends?|mother|father|mum|mom|dad|wife|husband|partner|kids?|children|date|volunteer\w*|help\w*|visit\w*|listen\w*|ligar|telefon\w*|fam[ií]lia|amig\w*|m[aã]e|pai|esposa|marido|filh\w*|voluntari\w*|ajud\w*|visit\w*|ouvir|namorad\w*)\b/],
  ["freedom", /\b(travel\w*|trip\w*|declutter\w*|clean\w*|organi[sz]\w*|screen|phone|social media|hobby|cook\w*|wake|morning|viaj\w*|viagem|arrum\w*|limp\w*|ecr[aã]|telem[oó]vel|redes sociais|cozinh\w*|acordar|manh[aã])\b/],
];

/** What one line means. Null when there is nothing to go on (fewer than three characters). */
export function parseQuickChallenge(text: string, locale: QuickLocale): QuickChallenge | null {
  const title = text.replace(/\s+/g, " ").trim().slice(0, 120);
  if (title.length < 3) return null;
  const s = ` ${title.toLowerCase()} `;
  const words = WORDS[locale];
  const N = "(\\d+(?:[.,\\s]\\d+)*|an?|one|two|three|four|five|six|uma?|dois|duas|tr[eê]s|quatro|cinco|seis)";

  // How long: "for a month", "durante 8 semanas", "this week", "30 days". Thirty days when nothing is said.
  let duration = 30;
  let rest = s;
  const span = new RegExp(`(?:\\b(?:for|over|in|during|por|durante|em|ao longo de)\\s+)${N}\\s+(days?|weeks?|months?|years?|dias?|semanas?|m[eê]s|meses|anos?)\\b`).exec(s);
  const thisSpan = /\b(?:this|esta|este|next|pr[oó]xim[ao])\s+(week|month|year|semana|m[eê]s|ano)\b/.exec(s);
  if (span) {
    duration = Math.round(count(span[1]) * spanOf(span[2]));
    rest = s.replace(span[0], " ");
  } else if (thisSpan) {
    duration = spanOf(thisSpan[1]);
    rest = s.replace(thisSpan[0], " ");
  }
  duration = Math.min(3650, Math.max(1, duration || 30));

  const daily = /\b(a day|per day|each day|every ?day|daily|por dia|todos os dias|cada dia|diariamente|ao dia)\b/.test(rest);
  const weekly = /\b(a week|per week|each week|every week|weekly|por semana|todas as semanas|cada semana|semanalmente)\b/.exec(rest);
  const pillar = PILLAR_WORDS.find(([, re]) => re.test(s))?.[0] ?? "freedom";

  // Every day: the count is days kept, so one tap a day is all it ever asks.
  if (daily) return { title, target_value: duration, unit: words.days, duration_days: duration, cadence: "daily", pillar };

  const amount = new RegExp(`\\b${N}\\s*(x|times?|vezes|vez)?\\s*([a-zà-ú][a-zà-ú-]*)?`).exec(rest.replace(weekly?.[0] ?? "\u0000", " "));
  const n = amount ? count(amount[1]) : NaN;
  const found = amount ? (amount[2] ? words.times : amount[3] && !/^(a|an|the|per|por|of|de|da|do|in|em|for|to|para|and|e)$/.test(amount[3]) ? amount[3] : words.times) : words.sessions;

  // The unit as the person wrote it ("Kz", not "kz").
  const at = title.toLowerCase().indexOf(found);
  const noun = at >= 0 && found !== words.times && found !== words.sessions ? title.slice(at, at + found.length) : found;

  if (weekly) {
    const weeks = Math.max(1, Math.round(duration / 7));
    const per = Number.isFinite(n) && n > 0 ? n : 1;
    return { title, target_value: Math.min(1e9, per * weeks), unit: noun === words.sessions ? words.times : noun, duration_days: duration, cadence: "weekly", pillar };
  }
  if (Number.isFinite(n) && n > 0) return { title, target_value: Math.min(1e9, n), unit: noun.slice(0, 40), duration_days: duration, cadence: duration <= 7 ? "weekly" : "monthly", pillar };
  // Nothing to count: a session a week or so, enough to mean it.
  return { title, target_value: Math.max(1, Math.round(duration / 7) * 2), unit: words.sessions, duration_days: duration, cadence: duration <= 7 ? "weekly" : "monthly", pillar };
}
