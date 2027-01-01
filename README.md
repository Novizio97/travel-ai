# TRAVEL AI

Platform manajemen perjalanan **100% Local-First AI** (FastAPI + React 19 + SQLite WAL + Ollama lokal + faster-whisper lokal) yang mencakup katalog destinasi, AI Discovery, perencana itinerary kalender mingguan dengan rute harian, daftar belanja & kalkulator kurs/Tax-Free, basis pengetahuan berversi, serta bot grup Telegram privat.

## Fitur Utama

- **Explore & AI Discovery**: Hero Gunung Fuji dinamis (siang/malam), carousel negara & kota Asia *infinite loop* 60/120fps, serta pencarian rekomendasi berbasis AI lokal (`qwen3.5:4b` / `qwen3.5:9b` / `bge-m3`).
- **Recommendation Place**: Katalog tempat terpadu dengan filter pintar, paginasi (10/20/50/75/100), input manual maupun ekstraksi otomatis dari link TikTok/Instagram/Web, serta Smart Import/Export Excel (`.xlsx`).
- **Plan Trip (Kalender Mingguan & Rute Harian)**: Dukungan multi-city, tampilan kalender mingguan dengan pop-up detail hari, AI itinerary anti-halusinasi (berbasis DB lokal + fitur *Lock Stop*), dan peta rute harian (*Kereta/Transit* & *Jalan Kaki*).
- **Shopping & Oleh-Oleh**: Tabel ringkas bebas foto, ekstraksi barang dari link TikTok/IG/Web via AI lokal, Import Excel langsung, serta **Kalkulator Kurs Live (8 mata uang → IDR)** + **Jepang Tax-Free 10% Helper (¥5.500+)**.
- **Knowledge Base, Review Queue & Auto-Enrichment Berkala**: Penyimpanan tips berversi, antrean review duplikat/konflik, dan pengayaan data otomatis saat sistem *idle*.
- **Telegram Group Bot Privat**: Integrasi grup allowlist dengan kartu draft *owner-locked* dan *single-use callback*.

## Dokumentasi Lengkap

- **[AGENT.md](AGENT.md)** — Arsitektur, aturan 100% local-first AI, profil RAM Ollama, dan peta 57 API endpoint.
- **[SKILL.md](SKILL.md)** — Runbook operasional, reload layanan systemd, backup/restore SQLite WAL, dan troubleshooting.
- **[docs/TRAVEL_AI_COMPLETE_GUIDE.md](docs/TRAVEL_AI_COMPLETE_GUIDE.md)** — Penjelasan detail seluruh fitur, desain UI/UX, skema lengkap **18 tabel database SQLite WAL**, dan alur backup.

## Menjalankan Secara Lokal

```bash
# 1. Salin konfigurasi contoh dan sesuaikan (jangan pernah commit .env)
cp .env.example .env

# 2. Setup backend Python & jalankan test
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/pytest -v tests/test_travel_ai.py

# 3. Build frontend SPA
cd ../frontend && npm install && npm run build

# 4. Jalankan server single-origin (menyajikan API + frontend/dist)
cd ../backend && .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8787
```
# Save places over MCP

Set `MCP_ACCESS_TOKEN` to a dedicated random token in your local configuration and restart Travel AI.
The Streamable HTTP endpoint is `http://127.0.0.1:8787/mcp/` and requires
`Authorization: Bearer <token>`. It is disabled when the token is unset.

The `save_place` tool takes a `place` object with `name`, `city`, and `country`.
Before calling it, ChatGPT should resolve the exact venue or branch and look up essential
details in public sources: address, opening hours, price range and currency, reservation
requirements, map link, coordinates, category, short description, and cuisine where relevant.
It should include supporting URLs and omit unverified values. If browsing is unavailable,
it should only send user-provided details. The MCP server saves the supplied details; it
does not browse or run AI itself.
Exact duplicates are skipped without changes; possible matches are returned without inserting.
New places go into Saved Places. No Ollama or Whisper is used.

For ChatGPT, put an HTTPS MCP gateway in front of the endpoint that authorizes ChatGPT
with OAuth and forwards requests with the server-side bearer token. Then add the gateway
URL as a custom MCP app in ChatGPT. The local URL and static bearer token alone are not
a ChatGPT connection. Keep the backend private; do not expose an unauthenticated write route.
