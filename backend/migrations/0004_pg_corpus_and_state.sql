-- Ekstensi trigram untuk pencarian ibarat Arab di PostgreSQL
create extension if not exists pg_trgm;

-- Penyimpanan state aplikasi (pengguna, sesi, Stabilo, koleksi, obrolan AI, pesanan)
create table if not exists app_kv_state (
  key text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

-- Direktori Fan Ilmu korpus
create table if not exists corpus_fans (
  id text primary key,
  slug text not null unique,
  name text not null,
  sort_order int not null default 0,
  color_token text not null default 'emerald',
  book_count int not null default 0
);

-- Daftar Pengarang korpus
create table if not exists corpus_authors (
  id text primary key,
  slug text not null unique,
  name_latin text not null,
  name_arabic text not null,
  bio text not null default '',
  book_count int not null default 0,
  fan_count int not null default 0
);

-- Katalog Kitab korpus
create table if not exists corpus_books (
  id text primary key,
  slug text not null unique,
  title_latin text not null,
  title_arabic text not null,
  author_id text not null references corpus_authors(id) on delete restrict,
  author_slug text not null,
  author_name text not null,
  fan_id text not null references corpus_fans(id) on delete restrict,
  fan_slug text not null,
  fan_name text not null,
  mazhab text not null default 'general',
  format_type text not null default 'teks',
  has_digital_text boolean not null default true,
  has_makna boolean not null default false,
  access_tier text not null default 'free',
  total_volumes int not null default 1,
  total_pages int not null default 0,
  total_digital_sheets int not null default 0,
  edition_info text not null default '',
  relation_note text not null default '',
  source_info text not null default '',
  license_note text not null default '',
  file_size_bytes bigint not null default 0,
  cover_palette text not null default 'emerald',
  read_count bigint not null default 0,
  is_featured boolean not null default false
);

-- Lembaran Teks Arab & Terjemahan korpus (tersimpan di PostgreSQL agar hemat RAM)
create table if not exists corpus_pages (
  id text primary key,
  book_id text not null references corpus_books(id) on delete cascade,
  volume_number int not null default 1,
  page_number int not null default 1,
  sheet_number int not null default 1,
  chapter_title text not null default '',
  content_arabic_raw text not null,
  content_arabic_normalized text not null,
  has_harakat boolean not null default true,
  content_with_harakat_cached text not null default '',
  translation_id_cached text not null default '',
  unique (book_id, sheet_number)
);

create index if not exists idx_corpus_pages_book_sheet on corpus_pages (book_id, sheet_number);
create index if not exists idx_corpus_pages_fts_arabic on corpus_pages using gin (to_tsvector('simple', content_arabic_normalized));
create index if not exists idx_corpus_pages_trgm_arabic on corpus_pages using gin (content_arabic_normalized gin_trgm_ops);

alter table app_kv_state enable row level security;
alter table corpus_fans enable row level security;
alter table corpus_authors enable row level security;
alter table corpus_books enable row level security;
alter table corpus_pages enable row level security;
