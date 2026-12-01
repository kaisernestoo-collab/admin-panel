'use strict';
const mysql = require('mysql2/promise');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const cfg = require('./config');

/* ---------- DB ---------- */
let pool;
function db() {
  if (!pool) {
    for (const k of ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASS', 'SESSION_SECRET'])
      if (!process.env[k]) throw new Error('Env ' + k + ' belum diisi');
    if (process.env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET minimal 32 karakter');
    pool = mysql.createPool({
      host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER, password: process.env.DB_PASS, database: process.env.DB_NAME,
      charset: 'utf8mb4', waitForConnections: true, connectionLimit: 2, connectTimeout: 8000,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' } : undefined,
    });
  }
  return pool;
}
async function q(sql, params = []) { const [r] = await db().execute(sql, params); return r; }

/* ---------- Helpers ---------- */
const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '$' + String(Math.trunc(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const num = (n) => String(Math.trunc(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const labelFaction = (id) => (id === 0 ? '-' : cfg.factions[id] || 'Faction #' + id);
const labelJob = (id) => (id === 0 ? '-' : cfg.jobs[id] || 'Job #' + id);
const likeEsc = (s) => '%' + s.replace(/[\\%_]/g, '\\$&') + '%';

/* ---------- Session stateless (cookie bertanda tangan HMAC) ---------- */
const hmac = (s) => crypto.createHmac('sha256', process.env.SESSION_SECRET).update(s).digest('base64url');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
function loadSession(req) {
  const raw = readCookie(req, 'nx');
  if (raw) {
    const [p, sig] = raw.split('.');
    if (p && sig) {
      const exp = Buffer.from(hmac(p)); const got = Buffer.from(sig);
      if (exp.length === got.length && crypto.timingSafeEqual(exp, got)) {
        try { return JSON.parse(Buffer.from(p, 'base64url').toString()); } catch (_) { /* abaikan */ }
      }
    }
  }
  return { sid: crypto.randomBytes(16).toString('hex') };
}
const csrfToken = (ctx) => hmac('csrf:' + ctx.sess.sid);
const csrfField = (ctx) => `<input type="hidden" name="_csrf" value="${csrfToken(ctx)}">`;
function csrfOk(ctx) {
  const t = String(ctx.body._csrf || ''); const x = csrfToken(ctx);
  return t.length === x.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(x));
}
function flash(ctx, type, msg) { (ctx.sess.f = ctx.sess.f || []).push([type, msg]); }

function finish(ctx, status, headers, body) {
  const p = b64(ctx.sess);
  const secure = process.env.VERCEL || (ctx.req.headers['x-forwarded-proto'] === 'https') ? '; Secure' : '';
  ctx.res.setHeader('Set-Cookie', `nx=${p}.${hmac(p)}; Path=/; HttpOnly; SameSite=Strict${secure}`);
  ctx.res.setHeader('X-Frame-Options', 'DENY');
  ctx.res.setHeader('X-Content-Type-Options', 'nosniff');
  ctx.res.setHeader('Referrer-Policy', 'same-origin');
  ctx.res.setHeader('Cache-Control', 'no-store');
  ctx.res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:");
  for (const [k, v] of Object.entries(headers)) ctx.res.setHeader(k, v);
  ctx.res.statusCode = status;
  ctx.res.end(body);
}
const send = (ctx, status, html) => finish(ctx, status, { 'Content-Type': 'text/html; charset=utf-8' }, html);
const redirect = (ctx, url) => finish(ctx, 302, { Location: url }, '');

/* ---------- Auth ---------- */
const clientIp = (req) => String(req.headers['x-real-ip'] || (req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || '0.0.0.0').trim().slice(0, 45);
const DUMMY = bcrypt.hashSync('dummy-password', 10); // supaya waktu respons sama saat akun tidak ada

async function adminLevelOfUcp(ucp) {
  const r = await q('SELECT COALESCE(MAX(Char_Admin),0) AS l FROM player_characters WHERE Char_UCP = ?', [ucp]);
  return Number(r[0].l);
}
async function attemptLogin(ctx, ucp, pass) {
  const ip = clientIp(ctx.req);
  const fails = await q("SELECT COUNT(*) AS n FROM panel_login_attempts WHERE success=0 AND created_at > (NOW() - INTERVAL 15 MINUTE) AND (ip=? OR ucp=?)", [ip, ucp]);
  if (Number(fails[0].n) >= cfg.maxLoginFail) return 'Terlalu banyak percobaan gagal. Coba lagi 15 menit lagi.';
  const rows = await q('SELECT UCP, Password, Blocked FROM player_ucp WHERE UCP = ? LIMIT 1', [ucp]);
  const row = rows[0];
  // PHP password_hash memakai prefix $2y$; bcryptjs memakai $2a$ (algoritma identik)
  const hash = row ? String(row.Password).replace(/^\$2y\$/, '$2a$') : DUMMY;
  let ok = false; try { ok = await bcrypt.compare(pass, hash); } catch (_) { ok = false; }
  ok = ok && !!row;
  const level = ok ? await adminLevelOfUcp(row.UCP) : 0;
  const allowed = ok && Number(row.Blocked) === 0 && level >= cfg.levelView;
  await q('INSERT INTO panel_login_attempts (ucp, ip, success) VALUES (?,?,?)', [ucp.slice(0, 22), ip, allowed ? 1 : 0]);
  if (!allowed) return 'UCP/password salah atau akun tidak punya akses panel.';
  ctx.sess = { sid: crypto.randomBytes(16).toString('hex'), u: row.UCP, iat: Date.now(), t: Date.now() };
  return '';
}
/** Level selalu diverifikasi ulang dari database; cookie hanya membawa identitas UCP. */
async function user(ctx) {
  if (ctx._user !== undefined) return ctx._user;
  ctx._user = null;
  const s = ctx.sess;
  if (s.u) {
    const now = Date.now();
    if (now - (s.t || 0) > cfg.idleMinutes * 60000 || now - (s.iat || 0) > cfg.absoluteHours * 3600000) { delete s.u; return null; }
    const r = await q('SELECT UCP, Blocked FROM player_ucp WHERE UCP = ?', [s.u]);
    if (r[0] && Number(r[0].Blocked) === 0) {
      const level = await adminLevelOfUcp(r[0].UCP);
      if (level >= cfg.levelView) { s.t = now; ctx._user = { ucp: r[0].UCP, level }; }
    }
  }
  return ctx._user;
}
async function requireLogin(ctx) {
  const u = await user(ctx);
  if (!u) { flash(ctx, 'err', 'Silakan login.'); redirect(ctx, '/?p=login'); return null; }
  return u;
}

/* ---------- Audit ---------- */
async function audit(conn, actor, action, target, field, oldV, newV, note, ip) {
  await conn.execute(
    'INSERT INTO panel_audit_logs (actor_ucp, actor_level, action, target_pid, target_name, field_name, old_value, new_value, note, ip) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [actor.ucp, actor.level, action, target ? target.pID : null, target ? target.Char_Name : null, field,
     oldV == null ? null : String(oldV).slice(0, 255), newV == null ? null : String(newV).slice(0, 255), String(note || '').slice(0, 255), ip]);
}

module.exports = { db, q, e, money, num, labelFaction, labelJob, likeEsc, loadSession, csrfField, csrfOk, flash, send, redirect, clientIp, attemptLogin, user, requireLogin, audit, cfg };
