// Stand-in for Supabase Storage, for the stages that need files (the Library's own books).
// The local stack has the storage schema (buckets, objects, their row-level security) but no
// Storage service; this is the small part of that service the app uses, on port 4050, reached
// through the gateway at /storage/v1.
//
// Who may do what is NOT decided here: every request is run against storage.objects in the
// real database as the caller (their role and id, from their token), so the policies in
// supabase/migrations decide, exactly as they do in production. Only the bytes live here, in
// memory. A bucket's size limit and allowed file types are enforced as the real service does.
//
//   POST|PUT /object/<bucket>/<path>            upload (x-upsert: true replaces)
//   GET      /object/<bucket>/<path>            download, as the caller
//   POST     /object/sign/<bucket>/<path>       one signed address      { expiresIn }
//   POST     /object/sign/<bucket>              several                 { expiresIn, paths }
//   GET      /object/sign/<bucket>/<path>?token download by signed address, no session needed
//   DELETE   /object/<bucket>                   remove                  { prefixes }
//   POST     /object/list/<bucket>              list one folder         { prefix }
const http = require('http');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const PORT = 4050;
const SECRET = 'super-secret-jwt-token-with-at-least-32-characters-long';
const files = new Map(); // "<bucket>/<name>" → { type, data }

// One statement, run as the caller inside a transaction. Values travel as psql variables, never inside the SQL text.
function sql(statement, vars = {}, who = null) {
  const args = ['-h', '127.0.0.1', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'];
  const all = { ...vars, claims: JSON.stringify(who ? { role: who.role, sub: who.sub ?? '' } : {}), sub: who?.sub ?? '', role: who?.role ?? 'postgres' };
  for (const [k, v] of Object.entries(all)) args.push('-v', `${k}=${v}`);
  const input = `begin;\nselect set_config('request.jwt.claims', :'claims', true) as c1, set_config('request.jwt.claim.sub', :'sub', true) as c2, set_config('request.jwt.claim.role', :'role', true) as c3 \\gset\n${who ? "select set_config('role', :'role', true) as c4 \\gset\n" : ''}${statement};\ncommit;\n`;
  return execFileSync('psql', args, { input, env: { ...process.env, PGPASSWORD: 'postgres' }, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
}
const rows = (statement, vars, who) => { try { return JSON.parse(sql(statement, vars, who) || 'null'); } catch (e) { return { failed: String(e.stderr || e.message).split('\n')[0] }; } };

function caller(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || req.headers.apikey || '';
  const [head, body, sig] = token.split('.');
  if (!head || !body || !sig) return null;
  const good = crypto.createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url');
  if (good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return null;
  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (claims.exp && claims.exp * 1000 < Date.now()) return null;
    const role = ['anon', 'authenticated', 'service_role'].includes(claims.role) ? claims.role : 'anon';
    return { role, sub: /^[0-9a-f-]{36}$/.test(claims.sub || '') ? claims.sub : null };
  } catch { return null; }
}
// As long as the real service's signed addresses (a token of several hundred characters), so nothing in the app can rely on them being short.
const sign = (key, exp) => `${exp}.${crypto.createHmac('sha256', SECRET).update(`${key}:${exp}`).digest('base64url')}.${'p'.repeat(600)}`;
const signedOk = (key, token) => { const [exp] = String(token || '').split('.'); return Number(exp) * 1000 > Date.now() && sign(key, exp) === token; };
const visible = (bucket, name, who) => { const r = rows(`select coalesce(json_agg(id), '[]') from storage.objects where bucket_id = :'bucket' and name = :'name'`, { bucket, name }, who); return Array.isArray(r) && r.length > 0; };

http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(type === 'application/json' && !Buffer.isBuffer(body) ? JSON.stringify(body) : body); };
    const refuse = (code, error, message) => send(code === 404 ? 400 : code, { statusCode: String(code), error, message });
    try {
      const url = new URL(req.url, 'http://x');
      const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if (url.pathname === '/health') return send(200, { ok: true });
      if (parts[0] !== 'object') return refuse(404, 'not_found', 'Not found');
      const data = Buffer.concat(chunks);
      const json = () => { try { return JSON.parse(data.toString() || '{}'); } catch { return {}; } };

      // A signed address needs no session: the signature is the permission.
      if (req.method === 'GET' && parts[1] === 'sign') {
        const key = parts.slice(2).join('/');
        const file = files.get(key);
        if (!signedOk(key, url.searchParams.get('token')) || !file) return refuse(400, 'InvalidJWT', 'The signed address is not valid or has expired');
        return send(200, file.data, file.type);
      }

      const who = caller(req);
      if (!who) return refuse(401, 'Unauthorized', 'Invalid token');

      if (req.method === 'POST' && parts[1] === 'sign') {
        const bucket = parts[2]; const body = json(); const exp = Math.floor(Date.now() / 1000) + Math.max(1, Number(body.expiresIn) || 60);
        // The client encodes the address itself.
        const address = (name) => `/object/sign/${bucket}/${name}?token=${sign(`${bucket}/${name}`, exp)}`;
        if (parts.length > 3) {
          const name = parts.slice(3).join('/');
          return visible(bucket, name, who) ? send(200, { signedURL: address(name) }) : refuse(404, 'not_found', 'Object not found');
        }
        return send(200, (Array.isArray(body.paths) ? body.paths : []).map((name) => (visible(bucket, String(name), who) ? { path: name, signedURL: address(String(name)), error: null } : { path: name, signedURL: null, error: 'Either the object does not exist or you do not have access to it' })));
      }

      if (req.method === 'POST' && parts[1] === 'list') {
        const bucket = parts[2]; const prefix = String(json().prefix || '').replace(/^\/+|\/+$/g, '');
        const found = rows(`select coalesce(json_agg(json_build_object('id', id, 'name', name) order by name), '[]') from storage.objects where bucket_id = :'bucket' and (:'prefix' = '' or left(name, char_length(:'prefix') + 1) = :'prefix' || '/')`, { bucket, prefix }, who);
        if (!Array.isArray(found)) return refuse(403, 'Unauthorized', found.failed);
        const out = new Map();
        for (const o of found) {
          const rest = prefix ? o.name.slice(prefix.length + 1) : o.name;
          const [first, ...deeper] = rest.split('/');
          // A folder has no id; a file has one.
          if (deeper.length) { if (!out.has(first)) out.set(first, { name: first, id: null }); } else out.set(first, { name: first, id: o.id, metadata: {} });
        }
        return send(200, [...out.values()]);
      }

      if (req.method === 'DELETE' && parts.length === 2) {
        const bucket = parts[1]; const names = (json().prefixes || []).map(String);
        const gone = rows(`with d as (delete from storage.objects where bucket_id = :'bucket' and name in (select jsonb_array_elements_text(:'names'::jsonb)) returning name) select coalesce(json_agg(name), '[]') from d`, { bucket, names: JSON.stringify(names) }, who);
        if (!Array.isArray(gone)) return refuse(403, 'Unauthorized', gone.failed);
        for (const name of gone) files.delete(`${bucket}/${name}`);
        return send(200, gone.map((name) => ({ name, bucket_id: bucket })));
      }

      const bucket = parts[1] === 'authenticated' ? parts[2] : parts[1];
      const name = parts.slice(parts[1] === 'authenticated' ? 3 : 2).join('/');
      if (!bucket || !name) return refuse(404, 'not_found', 'Not found');
      const key = `${bucket}/${name}`;

      if (req.method === 'GET') {
        const file = files.get(key);
        if (!file || !visible(bucket, name, who)) return refuse(404, 'not_found', 'Object not found');
        return send(200, file.data, file.type);
      }

      if (req.method === 'POST' || req.method === 'PUT') {
        const type = String(req.headers['content-type'] || 'application/octet-stream').split(';')[0].trim();
        if (type === 'multipart/form-data') return refuse(400, 'unsupported', 'This stand-in takes the file as the request body');
        const rule = rows(`select coalesce(json_agg(json_build_object('max', file_size_limit, 'types', allowed_mime_types)), '[]') from storage.buckets where id = :'bucket'`, { bucket });
        if (!Array.isArray(rule) || !rule.length) return refuse(404, 'Bucket not found', 'Bucket not found');
        if (rule[0].max && data.length > rule[0].max) return refuse(413, 'Payload too large', 'The object exceeded the maximum allowed size');
        if (Array.isArray(rule[0].types) && rule[0].types.length && !rule[0].types.includes(type)) return refuse(415, 'invalid_mime_type', `mime type ${type} is not supported`);
        const exists = rows(`select coalesce(json_agg(id), '[]') from storage.objects where bucket_id = :'bucket' and name = :'name'`, { bucket, name });
        let made;
        if (Array.isArray(exists) && exists.length) {
          if (req.method === 'POST' && req.headers['x-upsert'] !== 'true') return refuse(409, 'Duplicate', 'The resource already exists');
          made = rows(`with u as (update storage.objects set name = name where bucket_id = :'bucket' and name = :'name' returning id) select coalesce(json_agg(id), '[]') from u`, { bucket, name }, who);
        } else {
          made = rows(`with i as (insert into storage.objects (bucket_id, name) values (:'bucket', :'name') returning id) select coalesce(json_agg(id), '[]') from i`, { bucket, name }, who);
        }
        if (!Array.isArray(made) || !made.length) return refuse(403, 'Unauthorized', 'new row violates row-level security policy');
        files.set(key, { type, data });
        return send(200, { Id: made[0], Key: key });
      }
      return refuse(404, 'not_found', 'Not found');
    } catch (e) {
      send(500, { statusCode: '500', error: 'Internal', message: String(e.message).slice(0, 200) });
    }
  });
}).listen(PORT, '127.0.0.1', () => console.log('storage stand-in on http://127.0.0.1:' + PORT));
