const fs = require('fs'); const { execSync } = require('child_process');
const API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY;
const st = require(process.env.E2E_OUT + '/p7-state.json');
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, path, body) => { const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, text: (await r.text()).slice(0, 110) }; };
let fails = 0; const t = (n, ok, r) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + ' => ' + r.status + ' ' + r.text); if (!ok) fails++; };
(async () => {
  const tc = await token(st.cEmail), ta = await token(st.aEmail);
  const tpl = psql(`select id from challenges where is_template and author_id is null limit 1`);
  const rep = psql(`select id from reports_moderation limit 1`);
  const calls = [
    ['admin_overview', {}], ['admin_books_count', {}], ['admin_users', {}], ['admin_user', { p_user: st.a }], ['admin_reports', {}], ['admin_templates', {}], ['admin_squads', {}], ['admin_log', {}],
    ['admin_set_suspended', { p_user: st.b, p_suspend: true, p_reason: 'because I can' }], ['admin_set_admin', { p_user: st.c, p_grant: true }],
    ['admin_resolve_report', { p_report: rep, p_remove: false }], ['admin_retire_template', { p_id: tpl, p_retire: true }], ['admin_remove_template', { p_id: tpl }],
    ['admin_announce', { p_title: 'Hello all', p_body: 'I am not an admin at all.' }],
    ['admin_save_template', { p_id: null, p_title: 'Fake official', p_description: '', p_pillars: ['mind'], p_difficulty: 1, p_cadence: 'weekly', p_target: 1, p_unit: 'x', p_days: 3, p_proof: 'reflection', p_verification: 'self', p_min_level: 1, p_tag: null }],
    ['admin_payments', { p_status: 'pending' }], ['admin_decide_payment', { p_id: st.a, p_approve: true, p_reason: null, p_months: null }], ['admin_void_payment', { p_id: st.a, p_reason: 'x' }],
    ['admin_set_premium', { p_user: st.c, p_until: null, p_reason: 'x' }],
    ['admin_save_plan', { p_id: null, p_name: 'x', p_months: 1, p_price: 1, p_currency: 'EUR', p_active: true, p_sort: 0 }],
    ['admin_save_premium_config', { p_enabled: false, p_instructions: 'x', p_whatsapp: null }], ['admin_premium_overview', {}],
  ];
  for (const [fn, args] of calls) { const r = await rest(tc, 'POST', 'rpc/' + fn, args); t('member calls ' + fn, r.status === 403 && r.text.includes('admins only'), r); }
  for (const [fn, args] of calls.slice(0, 3)) { const r = await rest(null, 'POST', 'rpc/' + fn, args); t('signed-out calls ' + fn, r.status === 401 || r.status === 403, r); }
  for (const fn of ['require_admin', 'log_admin', 'last_active_at']) { const r = await rest(tc, 'POST', 'rpc/' + fn, fn === 'log_admin' ? { p_admin: st.c, p_action: 'x', p_type: 'user', p_target: st.c, p_detail: '' } : fn === 'last_active_at' ? { p_user: st.a } : {}); t('internal function closed: ' + fn, r.status === 403 || r.status === 404, r); }
  let r = await rest(tc, 'POST', 'platform_admins', { user_id: st.c }); t('member inserts self into platform_admins', r.status >= 400, r);
  r = await rest(tc, 'GET', 'platform_admins?select=user_id'); t('member reads platform_admins', r.status >= 400 || r.text === '[]', r);
  r = await rest(tc, 'GET', 'admin_actions?select=id'); t('member reads admin_actions', r.status >= 400 || r.text === '[]', r);
  r = await rest(ta, 'GET', 'admin_actions?select=id'); t('even an admin reads the log only through the function', r.status >= 400 || r.text === '[]', r);
  r = await rest(tc, 'PATCH', `profiles?id=eq.${st.b}`, { suspended_at: new Date().toISOString() }); t('member suspends someone directly', r.status >= 400 || r.text === '[]', r);
  r = await rest(tc, 'PATCH', `challenges?id=eq.${tpl}`, { retired_at: new Date().toISOString() }); t('member retires a template directly', r.status >= 400 || r.text === '[]', r);
  console.log('state unchanged:', psql(`select (select count(*) from platform_admins)||' admin, '||(select count(*) from profiles where suspended_at is not null)||' suspended, '||(select count(*) from challenges where title='Fake official')||' fake templates, '||(select count(*) from challenges where retired_at is not null)||' retired'`));
  // admin-side rules
  r = await rest(ta, 'POST', 'rpc/admin_set_suspended', { p_user: st.a, p_suspend: true, p_reason: 'suspending myself' }); t('admin cannot suspend self', r.text.includes('your own account'), r);
  r = await rest(ta, 'POST', 'rpc/admin_set_admin', { p_user: st.a, p_grant: false }); t('admin cannot drop own access', r.text.includes('your own admin access'), r);
  r = await rest(ta, 'POST', 'rpc/admin_set_suspended', { p_user: st.b, p_suspend: true, p_reason: 'x' }); t('suspension needs a real reason', r.text.includes('reason'), r);
  r = await rest(ta, 'POST', 'rpc/admin_save_template', { ...calls[14][1], p_title: 'Hard but self-checked', p_difficulty: 4 }); t('self-verified hard template refused', r.text.includes('self-verification'), r);
  r = await rest(ta, 'POST', 'rpc/admin_save_template', { ...calls[14][1], p_title: 'Bad pillar', p_pillars: ['money'] }); t('unknown pillar refused', r.text.includes('pillars are not valid'), r);
  r = await rest(ta, 'POST', 'rpc/admin_users', { p_query: "%' or 1=1 --", p_limit: 100000 }); t('odd search text is just text', r.status === 200 && r.text.includes('"total" : 0') || r.text.includes('"total": 0') || r.text.includes('"total":0'), r);
  r = await rest(ta, 'POST', 'rpc/admin_user', { p_user: st.b }); const full = await (await fetch(`${API}/rest/v1/rpc/admin_user`, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + ta, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_user: st.b }) })).text();
  t('account detail carries no private fields', !/money|mission_statement|goals|bio|spiritual|proof|target_value/.test(full), { status: 200, text: Object.keys(JSON.parse(full)).join(',') });
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
})();
