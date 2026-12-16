// Stand-in for Anthropic. It answers the admin health check correctly until it is told to
// behave like an account with no credit: POST /__mode with "ok" or "nocredit".
// GET /__count returns how many real requests it has received.
const http = require('http');
let mode = 'ok', count = 0;
http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (req.url === '/__mode') { mode = body.trim(); return json(200, { mode }); }
    if (req.url === '/__count') return json(200, { count });
    count++;
    if (mode === 'nocredit') return json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.' } });
    json(200, { id: 'msg_test', type: 'message', role: 'assistant', model: 'test', content: [{ type: 'text', text: '{"ok":true}' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
  });
}).listen(4011, '127.0.0.1', () => console.log('mock anthropic up'));
