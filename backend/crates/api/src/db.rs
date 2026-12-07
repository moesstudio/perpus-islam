use anyhow::Result;
use sqlx::postgres::PgPoolOptions;
use sqlx::{PgPool, Row};
use turats_core::arabic::normalize_arabic;
use turats_core::models::{Author, Book, BookPage, Fan};
use turats_core::seed::SeedCatalog;
use turats_search::SearchHit;

use crate::state::PersistedStore;

const RUNTIME_DDL: &[&str] = &[
    "CREATE EXTENSION IF NOT EXISTS pg_trgm",
    "CREATE TABLE IF NOT EXISTS app_kv_state (
        key text PRIMARY KEY,
        payload jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
    )",
    "CREATE TABLE IF NOT EXISTS corpus_fans (
        id text PRIMARY KEY,
        slug text NOT NULL UNIQUE,
        name text NOT NULL,
        sort_order int NOT NULL DEFAULT 0,
        color_token text NOT NULL DEFAULT 'emerald',
        book_count int NOT NULL DEFAULT 0
    )",
    "CREATE TABLE IF NOT EXISTS corpus_authors (
        id text PRIMARY KEY,
        slug text NOT NULL UNIQUE,
        name_latin text NOT NULL,
        name_arabic text NOT NULL,
        bio text NOT NULL DEFAULT '',
        book_count int NOT NULL DEFAULT 0,
        fan_count int NOT NULL DEFAULT 0
    )",
    "CREATE TABLE IF NOT EXISTS corpus_books (
        id text PRIMARY KEY,
        slug text NOT NULL UNIQUE,
        title_latin text NOT NULL,
        title_arabic text NOT NULL,
        author_id text NOT NULL REFERENCES corpus_authors(id) ON DELETE RESTRICT,
        author_slug text NOT NULL,
        author_name text NOT NULL,
        fan_id text NOT NULL REFERENCES corpus_fans(id) ON DELETE RESTRICT,
        fan_slug text NOT NULL,
        fan_name text NOT NULL,
        mazhab text NOT NULL DEFAULT 'general',
        format_type text NOT NULL DEFAULT 'teks',
        has_digital_text boolean NOT NULL DEFAULT true,
        has_makna boolean NOT NULL DEFAULT false,
        access_tier text NOT NULL DEFAULT 'free',
        total_volumes int NOT NULL DEFAULT 1,
        total_pages int NOT NULL DEFAULT 0,
        total_digital_sheets int NOT NULL DEFAULT 0,
        edition_info text NOT NULL DEFAULT '',
        relation_note text NOT NULL DEFAULT '',
        source_info text NOT NULL DEFAULT '',
        license_note text NOT NULL DEFAULT '',
        file_size_bytes bigint NOT NULL DEFAULT 0,
        cover_palette text NOT NULL DEFAULT 'emerald',
        read_count bigint NOT NULL DEFAULT 0,
        is_featured boolean NOT NULL DEFAULT false
    )",
    "CREATE TABLE IF NOT EXISTS corpus_pages (
        id text PRIMARY KEY,
        book_id text NOT NULL REFERENCES corpus_books(id) ON DELETE CASCADE,
        volume_number int NOT NULL DEFAULT 1,
        page_number int NOT NULL DEFAULT 1,
        sheet_number int NOT NULL DEFAULT 1,
        chapter_title text NOT NULL DEFAULT '',
        content_arabic_raw text NOT NULL,
        content_arabic_normalized text NOT NULL,
        has_harakat boolean NOT NULL DEFAULT true,
        content_with_harakat_cached text NOT NULL DEFAULT '',
        translation_id_cached text NOT NULL DEFAULT '',
        UNIQUE (book_id, sheet_number)
    )",
    "CREATE INDEX IF NOT EXISTS idx_corpus_pages_book_sheet ON corpus_pages (book_id, sheet_number)",
    "CREATE INDEX IF NOT EXISTS idx_corpus_pages_fts_arabic ON corpus_pages USING gin (to_tsvector('simple', content_arabic_normalized))",
    "CREATE INDEX IF NOT EXISTS idx_corpus_pages_trgm_arabic ON corpus_pages USING gin (content_arabic_normalized gin_trgm_ops)",
    "CREATE TABLE IF NOT EXISTS corpus_sheet_enrichments (
        book_id text NOT NULL REFERENCES corpus_books(id) ON DELETE CASCADE,
        sheet_number int NOT NULL,
        content_with_harakat text NOT NULL DEFAULT '',
        translation_id text NOT NULL DEFAULT '',
        source text NOT NULL DEFAULT 'cache',
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (book_id, sheet_number)
    )",
    "ALTER TABLE app_kv_state ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE corpus_fans ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE corpus_authors ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE corpus_books ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE corpus_pages ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE corpus_sheet_enrichments ENABLE ROW LEVEL SECURITY",
];

pub async fn connect_and_migrate(database_url: &str) -> Result<PgPool> {
    let pool = PgPoolOptions::new()
        .max_connections(10)
        .connect(database_url)
        .await?;
    ensure_runtime_schema(&pool).await?;
    Ok(pool)
}

async fn ensure_runtime_schema(pool: &PgPool) -> Result<()> {
    for stmt in RUNTIME_DDL {
        sqlx::query(stmt).execute(pool).await?;
    }
    Ok(())
}

pub async fn health_check(pool: &PgPool) -> bool {
    sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(pool)
        .await
        .is_ok()
}

pub async fn load_persisted_state(pool: &PgPool) -> Result<Option<PersistedStore>> {
    let row_opt = sqlx::query("SELECT payload FROM app_kv_state WHERE key = 'main'")
        .fetch_optional(pool)
        .await?;
    let Some(row) = row_opt else {
        return Ok(None);
    };
    let val: serde_json::Value = row.try_get("payload")?;
    let store: PersistedStore = serde_json::from_value(val)?;
    Ok(Some(store))
}

pub async fn save_persisted_state(pool: &PgPool, store: &PersistedStore) -> Result<()> {
    // Jangan duplikasi catalog_override ke JSONB karena korpus utama ada di tabel corpus_*
    let mut light = store.clone();
    light.catalog_override = None;
    let payload = serde_json::to_value(&light)?;
    sqlx::query(
        "INSERT INTO app_kv_state (key, payload, updated_at)
         VALUES ('main', $1, now())
         ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()",
    )
    .bind(payload)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn seed_corpus_if_empty(pool: &PgPool, seed: &SeedCatalog) -> Result<()> {
    let seed_present: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM corpus_books WHERE slug = 'fathul-qarib'")
        .fetch_one(pool)
        .await?;
    if seed_present > 0 {
        return Ok(());
    }

    for fan in &seed.fans {
        upsert_fan_pg(pool, fan).await?;
    }
    for author in &seed.authors {
        upsert_author_pg(pool, author).await?;
    }
    for book in &seed.books {
        upsert_book_pg(pool, book).await?;
    }
    for page in &seed.pages {
        insert_page_pg(pool, page).await?;
    }
    recompute_counts_pg(pool).await?;
    Ok(())
}

pub async fn upsert_fan_pg(pool: &PgPool, fan: &Fan) -> Result<()> {
    sqlx::query(
        "INSERT INTO corpus_fans (id, slug, name, sort_order, color_token, book_count)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET
           slug = EXCLUDED.slug,
           name = EXCLUDED.name,
           sort_order = EXCLUDED.sort_order,
           color_token = EXCLUDED.color_token,
           book_count = EXCLUDED.book_count",
    )
    .bind(&fan.id)
    .bind(&fan.slug)
    .bind(&fan.name)
    .bind(fan.sort_order)
    .bind(&fan.color_token)
    .bind(fan.book_count as i32)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn upsert_author_pg(pool: &PgPool, author: &Author) -> Result<()> {
    sqlx::query(
        "INSERT INTO corpus_authors (id, slug, name_latin, name_arabic, bio, book_count, fan_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET
           slug = EXCLUDED.slug,
           name_latin = EXCLUDED.name_latin,
           name_arabic = EXCLUDED.name_arabic,
           bio = EXCLUDED.bio,
           book_count = EXCLUDED.book_count,
           fan_count = EXCLUDED.fan_count",
    )
    .bind(&author.id)
    .bind(&author.slug)
    .bind(&author.name_latin)
    .bind(&author.name_arabic)
    .bind(&author.bio)
    .bind(author.book_count as i32)
    .bind(author.fan_count as i32)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn upsert_book_pg(pool: &PgPool, book: &Book) -> Result<()> {
    sqlx::query(
        "INSERT INTO corpus_books (
            id, slug, title_latin, title_arabic,
            author_id, author_slug, author_name,
            fan_id, fan_slug, fan_name,
            mazhab, format_type, has_digital_text, has_makna, access_tier,
            total_volumes, total_pages, total_digital_sheets,
            edition_info, relation_note, source_info, license_note,
            file_size_bytes, cover_palette, read_count, is_featured
         ) VALUES (
            $1, $2, $3, $4,
            $5, $6, $7,
            $8, $9, $10,
            $11, $12, $13, $14, $15,
            $16, $17, $18,
            $19, $20, $21, $22,
            $23, $24, $25, $26
         )
         ON CONFLICT (id) DO UPDATE SET
            slug = EXCLUDED.slug,
            title_latin = EXCLUDED.title_latin,
            title_arabic = EXCLUDED.title_arabic,
            mazhab = EXCLUDED.mazhab,
            format_type = EXCLUDED.format_type,
            has_digital_text = EXCLUDED.has_digital_text,
            has_makna = EXCLUDED.has_makna,
            access_tier = EXCLUDED.access_tier,
            total_volumes = EXCLUDED.total_volumes,
            total_pages = EXCLUDED.total_pages,
            total_digital_sheets = EXCLUDED.total_digital_sheets,
            edition_info = EXCLUDED.edition_info,
            relation_note = EXCLUDED.relation_note,
            source_info = EXCLUDED.source_info,
            license_note = EXCLUDED.license_note,
            file_size_bytes = EXCLUDED.file_size_bytes,
            cover_palette = EXCLUDED.cover_palette,
            read_count = EXCLUDED.read_count,
            is_featured = EXCLUDED.is_featured",
    )
    .bind(&book.id)
    .bind(&book.slug)
    .bind(&book.title_latin)
    .bind(&book.title_arabic)
    .bind(&book.author_id)
    .bind(&book.author_slug)
    .bind(&book.author_name)
    .bind(&book.fan_id)
    .bind(&book.fan_slug)
    .bind(&book.fan_name)
    .bind(&book.mazhab)
    .bind(&book.format_type)
    .bind(book.has_digital_text)
    .bind(book.has_makna)
    .bind(&book.access_tier)
    .bind(book.total_volumes)
    .bind(book.total_pages)
    .bind(book.total_digital_sheets)
    .bind(&book.edition_info)
    .bind(&book.relation_note)
    .bind(&book.source_info)
    .bind(&book.license_note)
    .bind(book.file_size_bytes as i64)
    .bind(&book.cover_palette)
    .bind(book.read_count as i64)
    .bind(book.is_featured)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn insert_page_pg(pool: &PgPool, page: &BookPage) -> Result<()> {
    sqlx::query(
        "INSERT INTO corpus_pages (
            id, book_id, volume_number, page_number, sheet_number,
            chapter_title, content_arabic_raw, content_arabic_normalized,
            has_harakat, content_with_harakat_cached, translation_id_cached
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (book_id, sheet_number) DO UPDATE SET
            volume_number = EXCLUDED.volume_number,
            page_number = EXCLUDED.page_number,
            chapter_title = EXCLUDED.chapter_title,
            content_arabic_raw = EXCLUDED.content_arabic_raw,
            content_arabic_normalized = EXCLUDED.content_arabic_normalized,
            has_harakat = EXCLUDED.has_harakat,
            content_with_harakat_cached = EXCLUDED.content_with_harakat_cached,
            translation_id_cached = EXCLUDED.translation_id_cached",
    )
    .bind(&page.id)
    .bind(&page.book_id)
    .bind(page.volume_number)
    .bind(page.page_number)
    .bind(page.sheet_number)
    .bind(&page.chapter_title)
    .bind(&page.content_arabic_raw)
    .bind(&page.content_arabic_normalized)
    .bind(page.has_harakat)
    .bind(&page.content_with_harakat_cached)
    .bind(&page.translation_id_cached)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn insert_pages_batch_pg(pool: &PgPool, pages: &[BookPage]) -> Result<usize> {
    if pages.is_empty() {
        return Ok(0);
    }
    let mut tx = pool.begin().await?;
    for page in pages {
        sqlx::query(
            "INSERT INTO corpus_pages (
                id, book_id, volume_number, page_number, sheet_number,
                chapter_title, content_arabic_raw, content_arabic_normalized,
                has_harakat, content_with_harakat_cached, translation_id_cached
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             ON CONFLICT (book_id, sheet_number) DO UPDATE SET
                volume_number = EXCLUDED.volume_number,
                page_number = EXCLUDED.page_number,
                chapter_title = EXCLUDED.chapter_title,
                content_arabic_raw = EXCLUDED.content_arabic_raw,
                content_arabic_normalized = EXCLUDED.content_arabic_normalized,
                has_harakat = EXCLUDED.has_harakat,
                content_with_harakat_cached = EXCLUDED.content_with_harakat_cached,
                translation_id_cached = EXCLUDED.translation_id_cached",
        )
        .bind(&page.id)
        .bind(&page.book_id)
        .bind(page.volume_number)
        .bind(page.page_number)
        .bind(page.sheet_number)
        .bind(&page.chapter_title)
        .bind(&page.content_arabic_raw)
        .bind(&page.content_arabic_normalized)
        .bind(page.has_harakat)
        .bind(&page.content_with_harakat_cached)
        .bind(&page.translation_id_cached)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(pages.len())
}

pub async fn delete_book_pg(pool: &PgPool, book_id: &str) -> Result<bool> {
    let res = sqlx::query("DELETE FROM corpus_books WHERE id = $1")
        .bind(book_id)
        .execute(pool)
        .await?;
    recompute_counts_pg(pool).await?;
    Ok(res.rows_affected() > 0)
}

pub async fn delete_page_pg(pool: &PgPool, book_id: &str, page_id: &str) -> Result<bool> {
    let res = sqlx::query("DELETE FROM corpus_pages WHERE book_id = $1 AND id = $2")
        .bind(book_id)
        .bind(page_id)
        .execute(pool)
        .await?;
    recompute_counts_pg(pool).await?;
    Ok(res.rows_affected() > 0)
}

pub async fn recompute_counts_pg(pool: &PgPool) -> Result<()> {
    sqlx::query(
        "UPDATE corpus_books b
         SET total_digital_sheets = COALESCE(sub.cnt, 0),
             total_pages = GREATEST(b.total_pages, COALESCE(sub.cnt, 0)),
             has_digital_text = (COALESCE(sub.cnt, 0) > 0)
         FROM (
             SELECT book_id, COUNT(*)::int AS cnt FROM corpus_pages GROUP BY book_id
         ) sub
         WHERE b.id = sub.book_id",
    )
    .execute(pool)
    .await?;

    sqlx::query(
        "UPDATE corpus_books b
         SET total_digital_sheets = 0, has_digital_text = false
         WHERE NOT EXISTS (SELECT 1 FROM corpus_pages p WHERE p.book_id = b.id)
           AND b.source_info NOT LIKE 'r2:%'",
    )
    .execute(pool)
    .await?;

    sqlx::query(
        "UPDATE corpus_fans f
         SET book_count = (SELECT COUNT(*)::int FROM corpus_books b WHERE b.fan_id = f.id)",
    )
    .execute(pool)
    .await?;

    sqlx::query(
        "UPDATE corpus_authors a
         SET book_count = (SELECT COUNT(*)::int FROM corpus_books b WHERE b.author_id = a.id),
             fan_count = (SELECT COUNT(DISTINCT b.fan_id)::int FROM corpus_books b WHERE b.author_id = a.id)",
    )
    .execute(pool)
    .await?;

    Ok(())
}

pub async fn load_corpus_metadata(pool: &PgPool) -> Result<(Vec<Fan>, Vec<Author>, Vec<Book>, usize)> {
    let fan_rows = sqlx::query(
        "SELECT id, slug, name, sort_order, color_token, book_count
         FROM corpus_fans ORDER BY sort_order ASC, name ASC",
    )
    .fetch_all(pool)
    .await?;

    let mut fans = Vec::with_capacity(fan_rows.len());
    for row in fan_rows {
        fans.push(Fan {
            id: row.try_get("id")?,
            slug: row.try_get("slug")?,
            name: row.try_get("name")?,
            sort_order: row.try_get("sort_order")?,
            color_token: row.try_get("color_token")?,
            book_count: row.try_get::<i32, _>("book_count")?.max(0) as usize,
        });
    }

    let author_rows = sqlx::query(
        "SELECT id, slug, name_latin, name_arabic, bio, book_count, fan_count
         FROM corpus_authors ORDER BY book_count DESC, name_latin ASC",
    )
    .fetch_all(pool)
    .await?;

    let mut authors = Vec::with_capacity(author_rows.len());
    for row in author_rows {
        authors.push(Author {
            id: row.try_get("id")?,
            slug: row.try_get("slug")?,
            name_latin: row.try_get("name_latin")?,
            name_arabic: row.try_get("name_arabic")?,
            bio: row.try_get("bio")?,
            book_count: row.try_get::<i32, _>("book_count")?.max(0) as usize,
            fan_count: row.try_get::<i32, _>("fan_count")?.max(0) as usize,
        });
    }

    let book_rows = sqlx::query(
        "SELECT id, slug, title_latin, title_arabic,
                author_id, author_slug, author_name,
                fan_id, fan_slug, fan_name,
                mazhab, format_type, has_digital_text, has_makna, access_tier,
                total_volumes, total_pages, total_digital_sheets,
                edition_info, relation_note, source_info, license_note,
                file_size_bytes, cover_palette, read_count, is_featured
         FROM corpus_books
         ORDER BY read_count DESC, title_latin ASC",
    )
    .fetch_all(pool)
    .await?;

    let mut books = Vec::with_capacity(book_rows.len());
    for row in book_rows {
        books.push(Book {
            id: row.try_get("id")?,
            slug: row.try_get("slug")?,
            title_latin: row.try_get("title_latin")?,
            title_arabic: row.try_get("title_arabic")?,
            author_id: row.try_get("author_id")?,
            author_slug: row.try_get("author_slug")?,
            author_name: row.try_get("author_name")?,
            fan_id: row.try_get("fan_id")?,
            fan_slug: row.try_get("fan_slug")?,
            fan_name: row.try_get("fan_name")?,
            mazhab: row.try_get("mazhab")?,
            format_type: row.try_get("format_type")?,
            has_digital_text: row.try_get("has_digital_text")?,
            has_makna: row.try_get("has_makna")?,
            access_tier: row.try_get("access_tier")?,
            total_volumes: row.try_get("total_volumes")?,
            total_pages: row.try_get("total_pages")?,
            total_digital_sheets: row.try_get("total_digital_sheets")?,
            edition_info: row.try_get("edition_info")?,
            relation_note: row.try_get("relation_note")?,
            source_info: row.try_get("source_info")?,
            license_note: row.try_get("license_note")?,
            file_size_bytes: row.try_get::<i64, _>("file_size_bytes")?.max(0) as u64,
            cover_palette: row.try_get("cover_palette")?,
            read_count: row.try_get::<i64, _>("read_count")?.max(0) as u64,
            is_featured: row.try_get("is_featured")?,
        });
    }

    let total_pages: i64 = sqlx::query_scalar(
        "SELECT COALESCE(SUM(total_digital_sheets), 0)::bigint FROM corpus_books",
    )
    .fetch_one(pool)
    .await?;

    Ok((fans, authors, books, total_pages.max(0) as usize))
}

fn page_from_row(row: &sqlx::postgres::PgRow) -> Result<BookPage> {
    Ok(BookPage {
        id: row.try_get("id")?,
        book_id: row.try_get("book_id")?,
        volume_number: row.try_get("volume_number")?,
        page_number: row.try_get("page_number")?,
        sheet_number: row.try_get("sheet_number")?,
        chapter_title: row.try_get("chapter_title")?,
        content_arabic_raw: row.try_get("content_arabic_raw")?,
        content_arabic_normalized: row.try_get("content_arabic_normalized")?,
        has_harakat: row.try_get("has_harakat")?,
        content_with_harakat_cached: row.try_get("content_with_harakat_cached")?,
        translation_id_cached: row.try_get("translation_id_cached")?,
    })
}

pub async fn fetch_book_pages_window(
    pool: &PgPool,
    book_id: &str,
    center_sheet: i32,
    window_size: i32,
) -> Result<(Vec<BookPage>, i32)> {
    let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM corpus_pages WHERE book_id = $1")
        .bind(book_id)
        .fetch_one(pool)
        .await?;
    let total_i32 = total.max(0) as i32;
    let half = (window_size / 2).max(1);
    let max_start = (total_i32 - window_size + 1).max(1);
    let start_sheet = (center_sheet - half).clamp(1, max_start);

    let rows = sqlx::query(
        "SELECT id, book_id, volume_number, page_number, sheet_number,
                chapter_title, content_arabic_raw, content_arabic_normalized,
                has_harakat, content_with_harakat_cached, translation_id_cached
         FROM corpus_pages
         WHERE book_id = $1 AND sheet_number >= $2
         ORDER BY sheet_number ASC
         LIMIT $3",
    )
    .bind(book_id)
    .bind(start_sheet)
    .bind(window_size as i64)
    .fetch_all(pool)
    .await?;

    let mut pages = Vec::with_capacity(rows.len());
    for row in &rows {
        pages.push(page_from_row(row)?);
    }
    Ok((pages, total_i32))
}

pub async fn fetch_book_sheet(
    pool: &PgPool,
    book_id: &str,
    sheet: i32,
) -> Result<Option<BookPage>> {
    let row_opt = sqlx::query(
        "SELECT id, book_id, volume_number, page_number, sheet_number,
                chapter_title, content_arabic_raw, content_arabic_normalized,
                has_harakat, content_with_harakat_cached, translation_id_cached
         FROM corpus_pages
         WHERE book_id = $1 AND sheet_number = $2",
    )
    .bind(book_id)
    .bind(sheet)
    .fetch_optional(pool)
    .await?;

    match row_opt {
        Some(row) => Ok(Some(page_from_row(&row)?)),
        None => Ok(None),
    }
}

pub async fn fetch_book_chapters(
    pool: &PgPool,
    book_id: &str,
) -> Result<Vec<(String, i32, i32, i32)>> {
    let rows = sqlx::query(
        "SELECT chapter_title, volume_number, sheet_number, page_number
         FROM corpus_pages
         WHERE book_id = $1
         ORDER BY sheet_number ASC
         LIMIT 5000",
    )
    .bind(book_id)
    .fetch_all(pool)
    .await?;

    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        out.push((
            row.try_get("chapter_title")?,
            row.try_get::<i32, _>("volume_number").unwrap_or(1).max(1),
            row.try_get("sheet_number")?,
            row.try_get("page_number")?,
        ));
    }
    Ok(out)
}

pub async fn search_ibarat_pg(
    pool: &PgPool,
    query_raw: &str,
    fan_slug: Option<&str>,
    book_id: Option<&str>,
    limit: usize,
) -> Result<Vec<SearchHit>> {
    let normalized = normalize_arabic(query_raw);
    if normalized.is_empty() {
        return Ok(Vec::new());
    }

    let fan_filter = fan_slug.map(str::trim).filter(|s| !s.is_empty() && *s != "all");
    let book_filter = book_id.map(str::trim).filter(|s| !s.is_empty());

    let fts_rows = sqlx::query(
        "SELECT p.book_id, b.slug, b.title_latin, b.title_arabic, b.fan_slug, b.access_tier,
                p.volume_number, p.page_number, p.sheet_number, p.content_arabic_raw,
                ts_rank(to_tsvector('simple', p.content_arabic_normalized), plainto_tsquery('simple', $1))::real AS score
         FROM corpus_pages p
         JOIN corpus_books b ON b.id = p.book_id
         WHERE to_tsvector('simple', p.content_arabic_normalized) @@ plainto_tsquery('simple', $1)
           AND ($2::text IS NULL OR b.fan_slug = $2)
           AND ($3::text IS NULL OR p.book_id = $3)
         ORDER BY score DESC, p.sheet_number ASC
         LIMIT $4",
    )
    .bind(&normalized)
    .bind(fan_filter)
    .bind(book_filter)
    .bind(limit as i64)
    .fetch_all(pool)
    .await?;

    let mut hits = Vec::with_capacity(fts_rows.len());
    for row in &fts_rows {
        let raw: String = row.try_get("content_arabic_raw")?;
        hits.push(SearchHit {
            book_id: row.try_get("book_id")?,
            slug: row.try_get("slug")?,
            title_latin: row.try_get("title_latin")?,
            title_arabic: row.try_get("title_arabic")?,
            fan_slug: row.try_get("fan_slug")?,
            access_tier: row.try_get("access_tier")?,
            volume_number: row.try_get("volume_number")?,
            page_number: row.try_get("page_number")?,
            sheet_number: row.try_get("sheet_number")?,
            excerpt: make_pg_excerpt(&raw, &normalized),
            score: row.try_get::<f32, _>("score").unwrap_or(1.0),
        });
    }

    if hits.len() < limit {
        let remaining = (limit - hits.len()) as i64;
        let like_pattern = format!("%{normalized}%");
        let ilike_rows = sqlx::query(
            "SELECT p.book_id, b.slug, b.title_latin, b.title_arabic, b.fan_slug, b.access_tier,
                    p.volume_number, p.page_number, p.sheet_number, p.content_arabic_raw
             FROM corpus_pages p
             JOIN corpus_books b ON b.id = p.book_id
             WHERE p.content_arabic_normalized ILIKE $1
               AND ($2::text IS NULL OR b.fan_slug = $2)
               AND ($3::text IS NULL OR p.book_id = $3)
             ORDER BY p.sheet_number ASC
             LIMIT $4",
        )
        .bind(&like_pattern)
        .bind(fan_filter)
        .bind(book_filter)
        .bind(remaining)
        .fetch_all(pool)
        .await?;

        for row in &ilike_rows {
            let b_id: String = row.try_get("book_id")?;
            let sh: i32 = row.try_get("sheet_number")?;
            if hits.iter().any(|h| h.book_id == b_id && h.sheet_number == sh) {
                continue;
            }
            let raw: String = row.try_get("content_arabic_raw")?;
            hits.push(SearchHit {
                book_id: b_id,
                slug: row.try_get("slug")?,
                title_latin: row.try_get("title_latin")?,
                title_arabic: row.try_get("title_arabic")?,
                fan_slug: row.try_get("fan_slug")?,
                access_tier: row.try_get("access_tier")?,
                volume_number: row.try_get("volume_number")?,
                page_number: row.try_get("page_number")?,
                sheet_number: sh,
                excerpt: make_pg_excerpt(&raw, &normalized),
                score: 0.5,
            });
        }
    }

    Ok(hits)
}

fn make_pg_excerpt(raw: &str, normalized_query: &str) -> String {
    let words: Vec<&str> = normalized_query
        .split_whitespace()
        .filter(|w| !w.is_empty())
        .collect();
    if let Some(first) = words.first() {
        let mut cursor = 0usize;
        for (idx, _) in raw.char_indices() {
            let slice_norm = normalize_arabic(&raw[idx..]);
            if slice_norm.starts_with(first) {
                cursor = idx;
                break;
            }
        }
        let start = raw
            .char_indices()
            .take_while(|(i, _)| *i < cursor.saturating_sub(60))
            .last()
            .map(|(i, _)| i)
            .unwrap_or(0);
        let snippet: String = raw[start..].chars().take(280).collect();
        if start > 0 {
            return format!("...{snippet}...");
        }
        if raw.chars().count() > 280 {
            return format!("{snippet}...");
        }
        return snippet;
    }
    raw.chars().take(280).collect()
}

pub async fn fetch_sheet_enrichments_pg(
    pool: &PgPool,
    book_id: &str,
    sheet_numbers: &[i32],
) -> Result<std::collections::HashMap<i32, (String, String)>> {
    let mut map = std::collections::HashMap::new();
    if sheet_numbers.is_empty() {
        return Ok(map);
    }
    let rows = sqlx::query(
        "SELECT sheet_number, content_with_harakat, translation_id
         FROM corpus_sheet_enrichments
         WHERE book_id = $1 AND sheet_number = ANY($2)",
    )
    .bind(book_id)
    .bind(sheet_numbers)
    .fetch_all(pool)
    .await?;

    for row in rows {
        let sn: i32 = row.try_get("sheet_number")?;
        let harakat: String = row.try_get("content_with_harakat")?;
        let trans: String = row.try_get("translation_id")?;
        map.insert(sn, (harakat, trans));
    }
    Ok(map)
}

pub async fn fetch_single_enrichment_pg(
    pool: &PgPool,
    book_id: &str,
    sheet_number: i32,
) -> Result<Option<(String, String)>> {
    let row_opt = sqlx::query(
        "SELECT content_with_harakat, translation_id
         FROM corpus_sheet_enrichments
         WHERE book_id = $1 AND sheet_number = $2",
    )
    .bind(book_id)
    .bind(sheet_number)
    .fetch_optional(pool)
    .await?;

    if let Some(row) = row_opt {
        let harakat: String = row.try_get("content_with_harakat")?;
        let trans: String = row.try_get("translation_id")?;
        return Ok(Some((harakat, trans)));
    }
    Ok(None)
}

pub async fn upsert_sheet_enrichment_pg(
    pool: &PgPool,
    book_id: &str,
    sheet_number: i32,
    harakat: Option<&str>,
    translation: Option<&str>,
    source: &str,
) -> Result<()> {
    let h = harakat.unwrap_or("");
    let t = translation.unwrap_or("");
    sqlx::query(
        "INSERT INTO corpus_sheet_enrichments (book_id, sheet_number, content_with_harakat, translation_id, source, updated_at)
         VALUES ($1, $2, $3, $4, $5, now())
         ON CONFLICT (book_id, sheet_number) DO UPDATE SET
           content_with_harakat = CASE WHEN EXCLUDED.content_with_harakat <> '' THEN EXCLUDED.content_with_harakat ELSE corpus_sheet_enrichments.content_with_harakat END,
           translation_id = CASE WHEN EXCLUDED.translation_id <> '' THEN EXCLUDED.translation_id ELSE corpus_sheet_enrichments.translation_id END,
           source = EXCLUDED.source,
           updated_at = now()",
    )
    .bind(book_id)
    .bind(sheet_number)
    .bind(h)
    .bind(t)
    .bind(source)
    .execute(pool)
    .await?;
    Ok(())
}
