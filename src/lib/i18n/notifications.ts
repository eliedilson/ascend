import { monthLabel } from "../money";
import type { T } from "./translate";

/**
 * Notifications are written by the database in English, with names and titles inside them.
 * This recognises each kind of sentence and rebuilds it in the reader's language. Anything it
 * does not recognise (an admin's announcement, what a person wrote) is shown as it is.
 */

// "{name} did something": the part after the name.
const AFTER_NAME = [
  " asks you to verify a challenge",
  " posted in your squad",
  " commented on your post",
  " wants to be your accountability partner",
  " is now your accountability partner",
  " missed yesterday’s check-in",
  " missed a deadline",
  " is using your template",
  " challenged you to a duel",
  " passed on your duel",
  " accepted your duel",
  " won your duel",
  " follows you",
  " invited you to their squad",
  " joined your squad",
  " cheered you on",
  " is thinking of you",
  " is doing a challenge with you",
  " verified their first challenge",
];

// "Something: {title}": the part before the title or name. A title from the ASCEND library is in the dictionary too.
const BEFORE_TITLE = ["New squad mission: ", "Due today: ", "Due tomorrow: ", "Due in 3 days: ", "You won your duel with ", "Programme finished: "];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const REPORTED_THINGS = ["post", "comment", "message", "mission", "duel", "member", "profile", "template"];

function title(t: T, text: string): string {
  let m = /^Badge earned: (.+)$/.exec(text);
  if (m) return t("Badge earned: {name}", { name: t(m[1]) });
  m = /^Level (\d+) reached: (.+)$/.exec(text);
  if (m) return t("Level {n} reached: {name}", { n: m[1], name: t(m[2]) });
  m = /^Your (\d+)-week streak is at risk$/.exec(text);
  if (m) return t("Your {n}-week streak is at risk", { n: m[1] });
  m = /^Your (\d+)-week streak: one verified challenge keeps it going$/.exec(text);
  if (m) return t("Your {n}-week streak: one verified challenge keeps it going", { n: m[1] });
  m = /^Week (\d) of “(.+)” is open$/.exec(text);
  if (m) return t("Week {n} of “{title}” is open", { n: m[1], title: t(m[2]) });
  m = /^(.+) started “(.+)”$/.exec(text);
  if (m) return t("{name} started “{title}”", { name: m[1], title: t(m[2]) });
  m = /^Day (\d): nothing is running yet$/.exec(text);
  if (m) return t("Day {n}: nothing is running yet", { n: m[1] });
  m = /^Day (\d): (.+)$/.exec(text);
  if (m) return t("Day {n}: {title}", { n: m[1], title: t(m[2]) });
  m = /^Your premium ends in (\d+) days$/.exec(text);
  if (m) return t("Your premium ends in {n} days", { n: m[1] });
  for (const tail of AFTER_NAME) if (text.endsWith(tail) && text.length > tail.length) return t(`{name}${tail}`, { name: text.slice(0, -tail.length) });
  for (const head of BEFORE_TITLE) if (text.startsWith(head) && text.length > head.length) return t(`${head}{title}`, { title: t(text.slice(head.length)) });
  return t(text);
}

function body(t: T, text: string): string {
  let m = /^You finished “(.+)”\. See what to take on next\.$/.exec(text);
  if (m) return t("You finished “{title}”. See what to take on next.", { title: t(m[1]) });
  m = /^A (\w+) was reported\. Review it under Members\.$/.exec(text);
  if (m && REPORTED_THINGS.includes(m[1])) return t(`A ${m[1]} was reported. Review it under Members.`);
  m = /^“(.+)” was removed from the library by ASCEND\. Your own challenge is not affected\.$/.exec(text);
  if (m) return t("“{title}” was removed from the library by ASCEND. Your own challenge is not affected.", { title: m[1] });
  m = /^An ASCEND admin removed your public profile: (.*) Your squad and your own progress are not affected\.$/.exec(text);
  if (m) return t("An ASCEND admin removed your public profile: {reason} Your squad and your own progress are not affected.", { reason: m[1] });
  // Premium: dates are written by the database as YYYY-MM-DD and shown the reader's way.
  m = /^Premium is active until (\d{4}-\d{2}-\d{2})\. Your confirmation is ready\.$/.exec(text);
  if (m) return t("Premium is active until {date}. Your confirmation is ready.", { date: t.date(m[1]) });
  m = /^Premium is active until (\d{4}-\d{2}-\d{2})\.$/.exec(text);
  if (m) return t("Premium is active until {date}.", { date: t.date(m[1]) });
  m = /^It ends on (\d{4}-\d{2}-\d{2}) and does not renew by itself\. Everything you made stays\.$/.exec(text);
  if (m) return t("It ends on {date} and does not renew by itself. Everything you made stays.", { date: t.date(m[1]) });
  m = /^Plan: (.+)\. Open Payments in the admin area to review it\.$/.exec(text);
  if (m) return t("Plan: {plan}. Open Payments in the admin area to review it.", { plan: m[1] });
  // The money report: the database writes the month in English ("November 2026").
  m = /^Your report for ([A-Z][a-z]+) (\d{4}) is ready: what came in, what went out and where it went\.$/.exec(text);
  if (m && MONTHS.includes(m[1])) {
    const month = `${m[2]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, "0")}`;
    return t("Your report for {month} is ready: what came in, what went out and where it went.", { month: monthLabel(month, t.intl).toLowerCase() });
  }
  m = /^(\d+) challenges verified this week\. See your week, and share it if you like\.$/.exec(text);
  if (m) return t("{n} challenges verified this week. See your week, and share it if you like.", { n: m[1] });
  // What an admin wrote as the reason stays as they wrote it.
  m = /^Reason: ([\s\S]*)$/.exec(text);
  if (m) return t("Reason: {reason}", { reason: m[1] });
  // A community mission's badge: the sentence the database wrote around the mission's own title.
  m = /^Took part in the community mission “(.+)” and helped finish it\.$/.exec(text);
  if (m) return t("Took part in the community mission “{title}” and helped finish it.", { title: m[1] });
  // Fixed sentences, and badge descriptions, are in the dictionary; anything else comes back unchanged.
  return t(text);
}

export function translateNotification(t: T, titleText: string, bodyText: string | null): { title: string; body: string | null } {
  if (t.locale === "en") return { title: titleText, body: bodyText };
  return { title: title(t, titleText), body: bodyText ? body(t, bodyText) : bodyText };
}

/** Every English sentence above, for the dictionary check. */
export const NOTIFICATION_SENTENCES: string[] = [
  "Badge earned: {name}",
  "Level {n} reached: {name}",
  "Week {n} of “{title}” is open",
  "{name} started “{title}”",
  "Your {n}-week streak is at risk",
  "Your {n}-week streak: one verified challenge keeps it going",
  ...AFTER_NAME.map((tail) => `{name}${tail}`),
  ...BEFORE_TITLE.map((head) => `${head}{title}`),
  ...REPORTED_THINGS.map((thing) => `A ${thing} was reported. Review it under Members.`),
  "You finished “{title}”. See what to take on next.",
  "{n} challenges verified this week. See your week, and share it if you like.",
  "“{title}” was removed from the library by ASCEND. Your own challenge is not affected.",
  "An ASCEND admin removed your public profile: {reason} Your squad and your own progress are not affected.",
  "Earned through verified work across every pillar.",
  "Your squad sent a challenge back",
  "Your squad verified your challenge",
  "ASCEND AI has next steps for you",
  "Accept or decline in your squad.",
  "You can see each other’s daily check-ins.",
  "Log your progress and add your proof before the deadline.",
  "Verify one challenge before Sunday night to keep your XP bonus.",
  "Verify one challenge before Sunday night. A missed week lowers your XP bonus by one step; it never resets.",
  "A short message from you can make the difference.",
  "Your weekly report is ready",
  "See what you completed last week and your three priorities for this one.",
  "Your monthly report is ready",
  "Your monthly money report is ready",
  "Your report for {month} is ready: what came in, what went out and where it went.",
  "A pillar-by-pillar look at last month.",
  "Your duel ended in a draw",
  "Something was reported in your squad",
  "Your report was reviewed",
  "ASCEND removed what you reported.",
  "ASCEND reviewed it and left it in place.",
  "A template you published was removed",
  "They will see what you share with the community.",
  "Your profile was removed from the community",
  "New comment on your post",
  "Read what they wrote and answer whenever you like.",
  "They accepted your invite.",
  // Premium
  "A payment receipt is waiting for review",
  "Plan: {plan}. Open Payments in the admin area to review it.",
  "Your payment was confirmed",
  "Premium is active until {date}. Your confirmation is ready.",
  "Your payment receipt was not accepted",
  "A payment confirmation was withdrawn",
  "Reason: {reason}",
  "Your premium was updated",
  "Premium is active until {date}.",
  "Your premium has ended",
  "An ASCEND admin ended it. Everything you made is still here.",
  "Everything you made is still here, and the free features stay as they are.",
  "Your premium ends tomorrow",
  "Your premium ends in {n} days",
  "It ends on {date} and does not renew by itself. Everything you made stays.",
];
