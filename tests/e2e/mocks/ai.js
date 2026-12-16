// Stand-in AI provider that answers the way a real one does when the account has no
// credit. Every AI feature must then fall back to ASCEND's built-in answers.
const http = require('http');
http.createServer((req, res) => {
  req.resume();
  req.on('end', () => {
    res.writeHead(429, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'You exceeded your current quota, please check your plan and billing details.', type: 'insufficient_quota', code: 'insufficient_quota' } }));
  });
}).listen(4010, '127.0.0.1', () => console.log('mock ai up'));
