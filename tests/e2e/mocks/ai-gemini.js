// Stand-in for Google's Gemini API. It answers the admin health check correctly until it is
// told otherwise: POST /__mode with "ok", "badkey" or "noschema" (rejects a request that
// carries an enforced schema, as an older model would). GET /__count returns how many real
// requests it has received, GET /__last the last request body and whether the key header came.
const http = require('http');
let mode = 'ok', count = 0, last = null;
http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (req.url === '/__mode') { mode = body.trim(); return json(200, { mode }); }
    if (req.url === '/__count') return json(200, { count });
    if (req.url === '/__last') return json(200, last);
    count++;
    let sent = {}; try { sent = JSON.parse(body); } catch {}
    last = { url: req.url, key: Boolean(req.headers['x-goog-api-key']), keyInUrl: /key=/.test(req.url), enforced: Boolean(sent.generationConfig && sent.generationConfig.responseJsonSchema), system: String(sent.systemInstruction?.parts?.[0]?.text || '').slice(0, 4000), pictures: (sent.contents?.[0]?.parts || []).filter((p) => p.inlineData).map((p) => ({ type: p.inlineData.mimeType, size: String(p.inlineData.data || '').length })), said: (sent.contents?.[0]?.parts || []).filter((p) => typeof p.text === 'string').map((p) => p.text).join('').slice(-6000) };
    if (mode === 'badkey') return json(400, { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } });
    if (mode === 'noschema' && last.enforced) return json(400, { error: { code: 400, message: 'Invalid JSON payload received. Unknown name "responseJsonSchema"', status: 'INVALID_ARGUMENT' } });
    json(200, { candidates: [{ content: { role: 'model', parts: [{ text: '{"ok":true,"reply":"I read what you attached."}' }] }, finishReason: 'STOP' }], usageMetadata: {} });
  });
}).listen(4012, '127.0.0.1', () => console.log('mock gemini up'));
