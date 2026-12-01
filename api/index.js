'use strict';
const core = require('../lib/core');
const pages = require('../lib/pages');

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 50 * 1024) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()))));
    req.on('error', reject);
  });
}

module.exports = async (req, res) => {
  const ctx = { req, res, method: req.method, query: new URL(req.url, 'http://x').searchParams, body: {} };
  try {
    ctx.sess = core.loadSession(req);
    if (ctx.method === 'POST') ctx.body = await readBody(req);
    else if (ctx.method !== 'GET' && ctx.method !== 'HEAD') return core.send(ctx, 405, 'Method tidak diizinkan.');
    const p = ctx.query.get('p') || 'dashboard';
    if (!Object.prototype.hasOwnProperty.call(pages, p)) return core.send(ctx, 404, 'Halaman tidak ditemukan.');
    await pages[p](ctx);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) { res.statusCode = 500; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('Terjadi kesalahan server. Cek log deployment.'); }
  }
};
