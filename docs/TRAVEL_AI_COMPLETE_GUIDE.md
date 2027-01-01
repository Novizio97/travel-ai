# TRAVEL AI — Dokumentasi Lengkap Sistem, Fitur, Desain UI/UX, Database & Backup

> **Versi Dokumen**: 2027.01 (Live Production Build)  
> **Lokasi Project**: `/home/marshal/travel-ai`  
> **Akses Layanan**: Single-origin FastAPI + React SPA (`http://127.0.0.1:8787`, terhubung ke URL statis privat via Tailscale Serve)  
> **Prinsip Inti**: **100% Local-First AI** (Ollama lokal + SQLite WAL + faster-whisper lokal, tanpa ketergantungan LLM cloud/berbayar).

---

## 1. Gambaran Umum & Arsitektur Sistem

**TRAVEL AI** adalah platform manajemen perjalanan pribadi yang menggabungkan katalog tempat wisata/kuliner/hotel, asisten pencarian AI lokal, perencana itinerary kalender mingguan dengan rute harian, daftar belanja oleh-oleh lengkap dengan kalkulator kurs & Tax-Free, basis pengetahuan (Knowledge Base), serta bot grup Telegram — seluruhnya berjalan mandiri di perangkat Ubuntu Linux (ASUS ROG Ally).

```mermaid
flowchart LR
    User["Browser Desktop / HP / TV 4K\n(Tailscale Privat Statis)"] --> FastAPI["FastAPI Single-Origin Server\n127.0.0.1:8787 (travel-ai.service)"]
    TG["Grup Telegram Privat\n(Allowlist Group & User)"] --> Bot["TelegramBotService\n(Polling + Owner-Locked Drafts)"]
    Bot --> FastAPI
    FastAPI --> SPA["React 19 + Vite + Tailwind v4\n(frontend/dist)"]
    FastAPI --> DB[("SQLite 3 WAL Mode\ndata/travel_ai.db\n18 Tabel")]
    FastAPI --> Queue["Serial Background Worker\n+ Periodic Idle Auto-Enrich"]
    Queue --> Ollama["Ollama Lokal 127.0.0.1:11434\nqwen3.5:4b / qwen3.5:9b / bge-m3"]
    Queue --> Whisper["faster-whisper Lokal\n(Transkripsi Audio)"]
    FastAPI --> PublicWeb["Metadata Publik Aman (SSRF-Guarded)\nTikTok SSR, IG OG, OSM Nominatim,\nOSRM, open.er-api.com"]
    DB --> Backup["Atomic SQLite Backup\n~/travel-ai-backups/ + Google Drive"]
```

### Stack Teknologi Utama
- **Backend**: Python 3.14, FastAPI, Uvicorn, Pydantic v2, `httpx`, `openpyxl`, SQLite3 (WAL mode).
- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react`.
- **AI & Media Lokal**:
  - `qwen3.5:4b`: Ekstraksi link/teks, ringkasan, enrichment tempat & oleh-oleh, vision gambar.
  - `qwen3.5:9b`: Penalaran rencana perjalanan (*Plan Trip*) & *AI Discovery* (dilengkapi RAM-guard otomatis ke `qwen3.5:4b` jika RAM bebas `< 7.600 MB`).
  - `bge-m3`: Semantic embedding untuk pencarian tempat berbasis makna.
  - `faster-whisper (tiny)`: Transkripsi voice note / rekaman audio lokal.
- **Infrastruktur**: Systemd (`travel-ai.service`, `ollama.service`, `tailscaled.service`) dengan auto-restart dan Tailscale Serve untuk tautan HTTPS statis privat.

---

## 2. Penjelasan Detail Seluruh Fitur Website

Navigasi atas dibuat ringkas dan bersih dengan 4 menu utama + menu profil pengguna:
1. **Explore** (Beranda & AI Discovery)
2. **Recommendation Place** (Gabungan koleksi & tempat tersimpan)
3. **Plan Trip** (Perencana perjalanan kalender mingguan & rute harian)
4. **Shopping** (Daftar belanja, oleh-oleh, kurs live & Tax-Free)
5. **Menu Profil (`Marshal`)**: Pengaturan Sistem, Knowledge Base & Review Queue (dengan badge notifikasi jumlah item yang butuh review), Backup, serta Toggle Tema Siang/Malam.

### 2.1 Explore & AI Discovery
- **Hero Mount Fuji Dinamis**: Menampilkan lanskap **Gunung Fuji pagi hari** saat *Light Mode (Bright Sky)* dan **Gunung Fuji malam berbintang** saat *Dark Mode (Night Festival)*.
- **Ask TRAVEL AI (Search Bar Terintegrasi)**: Pencarian pintar langsung dari beranda yang terhubung ke halaman **AI Discovery** untuk mencari rekomendasi tempat dari koleksi lokal + riset web publik dengan model lokal.
- **Explore by Country & Popular Cities (Infinite Carousel)**:
  - Mendukung negara utama Asia termasuk **Japan, South Korea, Thailand, Singapore, Taiwan, Hong Kong, Malaysia, Vietnam, Indonesia** (serta negara/kota baru yang otomatis muncul bila data tempat baru dimasukkan).
  - Kota populer lengkap dengan foto lanskap ikonik unik (Tokyo, Osaka, Kyoto, Fukuoka, Sapporo, Yokohama, Kawasaki, Seoul, Bangkok, Singapore, Taipei, Hong Kong, Kuala Lumpur, Penang, Hanoi, Ho Chi Minh City, Da Nang, Bali, Yogyakarta/Borobudur, Bandung).
  - Carousel berjalan **tak terbatas (*infinite loop*)** tanpa mentok ujung, mendukung scroll mouse wheel, drag mouse, maupun sentuhan jari secara halus (60/120fps) tanpa scrollbar yang mengganggu tampilan.
- **Browse by Category**: Filter kategori cepat mencakup **Restaurants, Cafes, Hotel, Shopping, Attractions, Nightlife, Other**.

### 2.2 Recommendation Place (Katalog Terpadu)
- Menggabungkan *My Collection* dan *Saved Places* ke dalam satu tampilan terpadu agar tidak membingungkan.
- **Smart Filter & Pagination**: Filter berdasarkan negara, kota, kategori, kata kunci pintar, serta pilihan jumlah tampilan per halaman (**10, 20, 50, 75, 100** item).
- **Tambah Tempat Baru (2 Mode)**:
  1. **Manual**: Mengisi nama, negara, kota, distrik, kategori, catatan, dan tautan.
  2. **Dari Link Video / Web (AI Lokal)**: Cukup tempelkan tautan **TikTok, Instagram Reel, atau Website** (+ catatan opsional). AI lokal (`qwen3.5:4b`) membaca metadata publik (termasuk SSR publik TikTok & OpenGraph Instagram tanpa membypass login/mengunduh video) dan mengisi field tempat secara otomatis.
- **Smart Import & Export Excel (`.xlsx`)**:
  - **Import Excel**: Menganalisis multi-sheet workbook secara otomatis (membedakan sheet hotel, kuliner/aktivitas, hingga sheet oleh-oleh/belanja), menggabungkan duplikat kuat secara idempoten, dan melaporkan baris yang belum lengkap secara transparan.
  - **Export Excel**: Mengekspor seluruh koleksi ke `.xlsx` lengkap dengan kolom tambahan perencanaan (*Status Kunjungan, Tanggal Rencana, Prioritas, Catatan Pribadi*).

### 2.3 Halaman Detail Tempat (`PlaceDetailView`)
- **Layout 2 Kolom Seimbang**:
  - **Kiri**: Foto toko/hotel berukuran proporsional (rasio landscape seimbang, tidak gepeng atau terlalu besar), tombol **Cari Foto Toko/Hotel** (pencarian foto non-Wikipedia) dan **Upload Foto** lokal.
  - **Kanan**: **Peta Lokasi Interaktif (Embedded Map)** berdasarkan koordinat terverifikasi atau alamat + tombol **Buka di Google Maps** + panel *Explore more around [City]*.
- **About this place**: Penjelasan ringkas 1–2 kalimat faktual mengenai tempat/toko/hotel tersebut.
- **Essential Details Universal**: Otomatis menyesuaikan label sesuai kategori tempat (mis. *Restaurant/Cafe*: jenis makanan & reservasi; *Hotel*: tipe akomodasi & kebijakan booking; *Shopping/Attractions*: spesialisasi/highlight) beserta alamat, jam buka, kisaran harga, dan tombol **Lengkapi Detail (AI Lokal)**.
- **Provenance & Sumber**: Menampilkan seluruh tautan sumber (Instagram, TikTok, Website, Excel, Manual) yang tercatat pada tempat tersebut.

### 2.4 Plan Trip (Kalender Mingguan, Multi-City & Peta Rute Harian)
- **Pop-up Buat Plan Trip Baru**: Muncul di tengah layar (*viewport-centered modal* via React Portal) dengan latar belakang blur halus.
- **Dukungan Multi-City**: Dapat memilih 1 kota atau beberapa kota sekaligus dalam satu perjalanan (misalnya Tokyo → Kyoto → Osaka), lengkap dengan pengaturan kota per hari.
- **Tampilan Kalender Mingguan (*Weekly Calendar*)**:
  - Menampilkan hari-hari perjalanan dalam grid kalender mingguan (Senin–Minggu) yang ringkas dan mudah dipindai, dilengkapi ringkasan jumlah destinasi dan kota tiap tanggal.
  - Mengklik kartu hari mana pun akan membuka **Pop-up Detail Hari** terpusat di tengah layar dengan latar blur.
- **AI Local Itinerary Generator (Anti-Halusinasi)**:
  - Tombol **Susun AI Lokal** menyusun jadwal harian terstruktur hanya dari tempat yang benar-benar ada di database SQLite.
  - Mendukung fitur **Lock Stop** (mengunci tempat tertentu agar tidak ikut berubah saat hari di-generate ulang).
- **Peta Rute Harian Interaktif**:
  - Menampilkan alur perjalanan per hari (*dari titik A → B → C*) langsung di dalam detail hari.
  - Pilihan moda transportasi: **Kereta / Transit** dan **Jalan Kaki**.
  - Menyediakan peta embed rute harian + estimasi perpindahan antar segmen + tautan sekali klik **Buka Rute Lengkap di Google Maps** yang memuat seluruh *waypoints* hari tersebut.

### 2.5 Shopping & Oleh-Oleh (`ShoppingListView`)
- **Tabel Ringkas Tanpa Foto (5 Kolom Fokus)**: `Nama Barang | Toko / Tempat Beli | Harga | Info & Catatan | Aksi` — dirancang khusus agar bersih, padat informasi, dan cepat dipindai saat berbelanja.
- **Kalkulator Kurs & Tax-Free Helper (Live FX)**:
  - Mendukung **8 mata uang perjalanan populer** (`JPY`, `MYR`, `VND`, `KRW`, `THB`, `SGD`, `TWD`, `HKD`) ke **IDR**.
  - Mengambil kurs live gratis dari `open.er-api.com` (cache 1 jam + tombol refresh + fallback kurs referensi offline yang dapat diedit manual).
  - **Jepang Tax-Free 10% Helper**: Menghitung otomatis apakah belanja sudah mencapai ambang bebas pajak **¥5.500** (`~Rp 580–625 ribu`), menampilkan estimasi hemat pajak 10%, serta menjumlahkan total estimasi item Yen (¥) yang tercatat di tabel belanja.
- **Tambah Barang via 2 Mode (Pop-up Terpusat Blur)**:
  1. **Input Manual**: Nama barang, negara, toko/tempat beli, estimasi harga, dan catatan.
  2. **Dari Link TikTok / IG / Web (AI Lokal)**: Tempelkan tautan rekomendasi oleh-oleh atau caption; `qwen3.5:4b` otomatis mengekstrak nama produk, negara, toko, harga, dan catatan ke draft siap simpan.
- **Import Excel (`.xlsx`) Langsung di Shopping**:
  - Dapat mengimpor sheet oleh-oleh/belanja (mendukung tabel berdampingan *side-by-side* maupun tabel bertumpuk vertikal seperti sheet `Rekomendasi Oleh oleh` pada `Japan-TBN.xlsx`) dengan deduplikasi otomatis.
- **AI Enrich per Barang**: Tombol pengayaan informasi per item untuk melengkapi keterangan toko dan estimasi harga dengan AI lokal.

### 2.6 Knowledge Base, Review Queue & Auto-Enrichment Berkala
- **Knowledge Base Berversi**: Menyimpan tips perjalanan/aturan lokal (mis. kartu transportasi, tips reservasi) dengan riwayat versi lengkap (`knowledge_versions`) dan alur persetujuan 1 klik (`proposed` → `approved`/`rejected`).
- **Review Queue & Badge Notifikasi**: Duplikat nama tempat yang mirip atau konflik data tidak ditimpa diam-diam — melainkan masuk ke antrean review dan memunculkan indikator notifikasi di tombol profil `Marshal`.
- **Auto-Enrichment Berkala (Idle-Only)**: Scheduler otomatis di latar belakang yang melengkapi foto, koordinat, dan detail tempat yang masih kosong secara bertahap saat sistem tidak sibuk, dengan interval & ukuran batch yang dapat diatur dari panel Pengaturan Sistem.

### 2.7 Bot Grup Telegram Privat
- Berjalan terintegrasi bersama backend (`TelegramBotService`).
- Keamanan ketat: hanya aktif di 1 grup allowlist (`TELEGRAM_ALLOWED_GROUP_ID`) dan hanya merespons daftar user yang diizinkan (`TELEGRAM_ALLOWED_USER_IDS`).
- Kirim tautan atau teks tempat ke grup → bot mengekstrak dengan AI lokal → menampilkan kartu draft dengan tombol **Save / Edit / Cancel** yang hanya bisa ditekan oleh pengirim pesan (*owner-locked*) dengan *single-use nonce*.
- Perintah `/reset` (khusus admin) membersihkan memori chat grup tanpa menyentuh data tempat, trip, atau knowledge.

---

## 3. Penampilan, Desain UI/UX, Tema & Animasi

### 3.1 Sistem Tema Ganda (*Dual Theme*)
| Aspek | Night Festival (Dark Mode — Default) | Bright Sky (Light Mode) |
|---|---|---|
| **Latar Belakang** | Gradasi hangat gelap `#120d0c`–`#1a1210` dengan pendaran festival lembut statis (`NightFestivalBackgroundLayer.tsx`) | Langit biru cerah lembut dengan awan editorial halus (`SkyBackgroundLayer.tsx`) |
| **Hero Beranda** | **Gunung Fuji Malam Berbintang** (`hero_fuji_night.jpg`) | **Gunung Fuji Pagi Hari Cerah** (`hero_fuji_day.jpg`) |
| **Kartu & Surface** | Panel obsidian hangat ber-border halus transparan | Permukaan putih bersih beraksen biru langit lembut |
| **Tipografi** | Font sans-serif halus & modern untuk wordmark **TRAVEL AI** serta hirarki editorial yang nyaman dibaca lama | Kontras tinggi ramah mata untuk penggunaan siang hari / luar ruangan |

### 3.2 Layout Responsif Adaptif (Mobile → Desktop → Monitor/TV 4K)
- Menggunakan container responsif lebar dinamis (`max-w-[1680px]` hingga `2xl`/`4K` adaptive padding) sehingga pada layar besar / **TV 4K** tidak menyisakan ruang kosong berlebihan di kiri dan kanan, sementara pada laptop dan ponsel tetap proporsional.
- Grid kartu tempat secara otomatis beradaptasi dari 1 kolom (HP) hingga 4–5 kolom (monitor lebar/4K) dengan rasio gambar `aspect-[16/10]` / `aspect-[4/3]` yang simetris dan `object-cover` agar foto tidak pernah gepeng.

### 3.3 Animasi & Optimasi Performa Scroll 60/120fps
- **Animasi Hero Explore (Bidirectional Scroll-Linked)**:
  - Saat halaman Explore dibuka, konten hero masuk halus dari kiri ke tengah (*slide-in from left*).
  - Saat pengguna men-scroll ke bawah, hero bergeser halus keluar ke kanan (*slide-out to right*), dan ketika scroll kembali ke atas, animasinya mundur secara presisi mengikuti posisi scroll.
- **Bidirectional ScrollReveal (`ScrollReveal.tsx`)**: Elemen-elemen seksional muncul halus saat memasuki viewport dan beranimasi kembali secara konsisten ketika di-scroll naik/turun.
- **Silky Infinite Carousel (`HorizontalCardCarousel.tsx`)**: Menggunakan *physics loop* berbasis `requestAnimationFrame` dengan peredaman inersia (bukan lompatan diskrit CSS `scroll-snap`), menghasilkan geseran horizontal yang sangat mulus di trackpad, scroll wheel mouse, dan layar sentuh.
- **Optimasi GPU 4K**:
  - Menghilangkan 35+ pass `backdrop-blur-md` berulang pada kartu grid dan menghilangkan layer animasi gradient 4K yang berat.
  - Seluruh gambar kartu menggunakan `loading="lazy"` dan `decoding="async"`.
  - Transisi halaman (`.page-transition-enter`) memakai opacity murni agar tidak merusak `position: fixed` pada modal portal.

---

## 4. Arsitektur & Skema Lengkap Database SQLite WAL (18 Tabel)

Database utama berada di `/home/marshal/travel-ai/data/travel_ai.db` dengan mode **WAL (`PRAGMA journal_mode = WAL`)** dan **`PRAGMA foreign_keys = ON`**.

> **Kondisi Data Live Saat Dokumentasi Dibuat**: 18 tabel aktif, **136 tempat**, **157 sumber tempat**, **4 item belanja/oleh-oleh**, **2 rencana perjalanan (4 hari, 16 itinerary stops)**, **14 antrean review**, **155 riwayat job AI**, **220 audit events**.

### Diagram Relasi Entitas (ERD)

```mermaid
erDiagram
    places ||--o{ place_sources : "memiliki sumber"
    places ||--o{ place_field_provenance : "jejak perubahan field"
    places ||--o{ knowledge_place_links : "tertaut ke"
    knowledge_items ||--o{ knowledge_place_links : "terhubung dengan"
    knowledge_items ||--o{ knowledge_versions : "riwayat versi"
    places ||--o{ review_items : "target/kandidat review"
    knowledge_items ||--o{ review_items : "review knowledge"
    trips ||--o{ trip_days : "memiliki hari"
    trip_days ||--o{ itinerary_items : "berisi jadwal"
    places ||--o{ itinerary_items : "dikunjungi pada"
    trips ||--o{ shopping_items : "opsional terkait trip"
    places ||--o{ telegram_drafts : "saved_place_id"
```

### Daftar Lengkap 18 Tabel & Fungsinya

| No | Nama Tabel | Peran & Kolom Kunci | Index Utama |
|---|---|---|---|
| 1 | `schema_migrations` | Mencatat versi migrasi skema yang telah diterapkan (`version`, `applied_at`) agar migrasi bersifat idempoten. | PK(`version`) |
| 2 | `places` | Entitas inti katalog tempat (`id`, `name`, `category`, `food_type`, `country_slug/name`, `city_slug/name`, `district`, `address`, `lat`, `lng`, `maps_url`, `short_description`, `description`, `opening_hours`, `price_range`, `reservation_required`, `cover_image`, `gallery_images_json`, `in_collection`, `is_saved`, `verification_status`, `data_origin`, `embedding_json`, `last_checked_at`, `added_order`). | `idx_places_country_city`, `idx_places_category`, `idx_places_saved`, `idx_places_name` |
| 3 | `place_sources` | Menyimpan semua tautan referensi per tempat (`place_id`, `platform`, `label`, `url`, `canonical_url`, `note`, `strength`: `strong`/`clue`/`manual`, `fetched_at`). Digunakan untuk deteksi duplikat URL kuat. | `idx_place_sources_place_id`, `idx_place_sources_canonical_url` |
| 4 | `place_field_provenance` | Mencatat asal-usul, tingkat kepercayaan (`confidence`), status verifikasi, dan waktu cek setiap kolom yang diisi manual maupun oleh AI lokal. | `idx_provenance_place_field` |
| 5 | `trips` | Header rencana perjalanan (`id`, `name`, `country_name`, `city_name`, `start_date`, `end_date`, `hotel_name`, `hotel_address`, `hotel_lat/lng`, `travelers_count`, `preferences`, `notes`). | PK(`id`) |
| 6 | `trip_days` | Hari-hari dalam perjalanan (`trip_id`, `day_number`, `trip_date`, `theme_note` — juga menyimpan assignment kota per hari untuk multi-city). Unique `(trip_id, day_number)`. | UNIQUE(`trip_id`, `day_number`) |
| 7 | `itinerary_items` | Daftar stop dalam satu hari (`trip_day_id`, `place_id`, `sort_order`, `start_time`, `end_time`, `duration_minutes`, `locked`, `notes`, `route_url`, `travel_time_note`, `hours_note`). | `idx_itinerary_day_order` |
| 8 | `shopping_items` | Daftar belanja & oleh-oleh (`trip_id` opsional, `item_name`, `country_name`, `store_name`, `estimated_price`, `for_whom`, `status`: `planned`/`bought`/`skipped`, `notes`). | `idx_shopping_status` |
| 9 | `knowledge_items` | Basis pengetahuan perjalanan (`topic`, `title`, `content`, `source_label`, `source_url`, `source_type`: `web`/`user`/`ai_proposal`, `status`: `proposed`/`approved`/`rejected`/`conflict`, `confidence`, `active_version`). | `idx_knowledge_status` |
| 10 | `knowledge_place_links` | Tabel relasi many-to-many antara `knowledge_items` dan `places`. Memastikan penghapusan tempat hanya menghapus knowledge eksklusif dan mempertahankan knowledge bersama (*shared*). | `idx_kpl_place` |
| 11 | `knowledge_versions` | Riwayat lengkap setiap revisi `knowledge_items` (`knowledge_id`, `version_num`, `title`, `content`, `change_reason`, `changed_by`). | `idx_knowledge_versions_kid` |
| 12 | `review_items` | Antrean review untuk duplikat mirip, konflik data tempat, klarifikasi, atau proposal knowledge (`item_type`, `status`, `target_place_id`, `candidate_place_id`, `knowledge_id`, `payload_json`, `resolution_note`). | `idx_review_status` |
| 13 | `jobs` | Antrean pekerjaan AI asinkron persisten (`job_type`, `status`: `pending`/`running`/`succeeded`/`failed`/`cancelled`, `priority`, `payload_json`, `result_json`, `error_message`, `model_used`, `fallback_used`, `attempts`, `max_attempts`). | `idx_jobs_status_priority` |
| 14 | `audit_events` | Log audit seluruh aksi penting pengguna, import, AI, dan sistem (`actor_label`, `actor_source`, `action`, `entity_type`, `entity_id`, `details_json`, `created_at`). | `idx_audit_created` |
| 15 | `chat_messages` | Riwayat percakapan grup Telegram per `group_id` (`telegram_message_id`, `sender_id`, `sender_name`, `role`, `content`, `metadata_json`). Dibersihkan oleh `/reset` tanpa menyentuh tabel lain. | `idx_chat_messages_group_created` |
| 16 | `telegram_drafts` | State draft interaktif bot Telegram (`group_id`, `owner_user_id`, `status`: `selecting`/`draft`/`clarifying`/`saved`/`cancelled`, `callback_nonce`, `candidates_json`, `draft_payload_json`, `missing_fields_json`, `saved_place_id`). | `idx_tg_drafts_group_status` |
| 17 | `auth_sessions` | Sesi login cookie dashboard yang tersimpan sebagai hash (`token_hash`, `actor_label`, `expires_at`, `last_seen_at`). | PK(`token_hash`) |
| 18 | `auth_attempts` | Pelacak percobaan PIN gagal per IP untuk mekanisme rate-limit lockout (`ip_key`, `failed_count`, `locked_until`). | PK(`ip_key`) |

---

## 5. Strategi Backup, Restore & Sinkronisasi Google Drive

### 5.1 Backup Lokal Atomic
- Menggunakan SQLite Online Backup API (`scripts/backup_db.py`) sehingga aman dijalankan bahkan saat aplikasi sedang melayani transaksi WAL.
- Disimpan di `/home/marshal/travel-ai-backups/travel_ai_YYYYMMDD_HHMMSS.db` dengan pembersihan otomatis untuk file yang lebih tua dari `14 hari`.
- Dapat dipicu melalui:
  1. **UI Dashboard**: Menu Profil → Pengaturan Sistem → **Backup Database Sekarang** (`POST /api/system/backup`).
  2. **Terminal CLI**: `/home/marshal/travel-ai/backend/.venv/bin/python /home/marshal/travel-ai/scripts/backup_db.py`.

### 5.2 Backup Cloud ke Google Drive (`Project Travel AI`)
- Folder tujuan Google Drive: **`Project Travel AI`** (`https://drive.google.com/drive/folders/1lsPaEqcFv9kQ1t_M67nZklXFZhBSgGew`).
- Berkas yang dibackup ke folder ini meliputi:
  - `AGENT.md` — Panduan engineering & aturan agent
  - `SKILL.md` — Runbook operasional & troubleshooting
  - `TRAVEL_AI_COMPLETE_GUIDE.md` — Dokumen panduan lengkap website, fitur, UI & database ini
  - `travel_ai_<timestamp>.db` — Snapshot atomic database SQLite terbaru

### 5.3 Pemulihan Data (*Disaster Recovery*)
1. Unduh snapshot `travel_ai_*.db` terbaru dari `/home/marshal/travel-ai-backups/` atau Google Drive `Project Travel AI`.
2. Verifikasi integritas terlebih dahulu pada salinan temp (non-destruktif):
   ```bash
   /home/marshal/travel-ai/backend/.venv/bin/python /home/marshal/travel-ai/scripts/restore_db.py <path_backup.db>
   ```
3. Terapkan restore ke database live:
   ```bash
   /home/marshal/travel-ai/backend/.venv/bin/python /home/marshal/travel-ai/scripts/restore_db.py <path_backup.db> \
     --target /home/marshal/travel-ai/data/travel_ai.db --overwrite
   ```
4. Muat ulang layanan `travel-ai.service` dan pastikan `GET /api/health` mengembalikan `{"status":"ok","dbOk":true,...}`.
