// Stand-in AI provider that answers the way a real one does when the account has no
// credit. Every AI feature must then fall back to ASCEND's built-in answers.
//
// One suite needs a provider that works, for the translation of a member's saved text:
//   POST /__mode          "quota" (the default above), "translate" or "busy" (a 500)
//   POST /__translations  a JSON object { "stored text": "its translation" }; a text that is
//                         not in it comes back unchanged, marked as already in the language
//   GET  /__log           every translation request so far: the instructions and the texts sent
// In "translate" mode only translation requests are answered; any other request gets a 500.
const http = require('http');
let mode = 'quota', dict = {}, log = [];
http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (req.url === '/__mode') { mode = body.trim() || 'quota'; return json(200, { mode }); }
    if (req.url === '/__translations') { try { dict = JSON.parse(body); } catch { dict = {}; } return json(200, { entries: Object.keys(dict).length }); }
    if (req.url === '/__log') return json(200, log);
    if (mode === 'quota') return json(429, { error: { message: 'You exceeded your current quota, please check your plan and billing details.', type: 'insufficient_quota', code: 'insufficient_quota' } });
    let sent = {}; try { sent = JSON.parse(body); } catch {}
    const said = (role) => String((sent.messages || []).find((m) => m.role === role)?.content || '');
    const marker = 'Texts to check and translate, as JSON:';
    if (mode !== 'translate' || !said('user').startsWith(marker)) return json(500, { error: { message: 'The server had an error while processing your request.', type: 'server_error' } });
    let items = []; try { items = JSON.parse(said('user').slice(marker.length)); } catch {}
    log.push({ system: said('system'), raw: said('user'), items });
    const answer = items.map((i) => (Object.prototype.hasOwnProperty.call(dict, i.text) ? { id: i.id, already_in_target: false, text: dict[i.text] } : { id: i.id, already_in_target: true, text: i.text }));
    // A careless provider: an id that was never sent, and the first id a second time with other words.
    answer.push({ id: '999', already_in_target: false, text: 'Not asked for' });
    if (items[0]) answer.push({ id: items[0].id, already_in_target: false, text: 'Sent twice' });
    json(200, { id: 'chatcmpl-test', object: 'chat.completion', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify({ items: answer }) } }] });
  });
}).listen(4010, '127.0.0.1', () => console.log('mock ai up'));
