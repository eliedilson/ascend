-- ASCEND reference data only: levels, badges and challenge templates. No user data.

insert into public.levels (level, title, xp_required, min_pillar_score) values
  (1,  'Explorer',   0,      0),
  (2,  'Apprentice', 1000,   0),
  (3,  'Builder',    3000,   10),
  (4,  'Achiever',   7000,   10),
  (5,  'Strategist', 15000,  25),
  (6,  'Creator',    30000,  25),
  (7,  'Visionary',  60000,  40),
  (8,  'Master',     100000, 40),
  (9,  'Legacy',     175000, 55),
  (10, 'Ascended',   300000, 70)
on conflict (level) do update
  set title = excluded.title,
      xp_required = excluded.xp_required,
      min_pillar_score = excluded.min_pillar_score;

insert into public.badges (id, name, description, icon, pillar, sort_order) values
  ('first_challenge',   'First Step',        'Verified your first challenge.',                      'footprints',   null,      1),
  ('streak_4_weeks',    'Momentum',          'Four consecutive weeks with a verified challenge.',   'flame',        null,      2),
  ('streak_30_days',    'Unbroken',          'A 30-day streak of daily check-ins.',                 'calendar',     null,      3),
  ('ten_books',         'Ten Books Deep',    'Read and summarised ten books.',                      'book-open',    'mind',    4),
  ('first_revenue',     'First Revenue',     'Earned your first verified revenue.',                 'coins',        'wealth',  5),
  ('budget_30',         'Budget Keeper',     'Followed a budget for 30 days.',                      'wallet',       'wealth',  6),
  ('twenty_workouts',   'Twenty Sessions',   'Completed twenty verified workouts.',                 'dumbbell',     'body',    7),
  ('sleep_21',          'Rested',            'Kept a consistent sleep schedule for 21 days.',       'moon',         'body',    8),
  ('gratitude_30',      'Grateful Heart',    'Thirty days of gratitude or reflection.',             'sparkles',     'spirit',  9),
  ('served_others',     'In Service',        'Completed a challenge serving other people.',         'hand-heart',   'heart',   10),
  ('first_peer_verify', 'Witnessed',         'Had a challenge verified by your squad.',             'users',        null,      11),
  ('dream_25',          'Dream in Motion',   'Reached 25% of a dream.',                             'mountain',     'freedom', 12),
  ('balanced_10',       'Balanced',          'Reached a score of 10 in every pillar.',              'hexagon',      null,      13),
  ('all_pillars',       'Whole Life',        'Verified a challenge in all six pillars.',            'orbit',        null,      14)
on conflict (id) do update
  set name = excluded.name,
      description = excluded.description,
      icon = excluded.icon,
      pillar = excluded.pillar,
      sort_order = excluded.sort_order;

-- Challenge templates (creator_id null, is_template true). Fixed ids keep the seed idempotent.
insert into public.challenges
  (id, title, description, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, verification_level, source, is_template)
values
  ('00000000-0000-4000-a000-000000000001', 'Follow a budget for 30 days',
   'Write a simple monthly budget, then log every day whether you stayed inside it.',
   '{wealth}', 2, 'monthly', 30, 'days on budget', 30, 'reflection', 'proof', 'template', true),
  ('00000000-0000-4000-a000-000000000002', 'Read a personal finance book in 21 days',
   'Finish one personal finance book and write a short summary with 3 practical lessons.',
   '{wealth,mind}', 2, 'monthly', 1, 'book', 21, 'book_summary', 'proof', 'template', true),
  ('00000000-0000-4000-a000-000000000003', 'Validate a business idea with 10 potential customers',
   'Interview 10 people who have the problem you want to solve. Record what you learned from each.',
   '{wealth}', 3, 'monthly', 10, 'interviews', 30, 'document', 'proof', 'template', true),
  ('00000000-0000-4000-a000-000000000004', 'Get your first paying customer',
   'Sell your product or service to one real customer and record the sale.',
   '{wealth}', 4, 'quarterly', 1, 'paying customer', 60, 'screenshot', 'proof', 'template', true),
  ('00000000-0000-4000-a000-000000000005', 'Work out 4 times a week for 6 weeks',
   'Any training you enjoy counts. Build up gradually and rest when you need to.',
   '{body}', 3, 'quarterly', 24, 'workouts', 42, 'photo', 'proof', 'template', true),
  ('00000000-0000-4000-a000-000000000006', 'Walk 8,000 steps daily for 30 days',
   'Reach 8,000 steps each day for a month.',
   '{body}', 2, 'monthly', 30, 'days', 30, 'screenshot', 'proof', 'template', true),
  ('00000000-0000-4000-a000-000000000007', 'Keep a consistent sleep schedule for 21 days',
   'Pick a bedtime and a wake time and stay within 30 minutes of both.',
   '{body}', 2, 'monthly', 21, 'nights', 21, 'reflection', 'self', 'template', true),
  ('00000000-0000-4000-a000-000000000008', 'Read one book this month',
   'Finish one book, then write a short summary and 3 practical lessons.',
   '{mind}', 2, 'monthly', 1, 'book', 30, 'book_summary', 'proof', 'template', true),
  ('00000000-0000-4000-a000-000000000009', 'Practise a new language for 30 days',
   'Study or speak for at least 15 minutes a day.',
   '{mind}', 2, 'monthly', 30, 'sessions', 30, 'reflection', 'self', 'template', true),
  ('00000000-0000-4000-a000-000000000010', 'Give a 5-minute talk to a real audience',
   'Prepare and deliver a short talk to friends, a class, a team or a club.',
   '{mind,heart}', 3, 'monthly', 1, 'talk', 30, 'photo', 'proof', 'template', true),
  ('00000000-0000-4000-a000-000000000011', 'Daily reflection or prayer for 21 days',
   'Spend 10 quiet minutes each day in the practice that fits your own path.',
   '{spirit}', 1, 'monthly', 21, 'days', 21, 'reflection', 'self', 'template', true),
  ('00000000-0000-4000-a000-000000000012', 'Write 3 things you are grateful for, 30 days',
   'Each evening, write down three specific things you are grateful for.',
   '{spirit}', 1, 'monthly', 30, 'entries', 30, 'reflection', 'self', 'template', true),
  ('00000000-0000-4000-a000-000000000013', 'Serve someone else four times this month',
   'Volunteer, help a neighbour, or support someone who needs it. Reflect on each time.',
   '{spirit,heart}', 2, 'monthly', 4, 'acts of service', 30, 'reflection', 'proof', 'template', true),
  ('00000000-0000-4000-a000-000000000014', 'Journal for 14 days',
   'Write for 10 minutes a day about what you felt and why.',
   '{heart}', 1, 'weekly', 14, 'entries', 14, 'reflection', 'self', 'template', true),
  ('00000000-0000-4000-a000-000000000015', 'Have 4 unhurried conversations with people who matter',
   'One real conversation a week with family or a close friend, phone away.',
   '{heart}', 2, 'monthly', 4, 'conversations', 30, 'reflection', 'proof', 'template', true),
  ('00000000-0000-4000-a000-000000000016', 'Write a one-page plan for one big dream',
   'Describe the dream, what it costs, the skills it needs and the first three steps.',
   '{freedom}', 2, 'monthly', 1, 'plan', 14, 'document', 'proof', 'template', true),
  ('00000000-0000-4000-a000-000000000017', 'Ship a personal project in 30 days',
   'Pick one small project and publish a finished version.',
   '{freedom,mind}', 3, 'monthly', 1, 'project shipped', 30, 'link', 'proof', 'template', true)
on conflict (id) do nothing;

-- What each template counts toward (badges read this tag, never the wording).
update public.challenges t set tag = v.tag
from (values
  ('00000000-0000-4000-a000-000000000001'::uuid, 'budget'),
  ('00000000-0000-4000-a000-000000000002', 'book'),
  ('00000000-0000-4000-a000-000000000003', 'none'),
  ('00000000-0000-4000-a000-000000000004', 'revenue'),
  ('00000000-0000-4000-a000-000000000005', 'workout'),
  ('00000000-0000-4000-a000-000000000006', 'none'),
  ('00000000-0000-4000-a000-000000000007', 'sleep'),
  ('00000000-0000-4000-a000-000000000008', 'book'),
  ('00000000-0000-4000-a000-000000000009', 'none'),
  ('00000000-0000-4000-a000-000000000010', 'none'),
  ('00000000-0000-4000-a000-000000000011', 'gratitude'),
  ('00000000-0000-4000-a000-000000000012', 'gratitude'),
  ('00000000-0000-4000-a000-000000000013', 'service'),
  ('00000000-0000-4000-a000-000000000014', 'gratitude'),
  ('00000000-0000-4000-a000-000000000015', 'none'),
  ('00000000-0000-4000-a000-000000000016', 'none'),
  ('00000000-0000-4000-a000-000000000017', 'none')
) as v (id, tag)
where t.id = v.id and t.is_template;

-- Special missions: one unlocks with each new level.
insert into public.challenges
  (id, title, description, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, verification_level, source, is_template, min_level, tag)
values
  ('00000000-0000-4000-a000-000000000102', 'Apprentice mission: teach what you are learning',
   'Pick one skill you have been building and teach it to another person in a prepared 30-minute session. Write down what teaching it showed you.',
   '{mind,heart}', 2, 'monthly', 1, 'session taught', 21, 'reflection', 'proof', 'template', true, 2, 'none'),
  ('00000000-0000-4000-a000-000000000103', 'Builder mission: build something useful and share it',
   'Make one finished thing that helps someone else — a tool, a guide, a small product, a piece of work — and put it where they can use it.',
   '{freedom,mind}', 3, 'quarterly', 1, 'thing shipped', 45, 'link', 'proof', 'template', true, 3, 'none'),
  ('00000000-0000-4000-a000-000000000104', 'Achiever mission: thirty balanced days',
   'For thirty days, do one deliberate thing each day for your body, one for your mind and one for your spirit. Log each day you kept all three.',
   '{body,mind,spirit}', 3, 'monthly', 30, 'balanced days', 30, 'reflection', 'proof', 'template', true, 4, 'none'),
  ('00000000-0000-4000-a000-000000000105', 'Strategist mission: write your five-year plan',
   'Write a plan for the next five years across all six pillars: where you want to be, what it takes, and the first step for each. Review it with someone you trust.',
   '{freedom,wealth}', 3, 'monthly', 1, 'plan', 30, 'document', 'proof', 'template', true, 5, 'none'),
  ('00000000-0000-4000-a000-000000000106', 'Creator mission: publish ten pieces of your own work',
   'Publish ten pieces of original work — writing, video, code, art, music — where other people can find them.',
   '{mind,freedom}', 4, 'quarterly', 10, 'pieces published', 90, 'link', 'proof', 'template', true, 6, 'none'),
  ('00000000-0000-4000-a000-000000000107', 'Visionary mission: mentor someone for eight weeks',
   'Meet one person every week for eight weeks and help them toward a goal of theirs. Reflect on each session.',
   '{heart,spirit}', 4, 'quarterly', 8, 'mentoring sessions', 60, 'reflection', 'proof', 'template', true, 7, 'service'),
  ('00000000-0000-4000-a000-000000000108', 'Master mission: run a workshop for ten people',
   'Design and run a workshop that teaches ten or more people something you have mastered.',
   '{mind,heart}', 4, 'quarterly', 1, 'workshop', 60, 'photo', 'proof', 'template', true, 8, 'none'),
  ('00000000-0000-4000-a000-000000000109', 'Legacy mission: start something that outlasts you',
   'Launch an initiative that keeps helping people without you in the room — a group, a fund, a programme, a body of work. Document how it runs.',
   '{spirit,heart,freedom}', 5, 'annual', 1, 'initiative launched', 180, 'document', 'proof', 'template', true, 9, 'service'),
  ('00000000-0000-4000-a000-000000000110', 'Ascended mission: carry others up',
   'For ninety days, spend time each day helping the people around you rise: coaching, encouraging, opening doors. Log each day you did.',
   '{heart,freedom}', 5, 'quarterly', 90, 'days', 90, 'reflection', 'proof', 'template', true, 10, 'service')
on conflict (id) do update
  set title = excluded.title, description = excluded.description, pillars = excluded.pillars, difficulty = excluded.difficulty,
      cadence = excluded.cadence, target_value = excluded.target_value, unit = excluded.unit, duration_days = excluded.duration_days,
      proof_type = excluded.proof_type, min_level = excluded.min_level, tag = excluded.tag;
