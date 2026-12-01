'use strict';
const { db, clientIp, audit, cfg } = require('./core');

// Semua aturan permission dijalankan di server; client hanya mengirim niat.
async function lockTarget(conn, pid) {
  const [r] = await conn.execute('SELECT pID, Char_Name, Char_UCP, Char_Admin, Char_AdminName, Char_Level, Char_Money, Char_BankMoney, Char_Job, Char_Faction, Char_FactionRank, Char_Family FROM player_characters WHERE pID = ? FOR UPDATE', [pid]);
  return r[0] || null;
}

async function setAdminLevel(ctx, actor, pid, newLevel, kind, note) {
  const max = cfg.maxAdminLevel;
  if (actor.level < cfg.levelManageAdmin) return 'Level kamu tidak cukup untuk mengelola admin.';
  if (!Number.isInteger(newLevel) || newLevel < 0 || newLevel > max) return `Level harus 0 sampai ${max}.`;
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    const t = await lockTarget(conn, pid);
    if (!t) { await conn.rollback(); return 'Character tidak ditemukan.'; }
    const cur = Number(t.Char_Admin);
    if (String(t.Char_UCP).toLowerCase() === actor.ucp.toLowerCase()) { await conn.rollback(); return 'Tidak bisa mengubah level admin akun sendiri.'; }
    if (actor.level < max && (cur >= actor.level || newLevel >= actor.level)) { await conn.rollback(); return 'Kamu hanya bisa mengelola admin di bawah levelmu dan tidak bisa memberi level setara/lebih tinggi.'; }
    if (kind === 'promote') newLevel = cur + 1;
    if (kind === 'demote') newLevel = Math.max(0, cur - 1);
    if (kind === 'remove') newLevel = 0;
    if (newLevel > max || (actor.level < max && newLevel >= actor.level)) { await conn.rollback(); return 'Level baru melebihi batas yang boleh kamu berikan.'; }
    if (newLevel === cur) { await conn.rollback(); return 'Level admin tidak berubah.'; }
    await conn.execute('UPDATE player_characters SET Char_Admin = ? WHERE pID = ?', [newLevel, pid]);
    if (newLevel > 0 && String(t.Char_AdminName || '').trim() === '') await conn.execute('UPDATE player_characters SET Char_AdminName = ? WHERE pID = ?', [t.Char_UCP, pid]);
    const action = newLevel === 0 ? 'remove_admin' : kind === 'promote' ? 'promote_admin' : kind === 'demote' ? 'demote_admin' : 'set_admin';
    await audit(conn, actor, action, t, 'Char_Admin', cur, newLevel, note, clientIp(ctx.req));
    await conn.commit();
    return '';
  } catch (err) { try { await conn.rollback(); } catch (_) {} console.error(err); return 'Terjadi kesalahan server.'; }
  finally { conn.release(); }
}

const RULES = { // kolom => [min, max]; nama kolom hanya dari whitelist ini
  Char_Level: [0, 10000], Char_Money: [0, 2147483647], Char_BankMoney: [0, 2147483647],
  Char_Job: [0, 255], Char_Faction: [0, 255], Char_FactionRank: [0, 255], Char_Family: [-1, 127],
};
async function updatePlayer(ctx, actor, pid, input, note) {
  if (actor.level < cfg.levelEditPlayer) return 'Level kamu tidak cukup untuk mengubah data player.';
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    const t = await lockTarget(conn, pid);
    if (!t) { await conn.rollback(); return 'Character tidak ditemukan.'; }
    if (String(t.Char_UCP).toLowerCase() === actor.ucp.toLowerCase()) { await conn.rollback(); return 'Tidak bisa mengubah data character milik akunmu sendiri.'; }
    if (actor.level < cfg.maxAdminLevel && Number(t.Char_Admin) >= actor.level) { await conn.rollback(); return 'Tidak bisa mengubah player dengan level admin setara/lebih tinggi.'; }
    const changes = {};
    for (const [col, [lo, hi]] of Object.entries(RULES)) {
      if (input[col] === undefined) continue;
      const raw = String(input[col]).trim();
      if (!/^-?\d{1,10}$/.test(raw)) { await conn.rollback(); return `${col} harus berupa angka.`; }
      const v = parseInt(raw, 10);
      if (v < lo || v > hi) { await conn.rollback(); return `${col} harus antara ${lo} dan ${hi}.`; }
      if (col === 'Char_Family' && v >= 0) {
        const [f] = await conn.execute('SELECT 1 FROM families WHERE ID = ?', [v]);
        if (!f.length) { await conn.rollback(); return `Family ID ${v} tidak ada.`; }
      }
      if (v !== Number(t[col])) changes[col] = v;
    }
    if (!Object.keys(changes).length) { await conn.rollback(); return 'Tidak ada perubahan.'; }
    for (const [col, v] of Object.entries(changes)) {
      await conn.execute(`UPDATE player_characters SET \`${col}\` = ? WHERE pID = ?`, [v, pid]);
      await audit(conn, actor, 'edit_player', t, col, t[col], v, note, clientIp(ctx.req));
    }
    await conn.commit();
    return '';
  } catch (err) { try { await conn.rollback(); } catch (_) {} console.error(err); return 'Terjadi kesalahan server.'; }
  finally { conn.release(); }
}
module.exports = { setAdminLevel, updatePlayer };
