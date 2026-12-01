// Server lokal untuk uji: node dev.js (Vercel tidak memakai file ini)
const http = require('http'), fs = require('fs'), path = require('path');
const handler = require('./api/index.js');
const types = { '.css': 'text/css', '.js': 'text/javascript' };
http.createServer((req, res) => {
  if (req.url.startsWith('/assets/')) {
    const f = path.join(__dirname, 'public', path.normalize(req.url.split('?')[0]).replace(/^(\.\.[/\\])+/, ''));
    if (fs.existsSync(f)) { res.setHeader('Content-Type', types[path.extname(f)] || 'text/plain'); return res.end(fs.readFileSync(f)); }
  }
  handler(req, res);
}).listen(process.env.PORT || 3000, '127.0.0.1');
