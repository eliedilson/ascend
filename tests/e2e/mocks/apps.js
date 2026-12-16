// Stand-in Strava, Fitbit and Open Library for local tests. State is set through POST /control.
const http = require('http');
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
let S;
const reset = () => (S = {
  calls: [],
  strava: { mode: 'ok', athlete: 111, scope: 'read,activity:read', activities: [] },
  fitbit: { mode: 'ok', user: 'FB1', scope: 'activity sleep', activities: [], sleep: [], refresh: 'fb-refresh-1', n: 1, refreshMode: 'ok' },
  ol: { users: {}, search: [] },
});
reset();
const send = (res, code, body, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...headers }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
http.createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => (raw += d)).on('end', () => {
    const u = new URL(req.url, 'http://x');
    const p = u.pathname, q = u.searchParams;
    const form = new URLSearchParams(raw);
    let json = {}; try { json = JSON.parse(raw); } catch {}
    if (p === '/control') { if (json.reset) reset(); else for (const k of Object.keys(json)) Object.assign(S[k], json[k]); return send(res, 200, { ok: true }); }
    if (p === '/calls') return send(res, 200, S.calls);
    S.calls.push({ method: req.method, path: p, auth: req.headers.authorization || null, body: raw.slice(0, 300), query: u.search });
    // ── Strava
    if (p === '/strava/oauth/authorize') {
      const back = new URL(q.get('redirect_uri'));
      back.searchParams.set('state', q.get('state'));
      if (S.strava.mode === 'deny') back.searchParams.set('error', 'access_denied');
      else { back.searchParams.set('code', 'strava-code-' + S.strava.athlete); back.searchParams.set('scope', S.strava.scope); }
      return send(res, 302, '', { Location: back.toString() });
    }
    if (p === '/strava/oauth/token') {
      if (json.client_id !== 'sid' || json.client_secret !== 'ssecret') return send(res, 401, { message: 'bad client' });
      if (json.grant_type === 'refresh_token') return S.strava.mode === 'revoked' ? send(res, 400, { message: 'Bad Request' }) : send(res, 200, { access_token: 'strava-access-2', refresh_token: 'strava-refresh-2', expires_at: Math.floor(Date.now() / 1000) + 21600 });
      return send(res, 200, { access_token: 'strava-access-1', refresh_token: 'strava-refresh-1', expires_at: Math.floor(Date.now() / 1000) + 21600, athlete: { id: S.strava.athlete, firstname: 'Ada', lastname: 'Runner' } });
    }
    if (p === '/strava/api/athlete/activities') {
      if (!/^Bearer strava-access-/.test(req.headers.authorization || '') || S.strava.mode === 'revoked') return send(res, 401, { message: 'Authorization Error' });
      if (S.strava.mode === 'down') return send(res, 500, { message: 'oops' });
      return send(res, 200, q.get('page') === '1' ? S.strava.activities : []);
    }
    if (p === '/strava/oauth/deauthorize') return send(res, 200, { access_token: 'x' });
    // ── Fitbit
    if (p === '/fitbit/oauth2/authorize') {
      const back = new URL(q.get('redirect_uri')); back.searchParams.set('state', q.get('state'));
      if (S.fitbit.mode === 'deny') { back.searchParams.set('error', 'access_denied'); } else back.searchParams.set('code', 'fitbit-code');
      return send(res, 302, '', { Location: back.toString() });
    }
    if (p === '/fitbit/oauth2/token') {
      if (req.headers.authorization !== 'Basic ' + Buffer.from('fid:fsecret').toString('base64')) return send(res, 401, { errors: [{ errorType: 'invalid_client' }] });
      if (form.get('grant_type') === 'refresh_token') {
        if (S.fitbit.refreshMode !== 'ok' || form.get('refresh_token') !== S.fitbit.refresh) return send(res, 400, { errors: [{ errorType: 'invalid_grant' }] });
        S.fitbit.n++; S.fitbit.refresh = 'fb-refresh-' + S.fitbit.n;
      }
      return send(res, 200, { access_token: 'fb-access-' + S.fitbit.n, refresh_token: S.fitbit.refresh, expires_in: 28800, user_id: S.fitbit.user, scope: S.fitbit.scope });
    }
    if (p.startsWith('/fitbit/1')) {
      if (req.headers.authorization !== 'Bearer fb-access-' + S.fitbit.n) return send(res, 401, { errors: [{ errorType: 'expired_token' }] });
      if (p.includes('/activities/list.json')) return send(res, 200, { activities: S.fitbit.activities });
      if (p.includes('/sleep/date/')) return S.fitbit.scope.includes('sleep') ? send(res, 200, { sleep: S.fitbit.sleep }) : send(res, 403, { errors: [{ errorType: 'insufficient_scope' }] });
    }
    if (p === '/fitbit/oauth2/revoke') return send(res, 200, {});
    // ── Open Library
    let m = p.match(/^\/ol\/people\/([^/]+)\/books\/already-read\.json$/);
    if (m) {
      const user = S.ol.users[decodeURIComponent(m[1]).toLowerCase()];
      if (!user) return send(res, 404, { error: 'not found' });
      if (user === 'private') return send(res, 403, { error: 'Shelf already-read not found or not accessible' });
      return send(res, 200, { page: 1, reading_log_entries: q.get('page') === '1' ? user : [] });
    }
    if (p === '/ol/search.json') return S.ol.search === 'down' ? send(res, 503, 'down') : send(res, 200, { docs: S.ol.search.filter((d) => d.title.toLowerCase().includes(q.get('q').toLowerCase())) });
    send(res, 404, { error: 'unknown ' + p });
  });
}).listen(4020, '127.0.0.1', () => console.log('mock apps on 4020'));
