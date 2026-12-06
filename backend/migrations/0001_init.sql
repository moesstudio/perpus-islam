-- ============================================================================
-- Perpus Islam (Opsi A: Rust Axum + SQLx + PostgreSQL + Tantivy)
-- Skema Database Awal (16 tabel)
-- ============================================================================
--
-- Model Kontrol Akses (Access Rules):
-- 1. Otentikasi & otorisasi dijalankan di data-layer Rust melalui extractor
--    `AuthUser` (memverifikasi cookie sesi HttpOnly terhadap `user_sessions`
--    yang belum kedaluwarsa/dicabut).
-- 2. Seluruh tabel milik pengguna (`user_sessions`, `password_reset_tokens`,
--    `user_reading_preferences`, `book_highlights`, `bookmark_collections`,
--    `reading_activities`, `ai_conversations`, `ai_messages`, `order_payments`)
--    WAJIB difilter dengan `WHERE user_id = $auth_user_id` di setiap query.
-- 3. Akses kitab & unduhan melewati fungsi `require_book_access(user, book)`:
--    kitab `access_tier = 'pro'` ditolak (403) kecuali `user.tier = 'pro'`.
-- 4. Pemotongan kuota (Tanya AI, Terjemah/Harakat, Unduhan) dilakukan atomik
--    dalam transaksi SQL (`UPDATE users ... WHERE ... RETURNING ...`).
-- 5. Jika di-host di Supabase, kebijakan Row Level Security (RLS) yang setara
--    dapat diaktifkan sebagai lapis pertahanan kedua menggunakan `auth.uid()`.
--
-- Konvensi:
-- - Semua waktu bertipe `timestamptz` (disimpan UTC).
-- - Uang disimpan sebagai bilangan bulat unit terkecil (`amount_minor`) + `currency`.
-- - Setiap foreign key memiliki aturan `ON DELETE` eksplisit.
-- ============================================================================

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- 1. Pengguna & status tier/kuota
create table users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  password_hash text, -- nullable untuk akun Google OAuth
  google_id text unique,
  locale text not null default 'id'
    check (locale in ('id', 'ar', 'en')),
  tier text not null default 'free'
    check (tier in ('free', 'pro')),
  pro_activated_at timestamptz,
  free_ai_trial_started_at timestamptz,
  ai_daily_used int not null default 0 check (ai_daily_used >= 0),
  ai_daily_reset_date date not null default (now() at time zone 'Asia/Jakarta')::date,
  ai_balance_credits int not null default 0 check (ai_balance_credits >= 0),
  translate_quota_used int not null default 0 check (translate_quota_used >= 0),
  download_quota_used int not null default 0 check (download_quota_used >= 0),
  promoter_code text,
  timezone text not null default 'Asia/Jakarta',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index users_email_lower_uq on users (lower(email));
create index users_tier_idx on users (tier);

-- 2. Sesi login (cookie HttpOnly + token APK wrapper)
create table user_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  device_label text,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index user_sessions_user_expires_idx on user_sessions (user_id, expires_at);

-- 3. Token lupa kata sandi
create table password_reset_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index password_reset_tokens_user_expires_idx on password_reset_tokens (user_id, expires_at);

-- 4. Pembatasan registrasi harian per IP / perangkat
create table registration_rate_limits (
  id uuid primary key default gen_random_uuid(),
  ip_hash text not null,
  registration_date date not null,
  attempt_count int not null default 1 check (attempt_count > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index registration_rate_limits_ip_date_uq
  on registration_rate_limits (ip_hash, registration_date);

-- 5. Preferensi tampilan baca & katalog per pengguna (S21)
create table user_reading_preferences (
  user_id uuid primary key references users(id) on delete cascade,
  pdf_night_mode boolean not null default false,
  catalog_columns smallint not null default 2 check (catalog_columns in (2, 3)),
  arabic_font_family text not null default 'naskh'
    check (arabic_font_family in ('naskh', 'amiri', 'scheherazade')),
  arabic_font_scale_pct smallint not null default 100
    check (arabic_font_scale_pct between 70 and 200),
  prefer_harakat boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Direktori Fan Ilmu (S06)
create table fans (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  sort_order int not null default 0,
  color_token text not null default 'blue',
  icon_name text not null default 'book',
  book_count_cached int not null default 0 check (book_count_cached >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index fans_sort_count_idx on fans (sort_order, book_count_cached desc);

-- 7. Daftar Pengarang / Ulama (S05, S07)
create table authors (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_latin text not null,
  name_arabic text not null,
  bio text,
  book_count_cached int not null default 0 check (book_count_cached >= 0),
  fan_count_cached int not null default 0 check (fan_count_cached >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index authors_count_name_idx on authors (book_count_cached desc, name_latin);
create index authors_name_latin_trgm_idx on authors using gin (name_latin gin_trgm_ops);
create index authors_name_arabic_trgm_idx on authors using gin (name_arabic gin_trgm_ops);

-- 8. Katalog & metadata kitab (S03, S04, S13)
create table books (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title_latin text not null,
  title_arabic text not null,
  author_id uuid not null references authors(id) on delete restrict,
  fan_id uuid not null references fans(id) on delete restrict,
  parent_book_id uuid references books(id) on delete set null,
  mazhab text not null default 'general'
    check (mazhab in ('syafii', 'maliki', 'hanafi', 'hanbali', 'general')),
  format_type text not null default 'teks'
    check (format_type in ('teks', 'makna', 'terjemah')),
  has_digital_text boolean not null default false,
  has_makna boolean not null default false,
  access_tier text not null default 'pro'
    check (access_tier in ('free', 'pro')),
  total_volumes int not null default 1 check (total_volumes >= 1),
  total_pages int not null default 0 check (total_pages >= 0),
  total_digital_sheets int not null default 0 check (total_digital_sheets >= 0),
  edition_info text,
  relation_note text,
  source_info text,
  license_note text,
  file_size_bytes bigint check (file_size_bytes is null or file_size_bytes >= 0),
  cover_palette text not null default 'navy',
  pdf_storage_key text,
  makna_storage_key text,
  read_count bigint not null default 0 check (read_count >= 0),
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index books_author_id_idx on books (author_id);
create index books_fan_id_idx on books (fan_id);
create index books_parent_book_id_idx on books (parent_book_id);
create index books_filter_idx on books (fan_id, mazhab, has_digital_text);
create index books_tier_featured_idx on books (access_tier, is_featured);
create index books_read_count_idx on books (read_count desc);
create index books_created_at_idx on books (created_at desc);
create index books_title_latin_trgm_idx on books using gin (title_latin gin_trgm_ops);
create index books_title_arabic_trgm_idx on books using gin (title_arabic gin_trgm_ops);

-- 9. Lembaran/halaman teks digital kitab Arab (S14, S18)
create table book_pages (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references books(id) on delete cascade,
  volume_number int not null default 1 check (volume_number >= 1),
  page_number int not null check (page_number >= 1),
  sheet_number int not null check (sheet_number >= 1),
  chapter_title text,
  content_arabic_raw text not null,
  content_arabic_normalized text not null,
  has_harakat boolean not null default false,
  content_with_harakat_cached text,
  translation_id_cached text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index book_pages_book_sheet_uq on book_pages (book_id, sheet_number);
create index book_pages_book_vol_page_idx on book_pages (book_id, volume_number, page_number);

-- 10. Anotasi Stabilo 5 warna pada Reader Teks maupun PDF Makna (S18, S19)
create table book_highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  book_id uuid not null references books(id) on delete cascade,
  reader_mode text not null check (reader_mode in ('text', 'pdf_makna')),
  page_or_sheet_number int not null check (page_or_sheet_number >= 1),
  color text not null check (color in ('yellow', 'green', 'pink', 'blue', 'orange')),
  selection_payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index book_highlights_user_book_idx
  on book_highlights (user_id, book_id, reader_mode, page_or_sheet_number);
create index book_highlights_book_id_idx on book_highlights (book_id);

-- 11. Koleksi Saya / bookmark kitab (S11, S13)
create table bookmark_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  book_id uuid not null references books(id) on delete cascade,
  last_volume int not null default 1 check (last_volume >= 1),
  last_page int not null default 1 check (last_page >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index bookmark_collections_user_book_uq on bookmark_collections (user_id, book_id);
create index bookmark_collections_book_id_idx on bookmark_collections (book_id);

-- 12. Aktivitas & progres baca harian (S03 Lanjutkan Membaca, S20 Aktivitas Baca)
create table reading_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  book_id uuid not null references books(id) on delete cascade,
  activity_date date not null,
  duration_seconds int not null default 0 check (duration_seconds >= 0),
  last_volume int not null default 1 check (last_volume >= 1),
  last_page int not null default 1 check (last_page >= 1),
  last_sheet int not null default 1 check (last_sheet >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index reading_activities_user_book_date_uq
  on reading_activities (user_id, book_id, activity_date);
create index reading_activities_user_date_idx
  on reading_activities (user_id, activity_date desc);
create index reading_activities_user_updated_idx
  on reading_activities (user_id, updated_at desc);
create index reading_activities_book_id_idx on reading_activities (book_id);

-- 13. Sesi percakapan Tanya AI + retensi otomatis 30 hari pasif (S15)
create table ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  scope_type text not null default 'all_books'
    check (scope_type in ('all_books', 'single_book')),
  scope_book_id uuid references books(id) on delete set null,
  title text not null,
  last_active_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index ai_conversations_user_active_idx on ai_conversations (user_id, last_active_at desc);
create index ai_conversations_expires_at_idx on ai_conversations (expires_at);
create index ai_conversations_scope_book_id_idx on ai_conversations (scope_book_id);

-- 14. Pesan obrolan Tanya AI & sitasi terverifikasi (S15)
create table ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references ai_conversations(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  citations jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create index ai_messages_conv_created_idx on ai_messages (conversation_id, created_at asc);
create index ai_messages_user_id_idx on ai_messages (user_id);

-- 15. Transaksi upgrade Pro & top-up saldo AI (S17)
create table order_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  order_type text not null check (order_type in ('pro_lifetime', 'ai_topup')),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'IDR',
  customer_name text not null,
  customer_email text not null,
  customer_phone_country text not null default '+62',
  customer_phone text not null,
  payment_method text not null check (payment_method in ('qris', 'va')),
  idempotency_key text not null unique,
  provider_reference text unique,
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'expired', 'failed')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index order_payments_user_created_idx on order_payments (user_id, created_at desc);
create index order_payments_status_idx on order_payments (status);

-- 16. Pengajuan penambahan kitab oleh pengguna (S03, S04, S16)
create table book_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  requested_title text not null,
  requested_author text,
  notes text,
  status text not null default 'pending'
    check (status in ('pending', 'reviewed', 'added', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index book_requests_status_created_idx on book_requests (status, created_at desc);
create index book_requests_user_id_idx on book_requests (user_id);
