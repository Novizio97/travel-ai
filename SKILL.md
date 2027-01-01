---
name: travel-ai-ops
description: Operational runbook, maintenance skill, backup/restore workflow, and troubleshooting guide for the local-first TRAVEL AI platform on Ubuntu (ASUS ROG Ally).
---

# SKILL.md — TRAVEL AI Operations & Maintenance Skill

Skill operasional untuk menjalankan, memperbarui, memelihara, mem-backup, dan mendiagnosis **TRAVEL AI** (`/home/marshal/travel-ai`).

---

## 1. Kapan Menggunakan Skill Ini

Gunakan prosedur dalam dokumen ini ketika pengguna meminta:
- Memeriksa status, me-reload, atau memperbaiki layanan `travel-ai.service` / `ollama.service` / Tailscale Serve.
- Melakukan import/export data Excel (`.xlsx`) untuk *Recommendation Place* maupun *Shopping List*.
- Menjalankan atau menjadwalkan *Local AI Auto-Enrichment* (pengisian deskripsi, detail esensial, koordinat, dan foto).
- Mengonfigurasi atau men-debug integrasi **Telegram Group Bot**.
- Membuat backup atomic SQLite, memverifikasi integritas backup, memulihkan database, atau mengunggah backup ke **Google Drive (`Project Travel AI`)**.
- Mengubah PIN akses dashboard.

---

## 2. Manajemen Layanan & Kesehatan Sistem

Layanan produksi berjalan sebagai systemd unit `/etc/systemd/system/travel-ai.service` milik user `marshal` pada `http://127.0.0.1:8787` (terhubung ke domain privat statis via Tailscale Serve).

### Cek status lengkap
```bash
systemctl is-active travel-ai.service ollama.service tailscaled.service
curl -sS http://127.0.0.1:8787/api/health
journalctl -u travel-ai.service -n 50 --no-pager
```

### Reload aman setelah edit backend atau build frontend (tanpa `sudo`)
Karena `Restart=always` aktif di systemd, mengirim `SIGTERM` ke `MainPID` akan menghentikan proses secara graceful dan systemd langsung menyalakannya kembali dalam ~3 detik:
```bash
PID=$(systemctl show -p MainPID --value travel-ai.service)
kill -TERM "$PID" && sleep 5
systemctl is-active travel-ai.service
curl -sS http://127.0.0.1:8787/api/health
```

### Rebuild Frontend SPA
```bash
cd /home/marshal/travel-ai/frontend
npm run lint && npm run test && npm run build
```
FastAPI menyajikan `frontend/dist/` secara single-origin; setelah `npm run build`, browser cukup di-refresh (atau reload service bila backend juga berubah).

---

## 3. Alur Backup & Restore Database (SQLite WAL)

**Aturan Emas**: Jangan pernah menyalin file `travel_ai.db` secara mentah dengan `cp` saat server aktif karena mode WAL menyimpan transaksi terbaru di `travel_ai.db-wal`. Selalu gunakan `scripts/backup_db.py` (memakai SQLite Online Backup API).

### Membuat Backup Atomic Lokal
```bash
cd /home/marshal/travel-ai
backend/.venv/bin/python scripts/backup_db.py
```
- Lokasi output: `/home/marshal/travel-ai-backups/travel_ai_YYYYMMDD_HHMMSS.db`
- Retensi otomatis: `14 hari` (`BACKUP_RETENTION_DAYS=14`)

### Verifikasi Integritas Backup (Dry-Run Aman di Salinan Temp)
```bash
cd /home/marshal/travel-ai
backend/.venv/bin/python scripts/restore_db.py /home/marshal/travel-ai-backups/<nama_file>.db
```
(Tanpa flag `--target`, skrip otomatis menguji integritas `PRAGMA integrity_check` di folder temp tanpa menyentuh DB live.)

### Restore Database dari Backup (Jika Terjadi Kerusakan)
1. Pastikan backup lolos uji integritas (`RESTORE_VERIFY_OK integrity=ok`).
2. Buat backup kondisi saat ini terlebih dahulu jika DB masih terbaca (`backup_db.py`).
3. Terapkan restore ke target database live:
   ```bash
   cd /home/marshal/travel-ai
   backend/.venv/bin/python scripts/restore_db.py /home/marshal/travel-ai-backups/<nama_file>.db \
     --target /home/marshal/travel-ai/data/travel_ai.db --overwrite
   ```
4. Reload `travel-ai.service` dan cek `/api/health`.

### Backup ke Google Drive (`Project Travel AI`)
Folder target Google Drive: **`Project Travel AI`** (`FOLDER_ID=1lsPaEqcFv9kQ1t_M67nZklXFZhBSgGew`).
```bash
# Cek isi folder Drive
gdrive readonly ls 1lsPaEqcFv9kQ1t_M67nZklXFZhBSgGew --json

# Upload file baru ke folder Project Travel AI
gdrive mutate upload /home/marshal/travel-ai/AGENT.md --parent 1lsPaEqcFv9kQ1t_M67nZklXFZhBSgGew
gdrive mutate upload /home/marshal/travel-ai/SKILL.md --parent 1lsPaEqcFv9kQ1t_M67nZklXFZhBSgGew
gdrive mutate upload /home/marshal/travel-ai/docs/TRAVEL_AI_COMPLETE_GUIDE.md --parent 1lsPaEqcFv9kQ1t_M67nZklXFZhBSgGew
gdrive mutate upload /home/marshal/travel-ai-backups/<backup_terbaru>.db --parent 1lsPaEqcFv9kQ1t_M67nZklXFZhBSgGew

# Jika file sudah ada dan ingin update in-place tanpa mengubah link/ID:
gdrive mutate update <FILE_ID> /path/ke/file_baru
```

---

## 4. Manajemen PIN Dashboard

Untuk mengganti PIN login dashboard (tersimpan ter-hash di `.env` sebagai `DASHBOARD_PIN_HASH`):
```bash
cd /home/marshal/travel-ai
backend/.venv/bin/python scripts/set_pin.py
```
Setelah PIN diubah, reload `travel-ai.service`. Jangan pernah menuliskan PIN plaintext ke log, chat, atau git.

---

## 5. Integrasi Telegram Group Bot

Bot beroperasi **khusus di dalam satu grup Telegram yang diizinkan** (`TELEGRAM_ALLOWED_GROUP_ID`) dan hanya merespons anggota dalam `TELEGRAM_ALLOWED_USER_IDS`.
- Perintah admin (`/reset` untuk membersihkan histori chat tanpa menghapus tempat/trip/knowledge) dibatasi hanya untuk `TELEGRAM_ADMIN_USER_IDS`.
- Langkah aktivasi di `.env`:
  1. Isi `TELEGRAM_BOT_TOKEN` dari `@BotFather` (matikan *Group Privacy* di BotFather agar bot dapat membaca tautan di grup).
  2. Isi `TELEGRAM_ALLOWED_GROUP_ID` (ID grup negatif `-100...`).
  3. Isi `TELEGRAM_ALLOWED_USER_IDS` dan `TELEGRAM_ADMIN_USER_IDS` (dipisah koma).
  4. Reload `travel-ai.service`.
- Bot otomatis membuat draft interaktif yang dikunci pada pembuat draft (*owner-locked*) dengan nonce sekali pakai (*single-use callback*) agar tidak terjadi duplikasi penyimpanan.

---

## 6. Pengayaan Data Berkala (Periodic Idle Auto-Enrichment)

Untuk melengkapi foto, koordinat, jam buka, rentang harga, dan ringkasan 1–2 kalimat secara bertahap tanpa membebani RAM ROG Ally:
- Buka menu profil pengguna (kanan atas) → **Pengaturan Sistem** → panel **Auto-Enrich Berkala (AI Lokal)**.
- Opsi yang tersedia:
  - Toggle Aktif/Nonaktif (`auto_enrich_enabled`)
  - Interval: `15`, `30`, `60`, atau `120` menit
  - Ukuran batch: `1`, `2`, `3`, atau `5` tempat per siklus
  - Tombol **Jalankan Sekarang** (`POST /api/system/auto-enrich/run-now`)
- Worker hanya memicu siklus baru bila tidak ada job AI lain yang sedang berjalan.

---

## 7. Troubleshooting Cepat

| Gejala | Penyebab Umum | Solusi |
|---|---|---|
| Ekstraksi link AI lambat (~45–60 detik pertama) | Cold-load `qwen3.5:4b` ke RAM setelah `OLLAMA_KEEP_ALIVE=5m` habis | Normal pada ROG Ally; permintaan kedua dan seterusnya ~15–20 detik saat model hangat |
| Plan Trip AI memakai `qwen3.5:4b` bukan `9b` | RAM bebas sistem `< 7600 MB` | Perilaku RAM-guard yang disengaja agar tidak OOM; cek `free -m` |
| Link TikTok/Instagram menampilkan pesan klarifikasi | Halaman membatasi metadata publik / akun privat / login wall | Tempelkan sedikit caption atau nama toko/barang di kolom catatan — AI tidak melewati login wall |
| Modal / Pop-up tidak muncul di tengah layar | Jangan bungkus halaman dengan `transform` permanen | Pastikan modal menggunakan `createPortal(..., document.body)` |
| Kurs di halaman Shopping bertanda offline | Tidak ada akses internet atau `WEB_SEARCH_ENABLED=false` | Kalkulator otomatis memakai kurs referensi offline dan nilai kurs tetap bisa diedit manual |
| Port 8787 error saat menjalankan uvicorn manual | `travel-ai.service` sudah memegang port 8787 | Jangan jalankan uvicorn kedua; gunakan prosedur reload systemd pada Bagian 2 |
