// Stand-in for the two ways ASCEND can send the operator a WhatsApp notice: CallMeBot
// (GET /whatsapp.php?phone=&text=&apikey=) and Meta's WhatsApp Cloud API (POST …/messages).
// It answers both with 200 and remembers every request: GET /__count returns how many came,
// GET /__last the last one, GET /__all every one, and POST /__reset forgets them.
const http = require('http');
let calls = [], telegram = [];
http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/__count') return json(200, { count: calls.length });
    if (url.pathname === '/__last') return json(200, calls[calls.length - 1] ?? null);
    if (url.pathname === '/__all') return json(200, calls);
    if (url.pathname === '/__telegram') return json(200, telegram);
    if (url.pathname === '/__reset') { calls = []; telegram = []; return json(200, { count: 0 }); }
    // Telegram's bot API (POST /bot<token>/sendMessage), kept apart from the WhatsApp count.
    if (/^\/bot[^/]+\/sendMessage$/.test(url.pathname)) { let m = null; try { m = JSON.parse(body); } catch {} telegram.push({ method: req.method, chat: m?.chat_id ?? null, text: m?.text ?? null }); return json(200, { ok: true, result: { message_id: 1 } }); }
    if (url.pathname !== '/whatsapp.php' && !url.pathname.endsWith('/messages')) return json(404, { error: 'not found' });
    let sent = null; try { sent = body ? JSON.parse(body) : null; } catch {}
    const text = url.searchParams.get('text') ?? sent?.template?.components?.[0]?.parameters?.[0]?.text ?? null;
    calls.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), text, body: sent, auth: Boolean(req.headers.authorization) });
    if (url.pathname === '/whatsapp.php') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('Message queued. You will receive it in a few seconds.'); }
    json(200, { messaging_product: 'whatsapp', messages: [{ id: 'wamid.test' }] });
  });
}).listen(4060, '127.0.0.1', () => console.log('mock whatsapp up'));
