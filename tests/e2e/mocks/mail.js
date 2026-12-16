const http = require('http'); const calls = []; let mode = 'ok';
http.createServer((req, res) => {
  if (req.url === '/calls') return res.end(JSON.stringify(calls));
  if (req.url.startsWith('/mode/')) { mode = req.url.slice(6); return res.end('ok'); }
  const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => {
    calls.push({ path: req.url, auth: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks).toString() || '{}') });
    res.setHeader('content-type', 'application/json');
    if (mode === 'ok') return res.end(JSON.stringify({ id: 'email_1' }));
    res.statusCode = 403; res.end(JSON.stringify({ statusCode: 403, name: 'validation_error', message: 'The ascend.example domain is not verified. Please, add and verify your domain.' }));
  });
}).listen(4030, '127.0.0.1', () => console.log('mock mail up'));
