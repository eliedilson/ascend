/**
 * Database files added after the launch check stopped listing them itself. The database
 * reports the files it has; a file named here that it does not report has not been run.
 */
export const LATER_MIGRATIONS: { file: string; label: string }[] = [
  { file: "20261226000001_rhythm.sql", label: "Pause, breaks and quiet hours" },
  { file: "20261227000001_skills.sql", label: "Pillar journeys and skill trees" },
  { file: "20261228000001_moments.sql", label: "Milestone moments and personal records" },
  { file: "20261229000001_seasons.sql", label: "Seasons and squad achievements" },
  { file: "20261230000001_first_steps.sql", label: "First steps checklist" },
  { file: "20261231000001_analytics.sql", label: "Admin analytics" },
  { file: "20270101000001_language.sql", label: "Language" },
  { file: "20270102000001_ai_provider.sql", label: "AI provider choice" },
  { file: "20270103000001_kinder_streaks.sql", label: "Kinder streaks" },
  { file: "20270104000001_squad_seasons.sql", label: "Squad season board" },
  { file: "20270105000001_library.sql", label: "Library and reader" },
  { file: "20270106000001_book_uploads.sql", label: "Your own books" },
  { file: "20270107000001_book_details.sql", label: "Editing your own books" },
  { file: "20270108000001_admin_books_count.sql", label: "Count of people's own books" },
  { file: "20270109000001_gemini_provider.sql", label: "Gemini as an AI provider" },
  { file: "20270110000001_coach_attachments.sql", label: "Attachments for ASCEND AI" },
  { file: "20270111000001_premium.sql", label: "Premium (manual payments)" },
  { file: "20270112000001_translate_saved.sql", label: "Translating your saved text" },
  { file: "20270113000001_team_invites.sql", label: "Squad invites" },
  { file: "20270114000001_onboarding_reminders.sql", label: "Onboarding reminder emails" },
  { file: "20270115000001_email_templates.sql", label: "Editable email wording" },
  { file: "20270116000001_money.sql", label: "Money log" },
  { file: "20270117000001_reading_link.sql", label: "Books for reading challenges" },
  { file: "20270118000001_programmes.sql", label: "30-day programmes" },
  { file: "20270119000001_light_proof.sql", label: "One-tap squad confirmation" },
  { file: "20270120000001_voice_proof.sql", label: "Voice notes as proof" },
  { file: "20270121000001_squad_growth.sql", label: "Invites from outside the app" },
  { file: "20270122000001_week_recap.sql", label: "Your week in ASCEND" },
  { file: "20270123000001_angola_fit.sql", label: "Local payment methods and kwanza defaults" },
  { file: "20270124000001_offline.sql", label: "Progress logged offline" },
  { file: "20270125000001_one_weekly_message.sql", label: "One weekly message" },
  { file: "20270126000001_quick_start.sql", label: "Start with one challenge" },
  { file: "20270127000001_follow_on_programmes.sql", label: "Second-month programmes" },
  { file: "20270128000001_first_week.sql", label: "The first week" },
  { file: "20270129000001_feedback.sql", label: "Feedback" },
  { file: "20270130000001_feedback_reply.sql", label: "Answering feedback" },
  { file: "20270131000001_cheers_nudges.sql", label: "Cheers and nudges" },
];

export function withExpected(found: { file: string; label: string; ok: boolean }[]): { file: string; label: string; ok: boolean }[] {
  const have = new Set(found.map((m) => m.file));
  return [...found, ...LATER_MIGRATIONS.filter((m) => !have.has(m.file)).map((m) => ({ ...m, ok: false }))];
}
