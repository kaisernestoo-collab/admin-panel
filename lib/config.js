// Nilai level di bawah adalah ASUMSI awal; sesuaikan dengan sistem admin gamemode.
module.exports = {
  maxAdminLevel: 9,    // level tertinggi gamemode
  levelView: 1,        // login + lihat data
  levelEditPlayer: 5,  // edit data player
  levelManageAdmin: 7, // SetAdmin/Promote/Demote/Remove
  maxLoginFail: 5,     // gagal per 15 menit (per IP dan per akun)
  idleMinutes: 30,
  absoluteHours: 12,
  // Nama untuk angka Faction/Job (kosong = tampil "Faction #N"). Contoh: 1: 'San Andreas Police Dept'
  factions: {},
  jobs: {},
};
