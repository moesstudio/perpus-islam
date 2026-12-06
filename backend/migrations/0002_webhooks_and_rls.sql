-- ============================================================================
-- Migrasi 0002: Idempotensi Webhook, Dead-Letter Log Jobs, & Kebijakan RLS
-- ============================================================================

create table if not exists processed_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  status text not null default 'processed'
    check (status in ('processed', 'ignored', 'failed')),
  payload jsonb not null default '{}',
  processed_at timestamptz not null default now()
);

create unique index if not exists processed_webhook_events_provider_event_uq
  on processed_webhook_events (provider, event_id);

create table if not exists job_dead_letters (
  id uuid primary key default gen_random_uuid(),
  job_name text not null,
  error_message text not null,
  payload jsonb not null default '{}',
  failed_at timestamptz not null default now()
);

create index if not exists job_dead_letters_job_failed_idx
  on job_dead_letters (job_name, failed_at desc);

-- ============================================================================
-- Referensi Row Level Security (jika memakai Supabase PostgreSQL)
-- Aktifkan blok di bawah saat deploy di proyek Supabase:
--
-- alter table user_reading_preferences enable row level security;
-- create policy "own_preferences" on user_reading_preferences
--   using (auth.uid() = user_id) with check (auth.uid() = user_id);
--
-- alter table book_highlights enable row level security;
-- create policy "own_highlights" on book_highlights
--   using (auth.uid() = user_id) with check (auth.uid() = user_id);
--
-- alter table bookmark_collections enable row level security;
-- create policy "own_collections" on bookmark_collections
--   using (auth.uid() = user_id) with check (auth.uid() = user_id);
--
-- alter table reading_activities enable row level security;
-- create policy "own_reading_activities" on reading_activities
--   using (auth.uid() = user_id) with check (auth.uid() = user_id);
--
-- alter table ai_conversations enable row level security;
-- create policy "own_ai_conversations" on ai_conversations
--   using (auth.uid() = user_id) with check (auth.uid() = user_id);
--
-- alter table ai_messages enable row level security;
-- create policy "own_ai_messages" on ai_messages
--   using (auth.uid() = user_id) with check (auth.uid() = user_id);
--
-- alter table order_payments enable row level security;
-- create policy "own_order_payments" on order_payments
--   using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- ============================================================================
