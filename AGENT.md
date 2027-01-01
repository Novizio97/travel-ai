# AGENT.md — TRAVEL AI Engineering & Agent Instructions

Panduan wajib untuk setiap AI agent atau developer yang memelihara, mengembangkan, atau men-debug proyek **TRAVEL AI** di `/home/marshal/travel-ai`.

---

## 1. Prinsip Arsitektur Wajib (Non-Negotiable Rules)

1. **100% Local-First AI (No Cloud LLM / No Paid APIs)**
   - Semua inferensi LLM, vision, dan embedding **WAJIB** menggunakan **Ollama lokal** (`http://127.0.0.1:11434`) dan **faster-whisper lokal**.
   - **DILARANG** menambahkan atau memanggil OpenAI, Gemini API, Claude API, Google Places berbayar, atau API LLM cloud apa pun.
   - Model aktif yang terpasang:
     - `MODEL_EXTRACTION=qwen3.5:4b` (ekstraksi teks/link, enrichment, shopping extractor, vision)
     - `MODEL_REASONING=qwen3.5:9b` (perencanaan itinerary & AI Discovery, dengan auto-fallback aman ke `qwen3.5:4b` bila RAM bebas `< OLLAMA_9B_MIN_AVAIL_RAM_MB` = `7600 MB`)
     - `MODEL_EMBEDDING=bge-m3` (semantic vector search lokal)
     - `WHISPER_MODEL=tiny` (transkripsi audio/voice note lokal)

2. **Factual Honesty & Anti-Hallucination**
   - Jangan pernah mengarang nama tempat, harga, jam buka, alamat, nomor telepon, atau koordinat.
   - Jika data tidak tersedia dari sumber publik / database SQLite, kosongkan atau tampilkan label jujur (`Belum tercatat` / `Belum terverifikasi`).
   - Itinerary harian **WAJIB** hanya memakai `place_id` yang benar-benar ada di tabel `places` (enforced oleh validator di `trip_service.py` — ID halusinasi ditolak dan dicatat).

3. **Etika Web & Keamanan URL (SSRF + No Bypass)**
   - Semua URL eksternal wajib melewati `validate_public_url()` di `backend/app/services/url_safety.py` (memblokir `127.0.0.1`, RFC1918, `169.254.x.x`, skema non-HTTP/HTTPS).
   - **DILARANG** membypass login wall, CAPTCHA, anti-bot, atau mengunduh video TikTok/Instagram secara ilegal. Ekstraksi TikTok/Instagram hanya membaca metadata publik (`oEmbed`, OpenGraph, dan JSON SSR publik `__UNIVERSAL_DATA_FOR_REHYDRATION__`).
   - Sumber gambar tempat/kota tidak boleh jatuh kembali ke Wikipedia thumbnail yang berkualitas rendah; prioritaskan foto estetis rasio landscape penuh yang diverifikasi.

4. **Keamanan Rahasia & Database**
   - **JANGAN PERNAH** mencetak atau membocorkan isi `.env` (PIN hash, `INTERNAL_BOT_SECRET`, `TELEGRAM_BOT_TOKEN`, cookie session).
   - Sebelum mengubah data live `/home/marshal/travel-ai/data/travel_ai.db` secara massal atau menjalankan skrip migrasi, **WAJIB** jalankan atomic SQLite backup terlebih dahulu (`scripts/backup_db.py`).
   - Semua migrasi skema harus idempoten di `backend/app/db/migrations/` (saat ini `001_initial_schema.sql`, 18 tabel dalam mode `WAL` + `PRAGMA foreign_keys = ON`).

5. **Integritas UI & Performa 4K**
   - Pertahankan identitas visual **TRAVEL AI** (Dual Theme: *Night Festival* default + *Bright Sky* mode siang; Hero Gunung Fuji siang/malam; layout responsif adaptif hingga layar TV/Monitor 4K).
   - Semua modal overlay (`Plan Trip`, `Detail Hari`, `Tambah Barang`, `Import Excel`, `Place Editor`) **WAJIB** dirender via `createPortal(..., document.body)` agar selalu berada di tengah viewport aktif dan tidak terjebak oleh stacking context.
   - **JANGAN** menambahkan `transform` dengan `animation-fill-mode: both` pada container halaman (`.page-transition-enter` harus opacity-only) dan hindari `backdrop-blur-md` berulang di dalam kartu grid agar scroll di monitor 4K tetap 60/120fps.
   - Pertahankan engine inertia `requestAnimationFrame` pada `HorizontalCardCarousel.tsx` (tanpa CSS `scroll-snap` yang bentrok dengan wheel/drag).

---

## 2. Profil Hardware & Runtime (ASUS ROG Ally — Ubuntu Linux)

- **Shared RAM/VRAM Budget**: RAM sistem ~16 GB terbagi dengan GPU/OS.
- **Konfigurasi Ollama Aman (`.env` & `config.py`)**:
  - `OLLAMA_NUM_CTX_4B=2048`, `OLLAMA_NUM_CTX_9B=2048`, `OLLAMA_NUM_PREDICT=768`
  - `OLLAMA_KEEP_ALIVE=5m`, `OLLAMA_TIMEOUT_SECONDS=180`
  - `OLLAMA_9B_MIN_AVAIL_RAM_MB=7600` (jika RAM bebas di bawah 7,6 GB, `LocalAIRouter` otomatis fallback ke `qwen3.5:4b` dan mencatat `fallback_used=1`).
- **Serial Job Queue**: Background worker (`backend/app/ai/job_queue.py`) mengeksekusi job AI secara serial (1 job aktif sekaligus) untuk mencegah OOM, dilengkapi crash recovery (`recover_interrupted_jobs`) saat restart.
- **Periodic Auto-Enrich**: Hanya berjalan saat worker sedang *idle* (default interval 30 menit, batch 2 tempat, dapat diubah live via UI Pengaturan Sistem / `PATCH /api/system/auto-enrich`).

---

## 3. Struktur Direktori Utama

```text
/home/marshal/travel-ai/
├── AGENT.md                          # Panduan engineering & aturan AI agent (file ini)
├── SKILL.md                          # Runbook operasional & troubleshooting harian
├── docs/
│   └── TRAVEL_AI_COMPLETE_GUIDE.md   # Dokumentasi menyeluruh fitur, UI, database & backup
├── .env                              # Konfigurasi lokal & rahasia (JANGAN commit/print)
├── data/
│   ├── travel_ai.db                  # Database utama SQLite WAL (18 tabel)
│   └── media/                        # Foto tempat yang diunggah/diunduh lokal (/api/media/*)
├── backend/
│   ├── .venv/                        # Python 3.14 virtualenv
│   ├── app/
│   │   ├── main.py                   # FastAPI app, 57 API routes + SPA static serving
│   │   ├── config.py                 # Pydantic BaseSettings & runtime defaults
│   │   ├── auth.py                   # PIN scrypt/hash, HttpOnly cookie, IP rate lockout
│   │   ├── db/
│   │   │   ├── database.py           # Koneksi SQLite WAL, busy_timeout, migration runner
│   │   │   └── migrations/001_initial_schema.sql
│   │   ├── ai/
│   │   │   ├── ollama_router.py      # Routing 4B/9B/bge-m3 + RAM guard + JSON parser
│   │   │   ├── job_queue.py          # Antrean job persisten, serial worker, idle auto-enrich
│   │   │   └── media_processor.py    # Faster-whisper audio + Ollama vision lokal
│   │   ├── services/
│   │   │   ├── places_service.py     # CRUD places, dedupe, search, provenance, audit
│   │   │   ├── trip_service.py       # Plan Trip, multi-city, daily route, shopping, live FX
│   │   │   ├── import_service.py     # Smart Excel (.xlsx) parser Places & Shopping multi-block
│   │   │   ├── export_service.py     # Export .xlsx lengkap dengan kolom perencanaan
│   │   │   ├── enrichment_service.py # AI Lokal enrichment tempat, foto & geocoding
│   │   │   ├── web_research.py       # Public metadata TikTok SSR, Instagram OG, DuckDuckGo, OSM
│   │   │   ├── image_finder.py       # Pencarian foto HD non-Wikipedia
│   │   │   ├── knowledge_service.py  # Knowledge base berversi + approval + review queue
│   │   │   └── url_safety.py         # SSRF blocker & URL canonicalizer
│   │   └── telegram/
│   │       └── bot_service.py        # Group-only allowlist bot, owner-locked draft, /reset
│   └── tests/
│       └── test_travel_ai.py         # 10 suite pengujian pytest end-to-end
├── frontend/
│   ├── src/
│   │   ├── App.tsx                   # SPA router & state orchestration
│   │   ├── index.css                 # Dual-theme tokens (Night/Sky), tipografi & animasi
│   │   ├── services/travelApi.ts     # Typed HTTP client seluruh endpoint backend
│   │   ├── assets/images/            # 23+ aset foto landscape HD (Mount Fuji day/night + kota)
│   │   └── components/explore/       # Seluruh komponen UI aktif (Explore, Trips, Shopping, dll.)
│   └── dist/                         # Hasil build Vite yang disajikan langsung oleh FastAPI
└── scripts/
    ├── backup_db.py                  # Atomic SQLite backup + retensi otomatis
    ├── restore_db.py                 # Verifikasi integritas + restore aman
    ├── set_pin.py                    # Pengaturan/reset PIN dashboard
    └── benchmark_models.py           # Benchmark kecepatan model Ollama lokal
```

---

## 4. Peta Endpoint API Utama (`backend/app/main.py`)

| Kelompok | Endpoint | Keterangan |
|---|---|---|
| **Health & Sistem** | `GET /api/health`, `GET /api/system/status`, `POST /api/system/backup`, `PATCH /api/system/auto-enrich`, `POST /api/system/auto-enrich/run-now` | Status DB/worker, backup lokal, kontrol auto-enrich |
| **Autentikasi** | `GET /api/auth/session`, `POST /api/auth/login`, `POST /api/auth/logout` | PIN lock + HttpOnly session cookie + lockout IP |
| **Places & Koleksi** | `GET/POST /api/places`, `GET/PATCH/DELETE /api/places/{id}`, `PATCH /api/places/{id}/save`, `POST /api/places/{id}/sources`, `POST /api/places/{id}/fetch-image`, `POST /api/places/{id}/upload-image`, `POST /api/places/{id}/enrich`, `POST /api/places/{id}/geocode`, `POST /api/places/import-xlsx`, `POST /api/places/fetch-images-batch`, `POST /api/places/enrich-batch`, `GET /api/media/{filename}`, `GET /api/export/places.xlsx` | CRUD penuh, dedupe, enrichment, geocode, foto lokal, import/export Excel |
| **Local AI & Jobs** | `POST /api/ai/discover`, `POST /api/ai/extract`, `POST /api/ai/upload/image`, `POST /api/ai/upload/audio`, `GET /api/jobs`, `GET /api/jobs/{id}`, `POST /api/jobs/{id}/cancel` | Ekstraksi teks/URL/gambar/audio & AI Discovery asinkron |
| **Knowledge & Review** | `GET/POST /api/knowledge`, `PATCH /api/knowledge/{id}`, `POST /api/knowledge/{id}/decide`, `GET /api/reviews`, `POST /api/reviews/{id}/resolve` | Pengetahuan berversi & antrean duplikat/konflik |
| **Plan Trip** | `GET/POST /api/trips`, `GET/DELETE /api/trips/{id}`, `PATCH /api/trips/{id}/days/{day}`, `POST /api/trips/{id}/days/{day}/generate`, `POST/PATCH/DELETE /api/trips/{id}/days/{day}/items[/{item_id}]` | Kalender mingguan, multi-city, AI itinerary harian, lock stop, rute |
| **Shopping & Kurs** | `GET/POST /api/shopping`, `PATCH/DELETE /api/shopping/{id}`, `POST /api/shopping/{id}/enrich`, `POST /api/shopping/extract-link`, `POST /api/shopping/import-xlsx`, `GET /api/currency/rates` | Tabel oleh-oleh, ekstraksi link AI, import Excel, kurs live & Tax-Free |
| **Telegram** | `GET /api/telegram/drafts` | Pantauan draft bot grup Telegram |

---

## 5. Perintah Verifikasi & Deploy Wajib

Jalankan seluruh rangkaian ini sebelum menganggap perubahan selesai:

```bash
# 1. Backend tests (10/10 harus PASS)
cd /home/marshal/travel-ai && backend/.venv/bin/pytest -v backend/tests/test_travel_ai.py

# 2. Frontend typecheck, unit tests (31/31 PASS), dan production build
cd /home/marshal/travel-ai/frontend && npm run lint && npm run test && npm run build

# 3. Reload service tanpa sudo (systemd Restart=always akan memuat ulang otomatis)
PID=$(systemctl show -p MainPID --value travel-ai.service)
kill -TERM "$PID" && sleep 5 && systemctl is-active travel-ai.service

# 4. Smoke test HTTP
curl -sS http://127.0.0.1:8787/api/health
curl -sS -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8787/
```

---

## 6. Kebijakan Git & Backup

- Repositori `/home/marshal/travel-ai` bersifat lokal (belum ada remote git). Commit setiap milestone yang sudah teruji dengan pesan commit deskriptif.
- Backup berkala disimpan di `/home/marshal/travel-ai-backups/` dan salinan dokumentasi + snapshot DB diunggah ke Google Drive folder **`Project Travel AI`** (ID: `1lsPaEqcFv9kQ1t_M67nZklXFZhBSgGew`).
