# Nexora Control Panel - versi Vercel (Node.js)

Fungsi sama dengan versi PHP. Tabel gamemode tidak diubah; panel hanya membuat 2 tabel baru (install/migration.sql).

## Syarat WAJIB: MySQL/MariaDB harus bisa diakses dari internet
Vercel tidak berada di server game-mu. Database harus menerima koneksi remote (cek menu "Remote MySQL" di hosting game
atau tanya provider). IP Vercel berubah-ubah, jadi tidak bisa di-whitelist; amankan dengan:
- user MySQL KHUSUS panel (bukan root), password panjang & acak
- hak akses minimum (lihat bawah), dan aktifkan TLS bila provider mendukung (DB_SSL=true)

## Langkah deploy
1. Jalankan `install/migration.sql` di database s3_nexora (phpMyAdmin > SQL) memakai user admin DB.
2. Buat user panel:
   CREATE USER 'panel'@'%' IDENTIFIED BY 'PASSWORD_PANJANG_ACAK';
   GRANT SELECT ON s3_nexora.* TO 'panel'@'%';
   GRANT UPDATE ON s3_nexora.player_characters TO 'panel'@'%';
   GRANT INSERT ON s3_nexora.panel_audit_logs TO 'panel'@'%';
   GRANT INSERT ON s3_nexora.panel_login_attempts TO 'panel'@'%';
   (Catatan: versi ini diuji dengan hak penuh; bila ada error izin, kabari.)
3. Upload folder ini ke repo GitHub PRIVATE (jangan commit .env), lalu Vercel > Add New Project > import repo.
4. Vercel > Settings > Environment Variables, isi: DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASS, DB_SSL, SESSION_SECRET
   (SESSION_SECRET: string acak >= 32 karakter, mis. `openssl rand -hex 32`). Lalu Deploy.
5. Login dengan akun UCP in-game yang punya character ber-Char_Admin >= 1.

## Pengaturan
lib/config.js: level (view=1, edit=5, kelola admin=7, max=9), nama faction/job, batas login gagal.

## Catatan keamanan
- Sesi stateless (cookie bertanda tangan HMAC). Level admin SELALU dicek ulang ke database tiap request.
  Logout menghapus cookie di browser, tetapi cookie yang sudah dicuri tetap valid sampai idle 30 menit / maks 12 jam.
- Kalau SESSION_SECRET diganti, semua sesi langsung tidak valid.
