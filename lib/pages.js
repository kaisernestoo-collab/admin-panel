'use strict';
const C = require('./core');
const A = require('./actions');
const { q, e, money, num, labelFaction, labelJob, likeEsc, csrfField, csrfOk, flash, send, redirect, attemptLogin, requireLogin, cfg } = C;

/* ---------- Layout ---------- */
const NAV = { dashboard: 'Dashboard', players: 'Players', admins: 'Admins', families: 'Families', vehicles: 'Vehicles', business: 'Business', logs: 'Logs' };
function flashHtml(ctx) {
  const h = (ctx.sess.f || []).map(([t, m]) => `<div class="toast ${e(t)}">${e(m)}</div>`).join('');
  delete ctx.sess.f; return h;
}
function layout(ctx, u, title, active, body) {
  const nav = Object.entries(NAV).map(([k, v]) => `<a class="${k === active ? 'on' : ''}" href="/?p=${k}">${v}</a>`).join('');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(title)} · Nexora Panel</title><link rel="stylesheet" href="/assets/style.css"></head><body>
<aside class="side" id="side"><div class="brand">NEXORA<span>Control Panel</span></div><nav>${nav}</nav><div class="me"><b>${e(u.ucp)}</b><small>Admin level ${u.level}</small>
<form method="post" action="/?p=logout">${csrfField(ctx)}<button class="btn ghost">Logout</button></form></div></aside>
<main><header><button id="burger" class="btn ghost" type="button">☰</button><h1>${e(title)}</h1></header><div class="content">${flashHtml(ctx)}${body}</div></main>
<dialog id="confirm"><form method="dialog"><p id="confirm-text"></p><div class="row"><button value="no" class="btn ghost">Batal</button><button value="yes" class="btn danger">Lanjut</button></div></form></dialog><script src="/assets/app.js"></script></body></html>`;
}
const page = (ctx) => Math.max(1, parseInt(ctx.query.get('page') || '1', 10) || 1);
function pager(ctx, total, per, base) {
  const pages = Math.max(1, Math.ceil(total / per)); const cur = page(ctx);
  if (pages <= 1) return `<div class="pager"><span>${total} data</span></div>`;
  let h = '<div class="pager">';
  for (let i = Math.max(1, cur - 3); i <= Math.min(pages, cur + 3); i++) h += `<a class="${i === cur ? 'on' : ''}" href="${e(base + '&page=' + i)}">${i}</a>`;
  return h + `<span>${total} data</span></div>`;
}
const table = (heads, rows, empty) => `<table><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}" class="muted">${empty}</td></tr>`}</table>`;
const td = (...c) => '<tr>' + c.map((x) => `<td>${x}</td>`).join('') + '</tr>';
const auditRows = (rows) => rows.map((l) => td(e(l.created_at instanceof Date ? l.created_at.toISOString().replace('T', ' ').slice(0, 19) : l.created_at), e(l.actor_ucp), e(l.action), e(l.target_name), e(l.field_name), e(l.old_value), e(l.new_value), e(l.note)));
const WARN = '<div class="warn">Perubahan langsung ke database. Jika player sedang online, data di RAM gamemode bisa menimpa perubahan ini saat auto-save/disconnect, dan perubahan baru terbaca saat player login ulang. Idealnya ubah saat player offline.</div>';

const pages = {};

pages.login = async (ctx) => {
  if (await require('./core').user(ctx)) return redirect(ctx, '/?p=dashboard');
  if (ctx.method === 'POST') {
    if (!csrfOk(ctx)) return send(ctx, 419, 'Sesi tidak valid (CSRF). Muat ulang halaman.');
    const err = await attemptLogin(ctx, String(ctx.body.ucp || '').slice(0, 22), String(ctx.body.password || '').slice(0, 128));
    if (err === '') return redirect(ctx, '/?p=dashboard');
    flash(ctx, 'err', err); return redirect(ctx, '/?p=login');
  }
  return send(ctx, 200, `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Login · Nexora Panel</title><link rel="stylesheet" href="/assets/style.css"></head>
<body class="auth"><form method="post" class="card login"><h2>NEXORA<span>Control Panel</span></h2>${flashHtml(ctx)}${csrfField(ctx)}
<label>UCP<input name="ucp" required maxlength="22" autocomplete="username" autofocus></label><label>Password<input type="password" name="password" required maxlength="128" autocomplete="current-password"></label>
<button class="btn">Masuk</button><small>Gunakan akun UCP in-game yang memiliki level admin.</small></form></body></html>`);
};

pages.logout = async (ctx) => {
  if (ctx.method === 'POST' && !csrfOk(ctx)) return send(ctx, 419, 'Sesi tidak valid (CSRF).');
  ctx.sess = { sid: require('crypto').randomBytes(16).toString('hex') };
  return redirect(ctx, '/?p=login');
};

pages.dashboard = async (ctx) => {
  const u = await requireLogin(ctx); if (!u) return;
  const c = async (sql) => Number((await q(sql))[0].n);
  const stats = [
    ['Total akun (UCP)', num(await c('SELECT COUNT(*) AS n FROM player_ucp'))],
    ['Total character', num(await c('SELECT COUNT(*) AS n FROM player_characters'))],
    ['Total admin', num(await c('SELECT COUNT(*) AS n FROM player_characters WHERE Char_Admin > 0'))],
    ['Families', num(await c('SELECT COUNT(*) AS n FROM families'))],
    ['Kendaraan player', num(await c('SELECT COUNT(*) AS n FROM player_vehicles'))],
    ['Bisnis', num(await c('SELECT COUNT(*) AS n FROM biz'))],
    ['Player di-ban', num(await c('SELECT COUNT(*) AS n FROM player_bans'))],
    ['Total uang beredar', money(await c('SELECT COALESCE(SUM(Char_Money + Char_BankMoney),0) AS n FROM player_characters'))],
  ];
  const recent = await q('SELECT * FROM panel_audit_logs ORDER BY id DESC LIMIT 8');
  const newest = await q('SELECT pID, Char_Name, Char_RegisterDate FROM player_characters ORDER BY pID DESC LIMIT 5');
  const body = `<div class="grid">${stats.map(([k, v]) => `<div class="card stat"><small>${e(k)}</small><b>${e(v)}</b></div>`).join('')}</div>
<p class="muted">Panel ini membaca database. Panel tidak mengukur status server live (online/offline), jadi tidak ditampilkan.</p>
<div class="cols"><section class="card"><h3>Aktivitas panel terbaru</h3>${table(['Waktu', 'Admin', 'Aksi', 'Target'], recent.map((r) => td(e(r.created_at instanceof Date ? r.created_at.toISOString().replace('T', ' ').slice(0, 19) : r.created_at), e(r.actor_ucp), e(r.action), e(r.target_name))), 'Belum ada aktivitas.')}</section>
<section class="card"><h3>Character terbaru</h3>${table(['Nama', 'Terdaftar'], newest.map((r) => td(`<a href="/?p=player&id=${r.pID}">${e(r.Char_Name)}</a>`, e(r.Char_RegisterDate))), 'Kosong')}</section></div>`;
  return send(ctx, 200, layout(ctx, u, 'Dashboard', 'dashboard', body));
};

pages.players = async (ctx) => {
  const u = await requireLogin(ctx); if (!u) return;
  const s = (ctx.query.get('s') || '').trim().slice(0, 64); const per = 20; const off = (page(ctx) - 1) * per;
  const where = s ? 'WHERE Char_Name LIKE ? OR Char_UCP LIKE ?' : ''; const args = s ? [likeEsc(s), likeEsc(s)] : [];
  const total = Number((await q(`SELECT COUNT(*) AS n FROM player_characters ${where}`, args))[0].n);
  const rows = await q(`SELECT pID, Char_Name, Char_UCP, Char_Level, Char_Money, Char_BankMoney, Char_Admin, Char_Faction, Char_Job, Char_LastLogin FROM player_characters ${where} ORDER BY pID DESC LIMIT ${per} OFFSET ${off}`, args);
  const body = `<form class="search" method="get"><input type="hidden" name="p" value="players"><input name="s" value="${e(s)}" placeholder="Cari nama character / UCP"><button class="btn">Cari</button></form>
<div class="card scroll">${table(['ID', 'Character', 'UCP', 'Lv', 'Uang', 'Bank', 'Admin', 'Faction', 'Job', 'Last login'], rows.map((r) => td(r.pID, `<a href="/?p=player&id=${r.pID}">${e(r.Char_Name)}</a>`, e(r.Char_UCP), r.Char_Level, e(money(r.Char_Money)), e(money(r.Char_BankMoney)), r.Char_Admin ? `<span class="tag">${r.Char_Admin}</span>` : '-', e(labelFaction(r.Char_Faction)), e(labelJob(r.Char_Job)), e(r.Char_LastLogin))), 'Tidak ada data.')}</div>${pager(ctx, total, per, '/?p=players&s=' + encodeURIComponent(s))}`;
  return send(ctx, 200, layout(ctx, u, 'Players', 'players', body));
};

pages.player = async (ctx) => {
  const u = await requireLogin(ctx); if (!u) return;
  const id = parseInt(ctx.query.get('id') || '0', 10) || 0;
  const t = (await q('SELECT * FROM player_characters WHERE pID = ?', [id]))[0];
  if (!t) return send(ctx, 404, 'Character tidak ditemukan.');
  if (ctx.method === 'POST') {
    if (!csrfOk(ctx)) return send(ctx, 419, 'Sesi tidak valid (CSRF). Muat ulang halaman.');
    const err = await A.updatePlayer(ctx, u, id, ctx.body, String(ctx.body.note || ''));
    flash(ctx, err === '' ? 'ok' : 'err', err === '' ? 'Data player disimpan ke database.' : err);
    return redirect(ctx, '/?p=player&id=' + id);
  }
  const self = String(t.Char_UCP).toLowerCase() === u.ucp.toLowerCase();
  const canEdit = u.level >= cfg.levelEditPlayer && !self && (u.level >= cfg.maxAdminLevel || Number(t.Char_Admin) < u.level);
  const veh = await q('SELECT id, PVeh_ModelID, PVeh_Plate, PVeh_Price, PVeh_Impounded FROM player_vehicles WHERE PVeh_Owner = ?', [id]);
  const logs = await q('SELECT * FROM panel_audit_logs WHERE target_pid = ? ORDER BY id DESC LIMIT 10', [id]);
  const ban = (await q('SELECT 1 AS x FROM player_bans WHERE name = ? LIMIT 1', [t.Char_Name])).length > 0;
  const blocked = Number((await q('SELECT Blocked FROM player_ucp WHERE UCP = ?', [t.Char_UCP]))[0]?.Blocked || 0);
  const fields = { Char_Level: 'Level', Char_Money: 'Uang', Char_BankMoney: 'Saldo bank', Char_Job: 'Job ID', Char_Faction: 'Faction ID', Char_FactionRank: 'Rank faction', Char_Family: 'Family ID (-1 = tidak ada)' };
  const form = canEdit
    ? `<form method="post" data-confirm="Simpan perubahan data player ini?">${csrfField(ctx)}${Object.entries(fields).map(([c, l]) => `<label>${e(l)}<input name="${c}" value="${e(t[c])}" inputmode="numeric" required></label>`).join('')}<label>Catatan perubahan<input name="note" maxlength="255" placeholder="Alasan perubahan"></label><button class="btn">Simpan</button></form>`
    : '<p class="muted">Kamu tidak punya izin mengubah character ini (level kurang, level target setara/lebih tinggi, atau akunmu sendiri).</p>';
  const body = `${WARN}<div class="cols"><section class="card"><h3>Informasi</h3><dl>
<dt>Character</dt><dd>${e(t.Char_Name)} (ID ${t.pID})</dd><dt>UCP</dt><dd>${e(t.Char_UCP)}</dd>
<dt>Status akun</dt><dd>${blocked ? '<span class="tag red">Blocked</span>' : 'Aktif'}${ban ? ' <span class="tag red">Ada di player_bans</span>' : ''}</dd>
<dt>Admin level</dt><dd>${t.Char_Admin} (nama admin: ${e(t.Char_AdminName)})</dd><dt>Terdaftar</dt><dd>${e(t.Char_RegisterDate)}</dd><dt>Last login</dt><dd>${e(t.Char_LastLogin)}</dd>
<dt>Jam main</dt><dd>${t.Char_Hours} jam ${t.Char_Minutes} menit</dd><dt>Faction / Job</dt><dd>${e(labelFaction(t.Char_Faction))} (rank ${t.Char_FactionRank}) / ${e(labelJob(t.Char_Job))}</dd>
<dt>Jail / Warn</dt><dd>${t.Char_Jailed ? 'Dipenjara' : 'Bebas'} / ${t.Char_Warn} warn</dd></dl></section><section class="card"><h3>Edit data</h3>${form}</section></div>
<section class="card scroll"><h3>Kendaraan (${veh.length})</h3>${table(['ID', 'Model', 'Plat', 'Harga', 'Impound'], veh.map((v) => td(v.id, v.PVeh_ModelID, e(v.PVeh_Plate), e(money(v.PVeh_Price)), v.PVeh_Impounded ? 'Ya' : '-')), 'Tidak punya kendaraan.')}</section>
<section class="card scroll"><h3>Riwayat panel untuk character ini</h3>${table(['Waktu', 'Admin', 'Aksi', 'Field', 'Lama', 'Baru', 'Catatan'], auditRows(logs), 'Belum ada.')}</section>`;
  return send(ctx, 200, layout(ctx, u, 'Player: ' + t.Char_Name, 'players', body));
};

pages.admins = async (ctx) => {
  const u = await requireLogin(ctx); if (!u) return;
  const canManage = u.level >= cfg.levelManageAdmin;
  if (ctx.method === 'POST') {
    if (!csrfOk(ctx)) return send(ctx, 419, 'Sesi tidak valid (CSRF). Muat ulang halaman.');
    const kind = String(ctx.body.kind || '');
    if (!['set', 'promote', 'demote', 'remove'].includes(kind)) return send(ctx, 400, 'Aksi tidak valid.');
    const lvl = String(ctx.body.level || '0');
    const err = kind === 'set' && !/^\d{1,2}$/.test(lvl) ? 'Level harus angka.' : await A.setAdminLevel(ctx, u, parseInt(String(ctx.body.pid || '0'), 10) || 0, parseInt(lvl, 10) || 0, kind, String(ctx.body.note || ''));
    flash(ctx, err === '' ? 'ok' : 'err', err === '' ? 'Level admin diperbarui di database.' : err);
    return redirect(ctx, '/?p=admins');
  }
  const rows = await q('SELECT pID, Char_Name, Char_UCP, Char_AdminName, Char_Admin, Char_LastLogin FROM player_characters WHERE Char_Admin > 0 ORDER BY Char_Admin DESC, pID');
  const hist = await q("SELECT * FROM panel_audit_logs WHERE action IN ('set_admin','promote_admin','demote_admin','remove_admin') ORDER BY id DESC LIMIT 15");
  const btn = (r, k, lab) => `<form method="post" data-confirm="${e(lab + ' ' + r.Char_Name + '?')}">${csrfField(ctx)}<input type="hidden" name="pid" value="${r.pID}"><input type="hidden" name="kind" value="${k}"><button class="btn ${k === 'remove' ? 'danger' : 'ghost'}">${lab}</button></form>`;
  const list = rows.map((r) => {
    const ok = canManage && String(r.Char_UCP).toLowerCase() !== u.ucp.toLowerCase() && (u.level >= cfg.maxAdminLevel || r.Char_Admin < u.level);
    return td(r.pID, e(r.Char_Name), e(r.Char_UCP), e(r.Char_AdminName), `<span class="tag">${r.Char_Admin}</span>`, e(r.Char_LastLogin), ok ? `<div class="acts">${btn(r, 'promote', 'Promote')}${btn(r, 'demote', 'Demote')}${btn(r, 'remove', 'Remove')}</div>` : '<span class="muted">-</span>');
  });
  const setForm = canManage ? `<section class="card"><h3>Set admin (SetAdmin)</h3><form method="post" class="inline" data-confirm="Ubah level admin character ini?">${csrfField(ctx)}<input type="hidden" name="kind" value="set"><label>Character ID<input name="pid" inputmode="numeric" required></label><label>Level baru (0-${cfg.maxAdminLevel})<input name="level" inputmode="numeric" required></label><label>Catatan<input name="note" maxlength="255"></label><button class="btn">Set</button></form></section>` : '';
  const body = `<div class="warn">Level admin dibaca gamemode dari database. Jika target sedang online, level baru belum tentu aktif di server sampai dia login ulang atau gamemode memuat ulang datanya.</div>${setForm}
<section class="card scroll"><h3>Daftar admin (${rows.length})</h3>${table(['ID', 'Character', 'UCP', 'Nama admin', 'Level', 'Last login', ''], list, 'Kosong')}</section>
<section class="card scroll"><h3>Riwayat perubahan admin</h3>${table(['Waktu', 'Oleh', 'Aksi', 'Target', 'Field', 'Lama', 'Baru', 'Catatan'], hist.map((l) => td(e(l.created_at instanceof Date ? l.created_at.toISOString().replace('T', ' ').slice(0, 19) : l.created_at), e(l.actor_ucp), e(l.action), e(l.target_name), e(l.field_name), e(l.old_value), e(l.new_value), e(l.note))), 'Belum ada.')}</section>`;
  return send(ctx, 200, layout(ctx, u, 'Admin Management', 'admins', body));
};

pages.families = async (ctx) => {
  const u = await requireLogin(ctx); if (!u) return;
  const rows = await q('SELECT f.ID, f.Name, f.LeaderName, f.Money, f.DirtyMoney, (SELECT COUNT(*) FROM player_characters c WHERE c.Char_Family = f.ID) AS members FROM families f ORDER BY f.ID');
  const body = `<div class="card scroll">${table(['ID', 'Nama', 'Leader', 'Kas', 'Dirty money', 'Anggota'], rows.map((r) => td(r.ID, e(r.Name), e(r.LeaderName), e(money(r.Money)), e(money(r.DirtyMoney)), r.members)), 'Tidak ada data.')}</div>
<p class="muted">Faction (polisi, medis, dll) disimpan sebagai angka di Char_Faction tanpa tabel nama; isi nama di lib/config.js bagian 'factions'.</p>`;
  return send(ctx, 200, layout(ctx, u, 'Families', 'families', body));
};

pages.vehicles = async (ctx) => {
  const u = await requireLogin(ctx); if (!u) return;
  const s = (ctx.query.get('s') || '').trim().slice(0, 64); const per = 20; const off = (page(ctx) - 1) * per;
  const w = s ? 'WHERE v.PVeh_Plate LIKE ? OR c.Char_Name LIKE ?' : ''; const a = s ? [likeEsc(s), likeEsc(s)] : [];
  const total = Number((await q(`SELECT COUNT(*) AS n FROM player_vehicles v LEFT JOIN player_characters c ON c.pID = v.PVeh_Owner ${w}`, a))[0].n);
  const rows = await q(`SELECT v.id, v.PVeh_ModelID, v.PVeh_Plate, v.PVeh_Price, v.PVeh_Fuel, v.PVeh_Impounded, v.PVeh_Owner, c.Char_Name FROM player_vehicles v LEFT JOIN player_characters c ON c.pID = v.PVeh_Owner ${w} ORDER BY v.id DESC LIMIT ${per} OFFSET ${off}`, a);
  const body = `<form class="search" method="get"><input type="hidden" name="p" value="vehicles"><input name="s" value="${e(s)}" placeholder="Cari plat / pemilik"><button class="btn">Cari</button></form>
<div class="card scroll">${table(['ID', 'Model', 'Plat', 'Pemilik', 'Harga', 'Fuel', 'Impound'], rows.map((r) => td(r.id, r.PVeh_ModelID, e(r.PVeh_Plate), r.Char_Name ? `<a href="/?p=player&id=${r.PVeh_Owner}">${e(r.Char_Name)}</a>` : 'ID ' + r.PVeh_Owner, e(money(r.PVeh_Price)), r.PVeh_Fuel, r.PVeh_Impounded ? 'Ya' : '-')), 'Tidak ada data.')}</div>${pager(ctx, total, per, '/?p=vehicles&s=' + encodeURIComponent(s))}`;
  return send(ctx, 200, layout(ctx, u, 'Vehicles', 'vehicles', body));
};

pages.business = async (ctx) => {
  const u = await requireLogin(ctx); if (!u) return;
  const per = 20; const off = (page(ctx) - 1) * per;
  const total = Number((await q('SELECT COUNT(*) AS n FROM biz'))[0].n);
  const rows = await q(`SELECT ID, Name, OwnerID, OwnerName, Type, Price, Money, Locked FROM biz ORDER BY ID LIMIT ${per} OFFSET ${off}`);
  const body = `<div class="card scroll">${table(['ID', 'Nama', 'Owner', 'Tipe', 'Harga', 'Kas', 'Terkunci'], rows.map((r) => td(r.ID, e(r.Name), e(r.OwnerName || '-'), r.Type, e(money(r.Price)), e(money(r.Money)), r.Locked ? 'Ya' : '-')), 'Tidak ada data.')}</div>${pager(ctx, total, per, '/?p=business')}`;
  return send(ctx, 200, layout(ctx, u, 'Business', 'business', body));
};

pages.logs = async (ctx) => {
  const u = await requireLogin(ctx); if (!u) return;
  const tab = ctx.query.get('tab') === 'game' ? 'game' : 'panel'; const per = 25; const off = (page(ctx) - 1) * per;
  const tabs = `<div class="tabs"><a class="${tab === 'panel' ? 'on' : ''}" href="/?p=logs&tab=panel">Audit panel</a><a class="${tab === 'game' ? 'on' : ''}" href="/?p=logs&tab=game">Log admin in-game</a></div>`;
  let body;
  if (tab === 'panel') {
    const total = Number((await q('SELECT COUNT(*) AS n FROM panel_audit_logs'))[0].n);
    const rows = await q(`SELECT * FROM panel_audit_logs ORDER BY id DESC LIMIT ${per} OFFSET ${off}`);
    body = `<div class="card scroll">${table(['Waktu', 'Admin panel', 'Aksi', 'Target', 'Field', 'Lama', 'Baru', 'Catatan', 'IP'], rows.map((l) => td(e(l.created_at instanceof Date ? l.created_at.toISOString().replace('T', ' ').slice(0, 19) : l.created_at), `${e(l.actor_ucp)} (L${l.actor_level})`, e(l.action), e(l.target_name), e(l.field_name), e(l.old_value), e(l.new_value), e(l.note), e(l.ip))), 'Belum ada log.')}</div>${pager(ctx, total, per, '/?p=logs&tab=panel')}`;
  } else {
    const total = Number((await q('SELECT COUNT(*) AS n FROM admin_logs'))[0].n);
    const rows = await q(`SELECT ID, Prefix, Admin, AdminUCP, UCPTarget FROM admin_logs ORDER BY ID DESC LIMIT ${per} OFFSET ${off}`);
    body = `<p class="muted">Tabel admin_logs milik gamemode (hanya dibaca; tidak ada kolom waktu).</p><div class="card scroll">${table(['ID', 'Command', 'Admin', 'UCP admin', 'UCP target'], rows.map((l) => td(l.ID, e(l.Prefix), e(l.Admin), e(l.AdminUCP), e(l.UCPTarget))), 'Kosong.')}</div>${pager(ctx, total, per, '/?p=logs&tab=game')}`;
  }
  return send(ctx, 200, layout(ctx, u, 'Logs', 'logs', tabs + body));
};

module.exports = pages;
