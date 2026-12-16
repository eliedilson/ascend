// Stand-in push service: records what the server sends. /gone/* answers 410, /fail/* answers 500.
const https = require('https'); const fs = require('fs');
const calls = [];
const handler = (port) => (req, res) => {
  if (req.url === '/calls') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(calls)); }
  if (req.url === '/reset') { calls.length = 0; return res.end('ok'); }
  const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => {
    calls.push({ port, path: req.url, method: req.method, auth: req.headers.authorization || '', encoding: req.headers['content-encoding'] || '', ttl: req.headers.ttl || '', body: Buffer.concat(chunks).toString('base64') });
    res.statusCode = req.url.startsWith('/gone/') ? 410 : req.url.startsWith('/fail/') ? 500 : 201; res.end();
  });
};
const opts = { key: fs.readFileSync(process.env.E2E_OUT + '/push.key'), cert: fs.readFileSync(process.env.E2E_OUT + '/push.crt') };
https.createServer(opts, handler(4443)).listen(4443, '127.0.0.1');
https.createServer(opts, handler(4444)).listen(4444, '127.0.0.1');   // a host the app must never call
console.log('mock push up');
