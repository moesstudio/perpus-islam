use std::sync::Arc;

use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::Json;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use turats_core::arabic::normalize_arabic;
use turats_core::models::{Author, Book, BookPage, Fan, PublicUser, User};
use uuid::Uuid;

use crate::handlers::{bad_req, forbidden, not_found, require_user, ApiErr};
use crate::state::AppState;

/// Memastikan pemanggil memiliki sesi valid dengan peran `super_admin`.
pub(crate) async fn require_super_admin(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<User, ApiErr> {
    let user = require_user(state, headers).await?;
    if user.role != "super_admin" {
        return Err(forbidden("Akses khusus Super Admin."));
    }
    Ok(user)
}

fn mask_secret(secret: Option<&str>) -> Option<String> {
    let raw = secret.map(str::trim).filter(|s| !s.is_empty())?;
    let chars: Vec<char> = raw.chars().collect();
    if chars.len() <= 8 {
        return Some("********".to_string());
    }
    let head: String = chars[..4].iter().collect();
    let tail: String = chars[chars.len() - 4..].iter().collect();
    Some(format!("{head}...{tail}"))
}

fn slugify(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut last_dash = true;
    for ch in input.trim().to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            last_dash = false;
        } else if !last_dash {
            out.push('-');
            last_dash = true;
        }
    }
    while out.ends_with('-') {
        out.pop();
    }
    if out.is_empty() {
        format!("item-{}", &Uuid::new_v4().to_string()[..8])
    } else {
        out
    }
}

pub async fn admin_overview(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let cfg = state.effective_config().await;
    let db_status = match &state.db_pool {
        Some(pool) => {
            if crate::db::health_check(pool).await {
                "postgres"
            } else {
                "postgres_degraded"
            }
        }
        None => "local_snapshot",
    };

    let (books_total, authors_total, fans_total, pages_total) = {
        let cat = state.catalog.read().await;
        (
            cat.books.len(),
            cat.authors.len(),
            cat.fans.len(),
            cat.total_pages_count,
        )
    };

    let store = state.store.read().await;
    let users_total = store.users.len();
    let users_pro = store
        .users
        .iter()
        .filter(|u| u.tier == "pro" || u.role == "super_admin")
        .count();
    let users_super_admin = store.users.iter().filter(|u| u.role == "super_admin").count();
    let orders_paid = store.orders.iter().filter(|o| o.status == "paid").count();
    let mut recent_requests = store.book_requests.clone();
    recent_requests.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    recent_requests.truncate(5);

    let mut recent_orders = store.orders.clone();
    recent_orders.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    recent_orders.truncate(5);

    Ok(Json(serde_json::json!({
        "totals": {
            "users_total": users_total,
            "users_pro": users_pro,
            "users_super_admin": users_super_admin,
            "books_total": books_total,
            "authors_total": authors_total,
            "fans_total": fans_total,
            "pages_total": pages_total,
            "ai_conversations_total": store.ai_conversations.len(),
            "ai_messages_total": store.ai_messages.len(),
            "highlights_total": store.highlights.len(),
            "orders_total": store.orders.len(),
            "orders_paid": orders_paid,
            "book_requests_total": store.book_requests.len(),
        },
        "system": {
            "database": db_status,
            "llm_configured": cfg.llm_configured(),
            "llm_provider": cfg.llm_provider,
            "google_oauth_configured": cfg.google_oauth_configured(),
            "payment_provider": cfg.payment_provider,
            "resend_configured": cfg.resend_api_key.is_some(),
            "r2_configured": cfg.r2_public_base_url.is_some(),
        },
        "recent_orders": recent_orders,
        "recent_book_requests": recent_requests,
        "dead_letters": store.dead_letters,
    })))
}

#[derive(Debug, Deserialize)]
pub struct AdminUsersQuery {
    pub q: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct AdminUserRow {
    #[serde(flatten)]
    pub public: PublicUser,
    pub pro_activated_at: Option<chrono::DateTime<Utc>>,
    pub created_at: chrono::DateTime<Utc>,
    pub active_sessions: usize,
    pub google_connected: bool,
}

pub async fn admin_list_users(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Query(query): Query<AdminUsersQuery>,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let q_lower = query.q.as_deref().unwrap_or("").trim().to_lowercase();
    let now = Utc::now();

    let store = state.store.read().await;
    let mut items: Vec<AdminUserRow> = store
        .users
        .iter()
        .filter(|u| {
            q_lower.is_empty()
                || u.name.to_lowercase().contains(&q_lower)
                || u.email.to_lowercase().contains(&q_lower)
                || u.role.to_lowercase().contains(&q_lower)
        })
        .map(|u| AdminUserRow {
            public: PublicUser::from(u),
            pro_activated_at: u.pro_activated_at,
            created_at: u.created_at,
            active_sessions: store
                .sessions
                .iter()
                .filter(|s| s.user_id == u.id && s.expires_at > now)
                .count(),
            google_connected: u.google_id.is_some(),
        })
        .collect();
    items.sort_by(|a, b| b.created_at.cmp(&a.created_at));

    Ok(Json(serde_json::json!({
        "total": items.len(),
        "items": items,
    })))
}

#[derive(Debug, Deserialize)]
pub struct AdminUpdateUserInput {
    pub tier: Option<String>,
    pub role: Option<String>,
    pub name: Option<String>,
    pub reset_quotas: Option<bool>,
}

pub async fn admin_update_user(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(target_id): Path<Uuid>,
    Json(input): Json<AdminUpdateUserInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let admin = require_super_admin(&state, &headers).await?;
    let mut store = state.store.write().await;

    let user = store
        .users
        .iter_mut()
        .find(|u| u.id == target_id)
        .ok_or_else(|| not_found("Pengguna tidak ditemukan."))?;

    if let Some(role) = input.role.as_deref().map(str::trim) {
        if !matches!(role, "user" | "super_admin") {
            return Err(bad_req("Peran harus berupa 'user' atau 'super_admin'."));
        }
        if target_id == admin.id && role != "super_admin" {
            return Err(bad_req("Super Admin tidak dapat menurunkan perannya sendiri."));
        }
        user.role = role.to_string();
        if role == "super_admin" {
            user.tier = "pro".to_string();
            if user.pro_activated_at.is_none() {
                user.pro_activated_at = Some(Utc::now());
            }
        }
    }

    if let Some(tier) = input.tier.as_deref().map(str::trim) {
        if !matches!(tier, "free" | "pro") {
            return Err(bad_req("Tier harus berupa 'free' atau 'pro'."));
        }
        if user.role == "super_admin" && tier != "pro" {
            return Err(bad_req("Akun Super Admin selalu memiliki akses Pro AI."));
        }
        user.tier = tier.to_string();
        if tier == "pro" {
            user.pro_activated_at = Some(Utc::now());
        } else {
            user.pro_activated_at = None;
        }
    }

    if let Some(name) = input.name.as_deref().map(str::trim) {
        if name.chars().count() < 2 {
            return Err(bad_req("Nama minimal 2 karakter."));
        }
        user.name = name.to_string();
    }

    if input.reset_quotas.unwrap_or(false) {
        user.ai_daily_used = 0;
        user.translate_quota_used = 0;
    }

    let public = PublicUser::from(&*user);
    state.persist_snapshot(&store);

    Ok(Json(serde_json::json!({ "user": public })))
}

pub async fn admin_revoke_user_sessions(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(target_id): Path<Uuid>,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let mut store = state.store.write().await;
    if !store.users.iter().any(|u| u.id == target_id) {
        return Err(not_found("Pengguna tidak ditemukan."));
    }
    let before = store.sessions.len();
    store.sessions.retain(|s| s.user_id != target_id);
    let revoked = before.saturating_sub(store.sessions.len());
    state.persist_snapshot(&store);

    Ok(Json(serde_json::json!({ "revoked_sessions": revoked })))
}

pub async fn admin_delete_user(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(target_id): Path<Uuid>,
) -> Result<impl IntoResponse, ApiErr> {
    let admin = require_super_admin(&state, &headers).await?;
    if target_id == admin.id {
        return Err(bad_req("Super Admin tidak dapat menghapus akunnya sendiri."));
    }

    let mut store = state.store.write().await;
    let before = store.users.len();
    store.users.retain(|u| u.id != target_id);
    if store.users.len() == before {
        return Err(not_found("Pengguna tidak ditemukan."));
    }
    store.sessions.retain(|s| s.user_id != target_id);
    store.password_reset_tokens.retain(|t| t.user_id != target_id);
    store.preferences.remove(&target_id);
    store.highlights.retain(|h| h.user_id != target_id);
    store.collections.retain(|c| c.user_id != target_id);
    store.reading_activities.retain(|a| a.user_id != target_id);
    store.ai_conversations.retain(|c| c.user_id != target_id);
    store.ai_messages.retain(|m| m.user_id != target_id);
    store.orders.retain(|o| o.user_id != target_id);
    state.persist_snapshot(&store);

    Ok(Json(serde_json::json!({ "deleted": true })))
}

pub async fn admin_list_books(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let cat = state.catalog.read().await;
    Ok(Json(serde_json::json!({
        "books": cat.books,
        "authors": cat.authors,
        "fans": cat.fans,
    })))
}

#[derive(Debug, Deserialize)]
pub struct AdminCreatePageInput {
    pub sheet_number: Option<i32>,
    pub volume_number: Option<i32>,
    pub page_number: Option<i32>,
    pub chapter_title: String,
    pub content_arabic_raw: String,
    pub content_with_harakat_cached: Option<String>,
    pub translation_id_cached: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct AdminCreateBookInput {
    pub slug: Option<String>,
    pub title_latin: String,
    pub title_arabic: String,
    pub author_name: String,
    pub author_name_arabic: Option<String>,
    pub fan_name: String,
    pub mazhab: Option<String>,
    pub format_type: Option<String>,
    pub edition_info: Option<String>,
    pub relation_note: Option<String>,
    pub source_info: Option<String>,
    pub license_note: Option<String>,
    pub cover_palette: Option<String>,
    pub total_volumes: Option<i32>,
    pub total_pages: Option<i32>,
    pub is_featured: Option<bool>,
    pub read_count: Option<u64>,
    #[serde(default)]
    pub initial_pages: Vec<AdminCreatePageInput>,
}

fn upsert_book_into_catalog(
    cat: &mut crate::state::CatalogStore,
    input: AdminCreateBookInput,
    store_pages_in_ram: bool,
) -> Result<(Book, Vec<BookPage>, Author, Fan), ApiErr> {
    let title_latin = input.title_latin.trim();
    let title_arabic = input.title_arabic.trim();
    let author_name = input.author_name.trim();
    let fan_name = input.fan_name.trim();
    if title_latin.len() < 2 || title_arabic.is_empty() {
        return Err(bad_req("Judul Latin dan judul Arab kitab wajib diisi."));
    }
    if author_name.is_empty() || fan_name.is_empty() {
        return Err(bad_req("Nama pengarang dan fan ilmu wajib diisi."));
    }

    let base_slug = input
        .slug
        .as_deref()
        .map(slugify)
        .unwrap_or_else(|| slugify(title_latin));
    let mut slug = base_slug.clone();
    let mut suffix = 2usize;
    while cat.books.iter().any(|b| b.slug == slug) {
        slug = format!("{base_slug}-{suffix}");
        suffix += 1;
    }

    let author = resolve_or_create_author(
        &mut cat.authors,
        author_name,
        input.author_name_arabic.as_deref(),
    );
    let fan = resolve_or_create_fan(&mut cat.fans, fan_name);

    let mazhab = input
        .mazhab
        .as_deref()
        .map(str::trim)
        .filter(|s| matches!(*s, "syafii" | "maliki" | "hanafi" | "hanbali" | "general"))
        .unwrap_or("general")
        .to_string();
    let format_type = input
        .format_type
        .as_deref()
        .map(str::trim)
        .filter(|s| matches!(*s, "teks" | "makna" | "terjemah"))
        .unwrap_or("teks")
        .to_string();

    let book_id = format!("book-{}", &Uuid::new_v4().to_string()[..8]);
    let initial_count = input.initial_pages.len() as i32;
    let source_info = input
        .source_info
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Korpus Internal / Open Domain".to_string());
    let is_r2 = source_info.starts_with("r2:");
    let digital_sheets = if is_r2 {
        input.total_pages.unwrap_or(initial_count).max(0)
    } else {
        initial_count
    };
    let book = Book {
        id: book_id.clone(),
        slug,
        title_latin: title_latin.to_string(),
        title_arabic: title_arabic.to_string(),
        author_id: author.id.clone(),
        author_slug: author.slug.clone(),
        author_name: author.name_latin.clone(),
        fan_id: fan.id.clone(),
        fan_slug: fan.slug.clone(),
        fan_name: fan.name.clone(),
        mazhab,
        format_type: format_type.clone(),
        has_digital_text: digital_sheets > 0 || format_type == "teks",
        has_makna: format_type == "makna",
        access_tier: "free".to_string(),
        total_volumes: input.total_volumes.unwrap_or(1).max(1),
        total_pages: input.total_pages.unwrap_or(digital_sheets.max(1)).max(1),
        total_digital_sheets: digital_sheets,
        edition_info: input
            .edition_info
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Edisi Kurasi Pengelola Perpus Islam".to_string()),
        relation_note: input
            .relation_note
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Ditambahkan melalui Dashboard Super Admin".to_string()),
        source_info,
        license_note: input
            .license_note
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Teks turats klasik domain publik — Gratis dibaca dan diunduh.".to_string()),
        file_size_bytes: (digital_sheets.max(1) as u64) * 32_768,
        cover_palette: input
            .cover_palette
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "emerald".to_string()),
        read_count: input.read_count.unwrap_or(1),
        is_featured: input.is_featured.unwrap_or(false),
    };
    cat.books.push(book.clone());

    let mut created_pages = Vec::new();
    for (idx, p) in input.initial_pages.into_iter().enumerate() {
        let raw = p.content_arabic_raw.trim().to_string();
        if raw.is_empty() {
            continue;
        }
        let sheet = p.sheet_number.unwrap_or((idx + 1) as i32).max(1);
        let harakat = p
            .content_with_harakat_cached
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_default();
        let tr = p
            .translation_id_cached
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Terjemahan ringkas belum ditambahkan pengelola.".to_string());
        let page = BookPage {
            id: format!("{book_id}-s{sheet}-{}", &Uuid::new_v4().to_string()[..4]),
            book_id: book_id.clone(),
            volume_number: p.volume_number.unwrap_or(1).max(1),
            page_number: p.page_number.unwrap_or(sheet).max(1),
            sheet_number: sheet,
            chapter_title: if p.chapter_title.trim().is_empty() {
                format!("Pasal {sheet}")
            } else {
                p.chapter_title.trim().to_string()
            },
            content_arabic_normalized: normalize_arabic(&raw),
            content_arabic_raw: raw,
            has_harakat: true,
            content_with_harakat_cached: harakat,
            translation_id_cached: tr,
        };
        if store_pages_in_ram {
            cat.pages.push(page.clone());
        }
        created_pages.push(page);
    }

    Ok((book, created_pages, author, fan))
}

fn resolve_or_create_author(
    authors: &mut Vec<Author>,
    name_latin: &str,
    name_arabic_opt: Option<&str>,
) -> Author {
    let lower = name_latin.to_lowercase();
    let candidate_slug = slugify(name_latin);
    if let Some(existing) = authors
        .iter()
        .find(|a| a.name_latin.to_lowercase() == lower || a.slug == candidate_slug)
        .cloned()
    {
        return existing;
    }
    let author = Author {
        id: format!("auth-{}", &Uuid::new_v4().to_string()[..8]),
        slug: candidate_slug,
        name_latin: name_latin.to_string(),
        name_arabic: name_arabic_opt
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(name_latin)
            .to_string(),
        bio: format!("Pengarang kitab {}", name_latin),
        book_count: 1,
        fan_count: 1,
    };
    authors.push(author.clone());
    author
}

fn resolve_or_create_fan(fans: &mut Vec<Fan>, fan_name: &str) -> Fan {
    let lower = fan_name.to_lowercase();
    let candidate_slug = slugify(fan_name);
    if let Some(existing) = fans
        .iter()
        .find(|f| f.name.to_lowercase() == lower || f.slug == lower || f.slug == candidate_slug)
        .cloned()
    {
        return existing;
    }
    let fan = Fan {
        id: format!("fan-{}", &Uuid::new_v4().to_string()[..8]),
        slug: candidate_slug,
        name: fan_name.to_string(),
        sort_order: (fans.len() + 1) as i32,
        color_token: "emerald".to_string(),
        book_count: 1,
    };
    fans.push(fan.clone());
    fan
}

pub async fn admin_create_book(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(input): Json<AdminCreateBookInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let is_pg = state.db_pool.is_some();
    let (book, pages, author, fan) = {
        let mut cat = state.catalog.write().await;
        upsert_book_into_catalog(&mut cat, input, !is_pg)?
    };
    if let Some(pool) = &state.db_pool {
        crate::db::upsert_fan_pg(pool, &fan)
            .await
            .map_err(|e| bad_req(format!("Gagal menyimpan fan: {e}")))?;
        crate::db::upsert_author_pg(pool, &author)
            .await
            .map_err(|e| bad_req(format!("Gagal menyimpan pengarang: {e}")))?;
        crate::db::upsert_book_pg(pool, &book)
            .await
            .map_err(|e| bad_req(format!("Gagal menyimpan kitab: {e}")))?;
        for pg in &pages {
            crate::db::insert_page_pg(pool, pg)
                .await
                .map_err(|e| bad_req(format!("Gagal menyimpan lembar: {e}")))?;
        }
    }
    state
        .rebuild_catalog_index_and_persist()
        .await
        .map_err(|e| bad_req(format!("Gagal memperbarui indeks kitab: {e}")))?;

    let book_id = book.id;
    let saved = {
        let cat = state.catalog.read().await;
        cat.books.iter().find(|b| b.id == book_id).cloned()
    };

    Ok((StatusCode::CREATED, Json(serde_json::json!({ "book": saved }))))
}

#[derive(Debug, Deserialize)]
pub struct AdminUpdateBookInput {
    pub title_latin: Option<String>,
    pub title_arabic: Option<String>,
    pub mazhab: Option<String>,
    pub edition_info: Option<String>,
    pub relation_note: Option<String>,
    pub source_info: Option<String>,
    pub is_featured: Option<bool>,
}

pub async fn admin_update_book(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(book_id): Path<String>,
    Json(input): Json<AdminUpdateBookInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let updated_book = {
        let mut cat = state.catalog.write().await;
        let book = cat
            .books
            .iter_mut()
            .find(|b| b.id == book_id || b.slug == book_id)
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?;

        if let Some(t) = input.title_latin.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            book.title_latin = t.to_string();
        }
        if let Some(t) = input.title_arabic.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            book.title_arabic = t.to_string();
        }
        if let Some(m) = input
            .mazhab
            .as_deref()
            .map(str::trim)
            .filter(|s| matches!(*s, "syafii" | "maliki" | "hanafi" | "hanbali" | "general"))
        {
            book.mazhab = m.to_string();
        }
        if let Some(e) = input.edition_info {
            book.edition_info = e;
        }
        if let Some(r) = input.relation_note {
            book.relation_note = r;
        }
        if let Some(s) = input.source_info {
            book.source_info = s;
        }
        if let Some(f) = input.is_featured {
            book.is_featured = f;
        }
        book.clone()
    };

    if let Some(pool) = &state.db_pool {
        crate::db::upsert_book_pg(pool, &updated_book)
            .await
            .map_err(|e| bad_req(format!("Gagal menyimpan perubahan kitab: {e}")))?;
    }

    state
        .rebuild_catalog_index_and_persist()
        .await
        .map_err(|e| bad_req(format!("Gagal menyimpan perubahan kitab: {e}")))?;

    let book = {
        let cat = state.catalog.read().await;
        cat.books
            .iter()
            .find(|b| b.id == updated_book.id)
            .cloned()
    };

    Ok(Json(serde_json::json!({ "book": book })))
}

pub async fn admin_delete_book(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(book_id): Path<String>,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let resolved_id = {
        let mut cat = state.catalog.write().await;
        let resolved_id = cat
            .books
            .iter()
            .find(|b| b.id == book_id || b.slug == book_id)
            .map(|b| b.id.clone())
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?;
        cat.books.retain(|b| b.id != resolved_id);
        cat.pages.retain(|p| p.book_id != resolved_id);
        resolved_id
    };

    if let Some(pool) = &state.db_pool {
        crate::db::delete_book_pg(pool, &resolved_id)
            .await
            .map_err(|e| bad_req(format!("Gagal menghapus kitab di PostgreSQL: {e}")))?;
    }

    state
        .rebuild_catalog_index_and_persist()
        .await
        .map_err(|e| bad_req(format!("Gagal menghapus kitab dari indeks: {e}")))?;

    Ok(Json(serde_json::json!({ "deleted": true })))
}

pub async fn admin_list_book_pages(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(book_id): Path<String>,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let book = {
        let cat = state.catalog.read().await;
        cat.books
            .iter()
            .find(|b| b.id == book_id || b.slug == book_id)
            .cloned()
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?
    };

    let pages = if let Some(pool) = &state.db_pool {
        let (pages, _) = crate::db::fetch_book_pages_window(pool, &book.id, 1, 100)
            .await
            .map_err(|e| bad_req(format!("Gagal membaca lembaran: {e}")))?;
        pages
    } else {
        let cat = state.catalog.read().await;
        let mut pages: Vec<BookPage> = cat
            .pages
            .iter()
            .filter(|p| p.book_id == book.id)
            .cloned()
            .collect();
        pages.sort_by_key(|p| p.sheet_number);
        pages
    };

    Ok(Json(serde_json::json!({
        "book": book,
        "pages": pages,
    })))
}

pub async fn admin_create_book_page(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(book_id): Path<String>,
    Json(input): Json<AdminCreatePageInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let raw = input.content_arabic_raw.trim().to_string();
    if raw.is_empty() {
        return Err(bad_req("Teks Arab lembar kitab tidak boleh kosong."));
    }

    let (resolved_id, current_sheets) = {
        let cat = state.catalog.read().await;
        let book = cat
            .books
            .iter()
            .find(|b| b.id == book_id || b.slug == book_id)
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?;
        let ram_max = cat
            .pages
            .iter()
            .filter(|p| p.book_id == book.id)
            .map(|p| p.sheet_number)
            .max()
            .unwrap_or(0);
        (book.id.clone(), book.total_digital_sheets.max(ram_max))
    };

    let sheet = input.sheet_number.unwrap_or(current_sheets + 1).max(1);
    let harakat = input
        .content_with_harakat_cached
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_default();
    let tr = input
        .translation_id_cached
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Terjemahan ringkas belum ditambahkan pengelola.".to_string());
    let page = BookPage {
        id: format!("{resolved_id}-s{sheet}-{}", &Uuid::new_v4().to_string()[..4]),
        book_id: resolved_id.clone(),
        volume_number: input.volume_number.unwrap_or(1).max(1),
        page_number: input.page_number.unwrap_or(sheet).max(1),
        sheet_number: sheet,
        chapter_title: if input.chapter_title.trim().is_empty() {
            format!("Pasal {sheet}")
        } else {
            input.chapter_title.trim().to_string()
        },
        content_arabic_normalized: normalize_arabic(&raw),
        content_arabic_raw: raw,
        has_harakat: true,
        content_with_harakat_cached: harakat,
        translation_id_cached: tr,
    };

    if let Some(pool) = &state.db_pool {
        crate::db::insert_page_pg(pool, &page)
            .await
            .map_err(|e| bad_req(format!("Gagal menyimpan lembar di PostgreSQL: {e}")))?;
    } else {
        let mut cat = state.catalog.write().await;
        cat.pages.push(page.clone());
    }

    state
        .rebuild_catalog_index_and_persist()
        .await
        .map_err(|e| bad_req(format!("Gagal mengindeks lembar kitab: {e}")))?;

    Ok((StatusCode::CREATED, Json(serde_json::json!({ "page": page }))))
}

#[derive(Debug, Deserialize)]
pub struct AdminBulkPagesInput {
    pub pages: Vec<AdminCreatePageInput>,
    #[serde(default = "default_true")]
    pub recompute: bool,
}

fn default_true() -> bool {
    true
}

pub async fn admin_create_book_pages_bulk(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(book_id): Path<String>,
    Json(input): Json<AdminBulkPagesInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    if input.pages.is_empty() {
        return Err(bad_req("Daftar lembar pada payload bulk tidak boleh kosong."));
    }

    let (resolved_id, base_sheet) = {
        let cat = state.catalog.read().await;
        let book = cat
            .books
            .iter()
            .find(|b| b.id == book_id || b.slug == book_id)
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?;
        let ram_max = cat
            .pages
            .iter()
            .filter(|p| p.book_id == book.id)
            .map(|p| p.sheet_number)
            .max()
            .unwrap_or(0);
        (book.id.clone(), book.total_digital_sheets.max(ram_max))
    };

    let mut pages_to_save = Vec::with_capacity(input.pages.len());
    for (idx, item) in input.pages.into_iter().enumerate() {
        let raw = item.content_arabic_raw.trim().to_string();
        if raw.is_empty() {
            continue;
        }
        let sheet = item
            .sheet_number
            .unwrap_or(base_sheet + (idx as i32) + 1)
            .max(1);
        let harakat = item
            .content_with_harakat_cached
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_default();
        let tr = item
            .translation_id_cached
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Terjemahan ringkas belum ditambahkan pengelola.".to_string());
        pages_to_save.push(BookPage {
            id: format!("{resolved_id}-s{sheet}"),
            book_id: resolved_id.clone(),
            volume_number: item.volume_number.unwrap_or(1).max(1),
            page_number: item.page_number.unwrap_or(sheet).max(1),
            sheet_number: sheet,
            chapter_title: if item.chapter_title.trim().is_empty() {
                format!("Pasal {sheet}")
            } else {
                item.chapter_title.trim().to_string()
            },
            content_arabic_normalized: normalize_arabic(&raw),
            content_arabic_raw: raw,
            has_harakat: true,
            content_with_harakat_cached: harakat,
            translation_id_cached: tr,
        });
    }

    if pages_to_save.is_empty() {
        return Err(bad_req("Tidak ada lembar valid dengan teks Arab."));
    }

    let inserted = if let Some(pool) = &state.db_pool {
        crate::db::insert_pages_batch_pg(pool, &pages_to_save)
            .await
            .map_err(|e| bad_req(format!("Gagal menyimpan batch lembar di PostgreSQL: {e}")))?
    } else {
        let mut cat = state.catalog.write().await;
        for pg in &pages_to_save {
            cat.pages
                .retain(|existing| !(existing.book_id == pg.book_id && existing.sheet_number == pg.sheet_number));
            cat.pages.push(pg.clone());
        }
        pages_to_save.len()
    };

    if input.recompute {
        state
            .rebuild_catalog_index_and_persist()
            .await
            .map_err(|e| bad_req(format!("Gagal memperbarui indeks katalog: {e}")))?;
    }

    Ok((
        StatusCode::CREATED,
        Json(serde_json::json!({
            "inserted": inserted,
            "book_id": resolved_id,
        })),
    ))
}

pub async fn admin_delete_book_page(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path((book_id, page_id)): Path<(String, String)>,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let resolved_id = {
        let cat = state.catalog.read().await;
        cat.books
            .iter()
            .find(|b| b.id == book_id || b.slug == book_id)
            .map(|b| b.id.clone())
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?
    };

    if let Some(pool) = &state.db_pool {
        let deleted = crate::db::delete_page_pg(pool, &resolved_id, &page_id)
            .await
            .map_err(|e| bad_req(format!("Gagal menghapus lembar: {e}")))?;
        if !deleted {
            return Err(not_found("Lembar kitab tidak ditemukan."));
        }
    } else {
        let mut cat = state.catalog.write().await;
        let before = cat.pages.len();
        cat.pages
            .retain(|p| !(p.book_id == resolved_id && p.id == page_id));
        if cat.pages.len() == before {
            return Err(not_found("Lembar kitab tidak ditemukan."));
        }
    }

    state
        .rebuild_catalog_index_and_persist()
        .await
        .map_err(|e| bad_req(format!("Gagal memperbarui indeks: {e}")))?;

    Ok(Json(serde_json::json!({ "deleted": true })))
}

#[derive(Debug, Deserialize)]
pub struct AdminImportJsonInput {
    pub books: Vec<AdminCreateBookInput>,
}

pub async fn admin_import_books_json(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(input): Json<AdminImportJsonInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    if input.books.is_empty() {
        return Err(bad_req("Daftar kitab pada JSON tidak boleh kosong."));
    }
    let is_pg = state.db_pool.is_some();
    let mut imported_ids = Vec::with_capacity(input.books.len());
    let mut pg_batches = Vec::with_capacity(input.books.len());
    {
        let mut cat = state.catalog.write().await;
        for item in input.books {
            let (book, pages, author, fan) = upsert_book_into_catalog(&mut cat, item, !is_pg)?;
            imported_ids.push(book.slug.clone());
            if is_pg {
                pg_batches.push((book, pages, author, fan));
            }
        }
    }

    if let Some(pool) = &state.db_pool {
        for (book, pages, author, fan) in pg_batches {
            crate::db::upsert_fan_pg(pool, &fan)
                .await
                .map_err(|e| bad_req(format!("Gagal impor fan: {e}")))?;
            crate::db::upsert_author_pg(pool, &author)
                .await
                .map_err(|e| bad_req(format!("Gagal impor pengarang: {e}")))?;
            crate::db::upsert_book_pg(pool, &book)
                .await
                .map_err(|e| bad_req(format!("Gagal impor kitab: {e}")))?;
            for pg in &pages {
                crate::db::insert_page_pg(pool, pg)
                    .await
                    .map_err(|e| bad_req(format!("Gagal impor lembar: {e}")))?;
            }
        }
    }

    state
        .rebuild_catalog_index_and_persist()
        .await
        .map_err(|e| bad_req(format!("Gagal mengindeks kitab impor: {e}")))?;

    Ok((
        StatusCode::CREATED,
        Json(serde_json::json!({
            "imported_count": imported_ids.len(),
            "slugs": imported_ids,
        })),
    ))
}

pub async fn admin_list_orders(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let store = state.store.read().await;
    let mut orders = store.orders.clone();
    orders.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(Json(serde_json::json!({ "orders": orders })))
}

pub async fn admin_mark_order_paid(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(order_id): Path<Uuid>,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let mut store = state.store.write().await;
    let now = Utc::now();

    let (updated_order, user_id) = {
        let order = store
            .orders
            .iter_mut()
            .find(|o| o.id == order_id)
            .ok_or_else(|| not_found("Transaksi tidak ditemukan."))?;
        order.status = "paid".to_string();
        if order.paid_at.is_none() {
            order.paid_at = Some(now);
        }
        (order.clone(), order.user_id)
    };

    if let Some(u) = store.users.iter_mut().find(|u| u.id == user_id) {
        u.tier = "pro".to_string();
        u.pro_activated_at = Some(now);
    }
    state.persist_snapshot(&store);

    Ok(Json(serde_json::json!({ "order": updated_order })))
}

pub async fn admin_list_book_requests(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let store = state.store.read().await;
    let mut items = store.book_requests.clone();
    items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(Json(serde_json::json!({ "items": items })))
}

#[derive(Debug, Deserialize)]
pub struct AdminUpdateBookRequestInput {
    pub status: String,
}

pub async fn admin_update_book_request(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(req_id): Path<Uuid>,
    Json(input): Json<AdminUpdateBookRequestInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let status = input.status.trim().to_lowercase();
    if !matches!(status.as_str(), "pending" | "approved" | "completed" | "rejected") {
        return Err(bad_req("Status usulan harus pending, approved, completed, atau rejected."));
    }
    let mut store = state.store.write().await;
    let updated = {
        let item = store
            .book_requests
            .iter_mut()
            .find(|r| r.id == req_id)
            .ok_or_else(|| not_found("Usulan kitab tidak ditemukan."))?;
        item.status = status;
        item.clone()
    };
    state.persist_snapshot(&store);

    Ok(Json(serde_json::json!({ "item": updated })))
}

pub async fn admin_get_settings(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    let cfg = state.effective_config().await;
    let store = state.store.read().await;
    let rt = &store.runtime_settings;

    Ok(Json(serde_json::json!({
        "llm_provider": cfg.llm_provider,
        "gemini_model": cfg.gemini_model,
        "openai_model": cfg.openai_model,
        "openai_base_url": cfg.openai_base_url,
        "gemini_api_key_configured": cfg.gemini_api_key.is_some(),
        "gemini_api_key_masked": mask_secret(cfg.gemini_api_key.as_deref()),
        "openai_api_key_configured": cfg.openai_api_key.is_some(),
        "openai_api_key_masked": mask_secret(cfg.openai_api_key.as_deref()),
        "payment_provider": cfg.payment_provider,
        "google_oauth_configured": cfg.google_oauth_configured(),
        "resend_configured": cfg.resend_api_key.is_some(),
        "announcement_banner": rt.announcement_banner.clone().unwrap_or_default(),
    })))
}

#[derive(Debug, Deserialize)]
pub struct AdminUpdateSettingsInput {
    pub llm_provider: Option<String>,
    pub gemini_model: Option<String>,
    pub openai_model: Option<String>,
    pub openai_base_url: Option<String>,
    pub gemini_api_key: Option<String>,
    pub openai_api_key: Option<String>,
    pub payment_provider: Option<String>,
    pub announcement_banner: Option<String>,
}

pub async fn admin_update_settings(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(input): Json<AdminUpdateSettingsInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let _admin = require_super_admin(&state, &headers).await?;
    {
        let mut store = state.store.write().await;
        let rt = &mut store.runtime_settings;
        if let Some(p) = input.llm_provider.as_deref().map(str::trim) {
            if matches!(p, "gemini" | "openai") {
                rt.llm_provider = Some(p.to_string());
            }
        }
        if let Some(m) = input.gemini_model.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            rt.gemini_model = Some(m.to_string());
        }
        if let Some(m) = input.openai_model.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            rt.openai_model = Some(m.to_string());
        }
        if let Some(u) = input.openai_base_url {
            let trimmed = u.trim().trim_end_matches('/').to_string();
            rt.openai_base_url = if trimmed.is_empty() { None } else { Some(trimmed) };
        }
        if let Some(k) = input.gemini_api_key {
            let trimmed = k.trim().to_string();
            rt.gemini_api_key = if trimmed.is_empty() { None } else { Some(trimmed) };
        }
        if let Some(k) = input.openai_api_key {
            let trimmed = k.trim().to_string();
            rt.openai_api_key = if trimmed.is_empty() { None } else { Some(trimmed) };
        }
        if let Some(pp) = input.payment_provider.as_deref().map(str::trim) {
            if matches!(pp, "sandbox" | "midtrans" | "xendit") {
                rt.payment_provider = Some(pp.to_string());
            }
        }
        if let Some(banner) = input.announcement_banner {
            let trimmed = banner.trim().to_string();
            rt.announcement_banner = if trimmed.is_empty() { None } else { Some(trimmed) };
        }
        state.persist_snapshot(&store);
    }

    admin_get_settings(State(state), headers).await
}
