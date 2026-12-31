# Travel AI — Panduan Operator (Ubuntu ROG Ally)

## 1. Arsitektur Ringkas

- **Workspace**: `/home/marshal/travel-ai/`
- **Single-Origin Server**: FastAPI + Uvicorn listen hanya di loopback `127.0.0.1:8787`, menyajikan API (`/api/*`) sekaligus production build UI React (`frontend/dist`).
- **Database**: Satu SQLite WAL di `/home/marshal/travel-ai/data/travel_ai.db` dengan migrasi berversi (`backend/app/db/migrations/`).
- **Local AI (100% Lokal, Tanpa Cloud LLM)**:
  - Ekstraksi & klasifikasi: `qwen3.5:4b`
  - Tanya jawab, Discovery, & Itinerary: `qwen3.5:9b` (dengan fallback otomatis & tercatat ke `qwen3.5:4b` jika memori/timeout terlampaui)
  - Vision (hanya screenshot/gambar yang diunggah pengguna): `qwen3.5:4b`
  - Embedding (retrieval & kandidat duplikat): `bge-m3`
  - Transkripsi (hanya berkas audio/video yang diunggah pengguna): `faster-whisper` (`tiny`, CPU int8) + pembersihan otomatis berkas sementara di `tmp_media/`
  - Semua tugas berat diproses **serial satu per satu** melalui tabel `jobs` + model unload otomatis (`keep_alive`) agar aman pada RAM shared ROG Ally (10 GiB Linux RAM + 4 GiB iGPU VRAM).

## 2. Keputusan Teknis Sederhana yang Dipilih

1. **Single-origin FastAPI static mount**: menghindari reverse proxy tambahan saat lokal, memudahkan cookie sesi `HttpOnly` `SameSite=Lax`, dan langsung kompatibel dengan `tailscale serve`.
2. **Shared PIN dengan PBKDF2-HMAC-SHA256**: PIN disimpan hanya sebagai hash di `.env` (chmod 600), diverifikasi di backend, dengan rate limit 5x salah -> lockout 300 detik. Label nama dashboard hanya untuk catatan audit.
3. **Shopping item relasi trip opsional**: `trip_id` boleh kosong agar pengguna bisa mencatat barang titipan/wishlist negara tertentu sebelum membuat trip.
4. **Backup di luar repo**: `/home/marshal/travel-ai-backups/` menggunakan SQLite Online Backup API (`sqlite3.Connection.backup()`) + `PRAGMA integrity_check` + retensi 14 hari.
5. **City-strict itinerary grounding**: generator itinerary hanya memilih `place_id` valid dari kota trip di SQLite dan secara jujur melaporkan kekurangan tempat ketimbang mengarang tempat atau memasukkan kota lain.

## 3. Pengelolaan PIN & Telegram (.env)

### Mengatur / Mengganti Shared PIN
```bash
cd /home/marshal/travel-ai
backend/.venv/bin/python scripts/set_pin.py
systemctl --user restart travel-ai.service   # atau sudo systemctl restart travel-ai.service
```

### Mengaktifkan Bot Telegram Group (isi sekali di `/home/marshal/travel-ai/.env`)
```env
TELEGRAM_BOT_TOKEN=<token dari BotFather>
TELEGRAM_ALLOWED_GROUP_ID=-100xxxxxxxxxx
TELEGRAM_ALLOWED_USER_IDS=<user_id_1>,<user_id_2>
TELEGRAM_ADMIN_USER_IDS=<owner_user_id>
```
Pastikan Privacy Mode bot di `@BotFather` disesuaikan (`/setprivacy -> Disable`) agar bot dapat membaca pesan group, lalu restart service.

## 4. Publikasi Aman Tailscale & Boot Otomatis (One-Time Sudo)

1. Aktifkan **HTTPS Certificates** di Tailscale Admin Console (`https://login.tailscale.com/admin/dns`).
2. Jalankan sekali dengan `sudo`:
```bash
sudo bash /home/marshal/travel-ai/deploy/install_system_host.sh
```
Dashboard akan tersedia privat di dalam tailnet pada:
`https://marshal-rog-ally-rc71l-rc71l.tail95fec9.ts.net` (tanpa Funnel dan tanpa membuka port router).

## 5. Backup & Restore

- **Backup manual**:
  ```bash
  /home/marshal/travel-ai/backend/.venv/bin/python /home/marshal/travel-ai/scripts/backup_db.py
  ```
- **Uji restore non-destruktif (pada salinan terpisah)**:
  ```bash
  /home/marshal/travel-ai/backend/.venv/bin/python /home/marshal/travel-ai/scripts/restore_db.py /home/marshal/travel-ai-backups/travel_ai_YYYYMMDD_HHMMSS.db
  ```
- **Restore penuh (hentikan service terlebih dahulu)**:
  ```bash
  systemctl --user stop travel-ai.service
  /home/marshal/travel-ai/backend/.venv/bin/python /home/marshal/travel-ai/scripts/restore_db.py /home/marshal/travel-ai-backups/travel_ai_YYYYMMDD_HHMMSS.db --target /home/marshal/travel-ai/data/travel_ai.db --overwrite
  systemctl --user start travel-ai.service
  ```

## 6. Stop / Uninstall Service

```bash
bash /home/marshal/travel-ai/deploy/uninstall_service.sh
# Jika sudah memasang system service:
sudo bash /home/marshal/travel-ai/deploy/uninstall_service.sh
```

## 7. Benchmark 20 Link

Status: **NOT RUN — menunggu dataset pengguna**.
Setelah pengguna menyediakan 20 tautan nyata beserta expected fields/outcomes, jalankan evaluasi ekstraksi melalui `/api/ai/extract` untuk memverifikasi target minimal 16/20 benar atau klarifikasi tepat.
