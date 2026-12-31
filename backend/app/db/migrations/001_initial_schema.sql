-- Travel AI Initial SQLite Schema (WAL mode enabled at connection time)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS places (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT,
    food_type TEXT,
    country_slug TEXT NOT NULL,
    country_name TEXT NOT NULL,
    city_slug TEXT NOT NULL,
    city_name TEXT NOT NULL,
    district TEXT,
    address TEXT,
    lat REAL,
    lng REAL,
    maps_url TEXT,
    short_description TEXT,
    description TEXT,
    opening_hours TEXT,
    price_range TEXT,
    reservation_required TEXT NOT NULL DEFAULT 'unknown' CHECK (reservation_required IN ('unknown', 'yes', 'no')),
    cover_image TEXT NOT NULL DEFAULT '',
    gallery_images_json TEXT NOT NULL DEFAULT '[]',
    in_collection INTEGER NOT NULL DEFAULT 1,
    is_saved INTEGER NOT NULL DEFAULT 0,
    verification_status TEXT NOT NULL DEFAULT 'needs_review' CHECK (verification_status IN ('verified', 'needs_clarification', 'needs_review')),
    data_origin TEXT NOT NULL DEFAULT 'manual',
    embedding_json TEXT,
    last_checked_at TEXT,
    added_order INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_places_country_city ON places(country_slug, city_slug);
CREATE INDEX IF NOT EXISTS idx_places_category ON places(category);
CREATE INDEX IF NOT EXISTS idx_places_saved ON places(is_saved);
CREATE INDEX IF NOT EXISTS idx_places_name ON places(name);

CREATE TABLE IF NOT EXISTS place_sources (
    id TEXT PRIMARY KEY,
    place_id TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
    platform TEXT NOT NULL DEFAULT 'Website',
    label TEXT NOT NULL,
    url TEXT,
    canonical_url TEXT,
    note TEXT,
    strength TEXT NOT NULL DEFAULT 'clue' CHECK (strength IN ('strong', 'clue', 'manual')),
    fetched_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_place_sources_place_id ON place_sources(place_id);
CREATE INDEX IF NOT EXISTS idx_place_sources_canonical_url ON place_sources(canonical_url);

CREATE TABLE IF NOT EXISTS place_field_provenance (
    id TEXT PRIMARY KEY,
    place_id TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
    field_name TEXT NOT NULL,
    value_snapshot TEXT,
    source_type TEXT NOT NULL DEFAULT 'manual',
    source_url TEXT,
    confidence REAL NOT NULL DEFAULT 0.5,
    verified INTEGER NOT NULL DEFAULT 0,
    checked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_by TEXT NOT NULL DEFAULT 'system'
);

CREATE INDEX IF NOT EXISTS idx_provenance_place_field ON place_field_provenance(place_id, field_name);

CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    telegram_message_id INTEGER,
    sender_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_group_created ON chat_messages(group_id, created_at);

CREATE TABLE IF NOT EXISTS knowledge_items (
    id TEXT PRIMARY KEY,
    topic TEXT NOT NULL DEFAULT 'general',
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    source_label TEXT NOT NULL DEFAULT 'manual',
    source_url TEXT,
    source_type TEXT NOT NULL DEFAULT 'user' CHECK (source_type IN ('web', 'user', 'ai_proposal')),
    status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'rejected', 'conflict')),
    confidence REAL NOT NULL DEFAULT 0.6,
    active_version INTEGER NOT NULL DEFAULT 1,
    last_checked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    created_by TEXT NOT NULL DEFAULT 'system',
    approved_by TEXT,
    approved_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_knowledge_status ON knowledge_items(status);

CREATE TABLE IF NOT EXISTS knowledge_place_links (
    knowledge_id TEXT NOT NULL REFERENCES knowledge_items(id) ON DELETE CASCADE,
    place_id TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
    PRIMARY KEY (knowledge_id, place_id)
);

CREATE INDEX IF NOT EXISTS idx_kpl_place ON knowledge_place_links(place_id);

CREATE TABLE IF NOT EXISTS knowledge_versions (
    id TEXT PRIMARY KEY,
    knowledge_id TEXT NOT NULL REFERENCES knowledge_items(id) ON DELETE CASCADE,
    version_num INTEGER NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    source_label TEXT NOT NULL,
    source_url TEXT,
    source_type TEXT NOT NULL,
    change_reason TEXT,
    changed_by TEXT NOT NULL DEFAULT 'system',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_knowledge_versions_kid ON knowledge_versions(knowledge_id, version_num);

CREATE TABLE IF NOT EXISTS review_items (
    id TEXT PRIMARY KEY,
    item_type TEXT NOT NULL CHECK (item_type IN ('duplicate_place', 'conflict_place', 'knowledge_proposal', 'knowledge_conflict', 'place_clarification')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'merged', 'resolved')),
    target_place_id TEXT REFERENCES places(id) ON DELETE CASCADE,
    candidate_place_id TEXT REFERENCES places(id) ON DELETE SET NULL,
    knowledge_id TEXT REFERENCES knowledge_items(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}',
    resolution_note TEXT,
    resolved_by TEXT,
    resolved_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_review_status ON review_items(status);

CREATE TABLE IF NOT EXISTS trips (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    country_name TEXT NOT NULL,
    city_name TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    hotel_name TEXT,
    hotel_address TEXT,
    hotel_lat REAL,
    hotel_lng REAL,
    travelers_count INTEGER NOT NULL DEFAULT 2,
    preferences TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT 'dashboard',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS trip_days (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    day_number INTEGER NOT NULL,
    trip_date TEXT NOT NULL,
    theme_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (trip_id, day_number)
);

CREATE TABLE IF NOT EXISTS itinerary_items (
    id TEXT PRIMARY KEY,
    trip_day_id TEXT NOT NULL REFERENCES trip_days(id) ON DELETE CASCADE,
    place_id TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 1,
    start_time TEXT NOT NULL DEFAULT '09:00',
    end_time TEXT NOT NULL DEFAULT '10:30',
    duration_minutes INTEGER NOT NULL DEFAULT 90,
    locked INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    route_url TEXT,
    travel_time_note TEXT NOT NULL DEFAULT 'Waktu tempuh belum terverifikasi',
    hours_note TEXT NOT NULL DEFAULT 'Jam buka belum terverifikasi',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_itinerary_day_order ON itinerary_items(trip_day_id, sort_order);

CREATE TABLE IF NOT EXISTS shopping_items (
    id TEXT PRIMARY KEY,
    trip_id TEXT REFERENCES trips(id) ON DELETE SET NULL,
    item_name TEXT NOT NULL,
    country_name TEXT NOT NULL,
    store_name TEXT NOT NULL DEFAULT '',
    estimated_price TEXT NOT NULL DEFAULT '',
    for_whom TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'bought', 'skipped')),
    notes TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT 'dashboard',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_shopping_status ON shopping_items(status);

CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    job_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'succeeded', 'failed', 'cancelled')),
    priority INTEGER NOT NULL DEFAULT 50,
    payload_json TEXT NOT NULL DEFAULT '{}',
    result_json TEXT,
    error_message TEXT,
    model_used TEXT,
    fallback_used INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 2,
    created_by TEXT NOT NULL DEFAULT 'system',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    started_at TEXT,
    finished_at TEXT,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_jobs_status_priority ON jobs(status, priority, created_at);

CREATE TABLE IF NOT EXISTS audit_events (
    id TEXT PRIMARY KEY,
    actor_label TEXT NOT NULL DEFAULT 'system',
    actor_source TEXT NOT NULL DEFAULT 'system',
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_events(created_at DESC);

CREATE TABLE IF NOT EXISTS telegram_drafts (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    owner_user_id INTEGER NOT NULL,
    owner_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('selecting', 'draft', 'clarifying', 'saved', 'cancelled')),
    callback_nonce TEXT NOT NULL,
    candidates_json TEXT NOT NULL DEFAULT '[]',
    draft_payload_json TEXT NOT NULL DEFAULT '{}',
    missing_fields_json TEXT NOT NULL DEFAULT '[]',
    message_id INTEGER,
    saved_place_id TEXT REFERENCES places(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_tg_drafts_group_status ON telegram_drafts(group_id, status);

CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash TEXT PRIMARY KEY,
    actor_label TEXT NOT NULL DEFAULT 'Traveler',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    expires_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS auth_attempts (
    ip_key TEXT PRIMARY KEY,
    failed_count INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
