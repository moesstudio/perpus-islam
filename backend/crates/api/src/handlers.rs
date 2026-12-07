use std::sync::Arc;

use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use axum::extract::{Path, Query, State};
use axum::http::header::{ACCEPT_RANGES, AUTHORIZATION, CONTENT_DISPOSITION, CONTENT_TYPE, COOKIE, SET_COOKIE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use turats_core::arabic::normalize_arabic;
use turats_core::models::{
    AiCitation, AiConversation, AiMessage, Book, BookHighlight, BookRequest, BookmarkItem,
    OrderPayment, PublicUser, ReadingActivity, User, UserReadingPreference,
};
use uuid::Uuid;

use crate::integrations::{
    build_google_auth_url, exchange_google_code, generate_rag_answer, send_transactional_email,
    translate_arabic_page, verify_midtrans_signature, verify_xendit_token, vocalize_arabic_page,
    RagSnippet,
};
use crate::state::{
    hash_token, local_jakarta_date, AppState, OAuthStateRecord, PasswordResetRecord,
    ProcessedWebhookRecord, SessionRecord,
};

#[derive(Debug, Serialize)]
pub struct ApiErrorBody {
    pub error: String,
}

pub(crate) struct ApiErr(pub StatusCode, pub String);

impl IntoResponse for ApiErr {
    fn into_response(self) -> Response {
        (self.0, Json(ApiErrorBody { error: self.1 })).into_response()
    }
}

pub(crate) fn bad_req(msg: impl Into<String>) -> ApiErr {
    ApiErr(StatusCode::BAD_REQUEST, msg.into())
}

pub(crate) fn unauth(msg: impl Into<String>) -> ApiErr {
    ApiErr(StatusCode::UNAUTHORIZED, msg.into())
}

pub(crate) fn forbidden(msg: impl Into<String>) -> ApiErr {
    ApiErr(StatusCode::FORBIDDEN, msg.into())
}

fn too_many_requests(msg: impl Into<String>) -> ApiErr {
    ApiErr(StatusCode::TOO_MANY_REQUESTS, msg.into())
}

fn client_ip_hash(headers: &HeaderMap) -> String {
    let raw = headers
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("127.0.0.1");
    hash_token(raw)
}

fn enforce_rate_limit(
    buckets: &mut std::collections::HashMap<String, Vec<chrono::DateTime<Utc>>>,
    key: String,
    max_attempts: usize,
    window: Duration,
    msg: &str,
) -> Result<(), ApiErr> {
    let now = Utc::now();
    let cutoff = now - window;
    let list = buckets.entry(key).or_default();
    list.retain(|ts| *ts > cutoff);
    if list.len() >= max_attempts {
        return Err(too_many_requests(msg));
    }
    list.push(now);
    Ok(())
}

fn extract_bearer_or_cookie(headers: &HeaderMap) -> Option<String> {
    if let Some(auth) = headers.get(AUTHORIZATION).and_then(|v| v.to_str().ok()) {
        if let Some(token) = auth.strip_prefix("Bearer ") {
            let trimmed = token.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
    }
    if let Some(cookie_hdr) = headers.get(COOKIE).and_then(|v| v.to_str().ok()) {
        for part in cookie_hdr.split(';') {
            let trimmed = part.trim();
            if let Some(val) = trimmed.strip_prefix("turats_session=") {
                if !val.is_empty() {
                    return Some(val.to_string());
                }
            }
        }
    }
    None
}

async fn current_user_id_opt(state: &AppState, headers: &HeaderMap) -> Option<Uuid> {
    let raw_token = extract_bearer_or_cookie(headers)?;
    let token_hash = hash_token(&raw_token);
    let now = Utc::now();
    let store = state.store.read().await;
    store
        .sessions
        .iter()
        .find(|s| s.token_hash == token_hash && s.expires_at > now)
        .map(|s| s.user_id)
}

pub(crate) async fn require_user(state: &AppState, headers: &HeaderMap) -> Result<User, ApiErr> {
    let uid = current_user_id_opt(state, headers)
        .await
        .ok_or_else(|| unauth("Masuk atau buat akun terlebih dahulu."))?;
    let mut store = state.store.write().await;
    let today = local_jakarta_date();
    let user = store
        .users
        .iter_mut()
        .find(|u| u.id == uid)
        .ok_or_else(|| unauth("Sesi pengguna tidak ditemukan."))?;

    if user.ai_daily_reset_date != today {
        user.ai_daily_used = 0;
        user.ai_daily_reset_date = today;
    }
    Ok(user.clone())
}

fn require_book_access(_user: &User, _book: &Book) -> Result<(), ApiErr> {
    // Seluruh kitab terbuka 100% gratis tanpa paywall baca.
    Ok(())
}

pub(crate) fn not_found(msg: impl Into<String>) -> ApiErr {
    ApiErr(StatusCode::NOT_FOUND, msg.into())
}

fn session_cookie_header(token: &str, secure: bool) -> HeaderValue {
    let secure_attr = if secure { "; Secure" } else { "" };
    let val = format!(
        "turats_session={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000{secure_attr}"
    );
    HeaderValue::from_str(&val).unwrap_or_else(|_| HeaderValue::from_static(""))
}

// ============================================================================
// Health & Discovery (F01 - F03)
// ============================================================================

pub async fn healthz(State(state): State<Arc<AppState>>) -> impl IntoResponse {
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
    Json(serde_json::json!({
        "ok": db_status != "postgres_degraded",
        "service": "turats-api",
        "database": db_status,
        "r2_configured": cfg.r2_public_base_url.is_some(),
        "llm_configured": cfg.llm_configured(),
        "oauth_google_configured": cfg.google_oauth_configured(),
        "payment_provider": cfg.payment_provider,
    }))
}

pub async fn get_home(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let (free_books, most_read, syafii_books, total_books, total_authors, total_fans, total_pages, popular_fans, featured_authors, all_books) = {
        let cat = state.catalog.read().await;
        let mut free_books: Vec<Book> = cat
            .books
            .iter()
            .filter(|b| b.access_tier == "free")
            .cloned()
            .collect();
        free_books.sort_by(|a, b| (b.is_featured, b.read_count).cmp(&(a.is_featured, a.read_count)));
        free_books.truncate(12);

        let mut most_read: Vec<Book> = cat.books.clone();
        most_read.sort_by(|a, b| b.read_count.cmp(&a.read_count));
        most_read.truncate(5);

        let syafii_books: Vec<Book> = cat
            .books
            .iter()
            .filter(|b| b.mazhab == "syafii")
            .take(6)
            .cloned()
            .collect();
        let mut popular_fans = cat.fans.clone();
        popular_fans.sort_by(|a, b| b.book_count.cmp(&a.book_count));
        popular_fans.truncate(6);
        let featured_authors = cat.authors.iter().take(6).cloned().collect::<Vec<_>>();
        (
            free_books,
            most_read,
            syafii_books,
            cat.books.len(),
            cat.authors.len(),
            cat.fans.len(),
            cat.total_pages_count,
            popular_fans,
            featured_authors,
            cat.books.clone(),
        )
    };

    let uid_opt = current_user_id_opt(&state, &headers).await;
    let (continue_reading, recent_reads, announcement_banner) = {
        let store = state.store.read().await;
        let mut sorted_acts: Vec<&ReadingActivity> = if let Some(uid) = uid_opt {
            store
                .reading_activities
                .iter()
                .filter(|a| a.user_id == uid)
                .collect()
        } else {
            Vec::new()
        };
        sorted_acts.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));

        let mut seen_books = std::collections::HashSet::new();
        let mut recent: Vec<serde_json::Value> = Vec::new();
        for act in sorted_acts {
            if !seen_books.insert(act.book_id.clone()) {
                continue;
            }
            if let Some(book) = all_books.iter().find(|b| b.id == act.book_id) {
                recent.push(serde_json::json!({
                    "book": book,
                    "last_volume": act.last_volume,
                    "last_page": act.last_page,
                    "last_sheet": act.last_sheet,
                    "updated_at": act.updated_at.to_rfc3339(),
                }));
                if recent.len() >= 4 {
                    break;
                }
            }
        }

        let cont = recent.first().cloned().unwrap_or(serde_json::Value::Null);
        let banner = store
            .runtime_settings
            .announcement_banner
            .clone()
            .filter(|s| !s.trim().is_empty());
        (cont, recent, banner)
    };

    Ok(Json(serde_json::json!({
        "stats": {
            "total_books": total_books,
            "total_authors": total_authors,
            "total_fans": total_fans,
            "total_pages": total_pages,
        },
        "announcement_banner": announcement_banner,
        "continue_reading": continue_reading,
        "recent_reads": recent_reads,
        "free_books": free_books,
        "most_read": most_read,
        "syafii_books": syafii_books,
        "popular_fans": popular_fans,
        "featured_authors": featured_authors,
    })))
}

#[derive(Debug, Deserialize)]
pub struct BooksQuery {
    pub q: Option<String>,
    pub fan: Option<String>,
    pub mazhab: Option<String>,
    pub digital_only: Option<bool>,
    pub page: Option<usize>,
    pub per_page: Option<usize>,
}

pub async fn list_books(
    State(state): State<Arc<AppState>>,
    Query(query): Query<BooksQuery>,
) -> impl IntoResponse {
    let q_trim = query.q.as_deref().unwrap_or("").trim();
    let q_lower = q_trim.to_lowercase();
    let q_norm = normalize_arabic(q_trim);

    let cat = state.catalog.read().await;
    let mut filtered: Vec<Book> = cat
        .books
        .iter()
        .filter(|b| {
            if let Some(fan) = query.fan.as_deref().filter(|s| !s.is_empty() && *s != "all") {
                if b.fan_slug != fan {
                    return false;
                }
            }
            if let Some(mazhab) = query.mazhab.as_deref().filter(|s| !s.is_empty() && *s != "all") {
                if b.mazhab != mazhab {
                    return false;
                }
            }
            if query.digital_only.unwrap_or(false) && !b.has_digital_text {
                return false;
            }
            if q_trim.chars().count() >= 3 {
                let title_match = b.title_latin.to_lowercase().contains(&q_lower)
                    || b.author_name.to_lowercase().contains(&q_lower)
                    || (!q_norm.is_empty() && normalize_arabic(&b.title_arabic).contains(&q_norm));
                if !title_match {
                    return false;
                }
            }
            true
        })
        .cloned()
        .collect();

    filtered.sort_by(|a, b| b.read_count.cmp(&a.read_count));

    let per_page = query.per_page.unwrap_or(12).clamp(1, 50);
    let total = filtered.len();
    let total_pages = total.div_ceil(per_page).max(1);
    let page = query.page.unwrap_or(1).clamp(1, total_pages);
    let start = (page - 1) * per_page;
    let items: Vec<Book> = filtered.into_iter().skip(start).take(per_page).collect();

    Json(serde_json::json!({
        "items": items,
        "total": total,
        "page": page,
        "per_page": per_page,
        "total_pages": total_pages,
    }))
}

pub async fn get_book_detail(
    State(state): State<Arc<AppState>>,
    Path(slug): Path<String>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let (book, author, fan, recommendations) = {
        let cat = state.catalog.read().await;
        let book = cat
            .books
            .iter()
            .find(|b| b.slug == slug)
            .cloned()
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?;
        let author = cat
            .authors
            .iter()
            .find(|a| a.id == book.author_id)
            .cloned()
            .ok_or_else(|| not_found("Pengarang tidak ditemukan."))?;
        let fan = cat
            .fans
            .iter()
            .find(|f| f.id == book.fan_id)
            .cloned()
            .ok_or_else(|| not_found("Fan ilmu tidak ditemukan."))?;
        let recommendations: Vec<Book> = cat
            .books
            .iter()
            .filter(|b| b.id != book.id && b.fan_id == book.fan_id)
            .take(4)
            .cloned()
            .collect();
        (book, author, fan, recommendations)
    };

    let mut is_bookmarked = false;
    let mut last_read = serde_json::Value::Null;
    if let Some(uid) = current_user_id_opt(&state, &headers).await {
        let store = state.store.read().await;
        let bookmark_opt = store
            .collections
            .iter()
            .find(|c| c.user_id == uid && c.book_id == book.id);
        is_bookmarked = bookmark_opt.is_some();

        let act_opt = store
            .reading_activities
            .iter()
            .filter(|a| a.user_id == uid && a.book_id == book.id)
            .max_by_key(|a| a.updated_at);

        if let Some(act) = act_opt {
            last_read = serde_json::json!({
                "last_volume": act.last_volume.max(1),
                "last_page": act.last_page.max(1),
                "last_sheet": act.last_sheet.max(1),
            });
        } else if let Some(col) = bookmark_opt {
            let s = col.last_page.max(1);
            last_read = serde_json::json!({
                "last_volume": col.last_volume.max(1),
                "last_page": s,
                "last_sheet": s,
            });
        }
    }

    Ok(Json(serde_json::json!({
        "book": book,
        "author": author,
        "fan": fan,
        "is_bookmarked": is_bookmarked,
        "last_read": last_read,
        "recommendations": recommendations,
    })))
}

#[derive(Debug, Deserialize)]
pub struct BookRequestInput {
    pub requested_title: String,
    pub requested_author: Option<String>,
    pub notes: Option<String>,
}

pub async fn create_book_request(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(input): Json<BookRequestInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let title = input.requested_title.trim();
    if title.len() < 3 {
        return Err(bad_req("Judul kitab minimal 3 karakter."));
    }
    let user_id = current_user_id_opt(&state, &headers).await;
    let req = BookRequest {
        id: Uuid::new_v4(),
        user_id,
        requested_title: title.to_string(),
        requested_author: input.requested_author.filter(|s| !s.trim().is_empty()),
        notes: input.notes.filter(|s| !s.trim().is_empty()),
        status: "pending".to_string(),
        created_at: Utc::now(),
    };

    let mut store = state.store.write().await;
    store.book_requests.push(req.clone());
    state.persist_snapshot(&store);

    Ok((StatusCode::CREATED, Json(req)))
}

#[derive(Debug, Deserialize)]
pub struct AuthorsQuery {
    pub q: Option<String>,
    pub sort: Option<String>,
}

pub async fn list_authors(
    State(state): State<Arc<AppState>>,
    Query(query): Query<AuthorsQuery>,
) -> impl IntoResponse {
    let q_trim = query.q.as_deref().unwrap_or("").trim().to_lowercase();
    let q_norm = normalize_arabic(query.q.as_deref().unwrap_or(""));

    let cat = state.catalog.read().await;
    let mut authors: Vec<serde_json::Value> = cat
        .authors
        .iter()
        .filter(|a| {
            if q_trim.is_empty() {
                return true;
            }
            a.name_latin.to_lowercase().contains(&q_trim)
                || (!q_norm.is_empty() && normalize_arabic(&a.name_arabic).contains(&q_norm))
        })
        .map(|a| {
            let works: Vec<&Book> = cat.books.iter().filter(|b| b.author_id == a.id).collect();
            let mut fan_names: Vec<&str> = works.iter().map(|b| b.fan_name.as_str()).collect();
            fan_names.sort_unstable();
            fan_names.dedup();
            serde_json::json!({
                "author": a,
                "fan_names": fan_names,
                "preview_books": works.into_iter().take(3).collect::<Vec<_>>(),
            })
        })
        .collect();

    if query.sort.as_deref() == Some("az") {
        authors.sort_by(|a, b| {
            let la = a["author"]["name_latin"].as_str().unwrap_or("");
            let lb = b["author"]["name_latin"].as_str().unwrap_or("");
            la.cmp(lb)
        });
    } else {
        authors.sort_by(|a, b| {
            let ca = a["author"]["book_count"].as_u64().unwrap_or(0);
            let cb = b["author"]["book_count"].as_u64().unwrap_or(0);
            cb.cmp(&ca)
        });
    }

    let total = authors.len();
    authors.truncate(80);

    Json(serde_json::json!({
        "total": total,
        "items": authors,
    }))
}

pub async fn get_author_detail(
    State(state): State<Arc<AppState>>,
    Path(slug): Path<String>,
) -> Result<impl IntoResponse, ApiErr> {
    let cat = state.catalog.read().await;
    let author = cat
        .authors
        .iter()
        .find(|a| a.slug == slug)
        .ok_or_else(|| not_found("Pengarang tidak ditemukan."))?;
    let books: Vec<&Book> = cat
        .books
        .iter()
        .filter(|b| b.author_id == author.id)
        .collect();

    Ok(Json(serde_json::json!({
        "author": author,
        "books": books,
    })))
}

#[derive(Debug, Deserialize)]
pub struct FansQuery {
    pub q: Option<String>,
    pub sort: Option<String>,
}

pub async fn list_fans(
    State(state): State<Arc<AppState>>,
    Query(query): Query<FansQuery>,
) -> impl IntoResponse {
    let q_trim = query.q.as_deref().unwrap_or("").trim().to_lowercase();
    let cat = state.catalog.read().await;
    let mut items: Vec<serde_json::Value> = cat
        .fans
        .iter()
        .filter(|f| q_trim.is_empty() || f.name.to_lowercase().contains(&q_trim))
        .map(|f| {
            let preview_books: Vec<&Book> = cat
                .books
                .iter()
                .filter(|b| b.fan_id == f.id)
                .take(3)
                .collect();
            serde_json::json!({
                "fan": f,
                "preview_books": preview_books,
            })
        })
        .collect();

    if query.sort.as_deref() == Some("az") {
        items.sort_by(|a, b| {
            let na = a["fan"]["name"].as_str().unwrap_or("");
            let nb = b["fan"]["name"].as_str().unwrap_or("");
            na.cmp(nb)
        });
    } else {
        items.sort_by(|a, b| {
            let ca = a["fan"]["book_count"].as_u64().unwrap_or(0);
            let cb = b["fan"]["book_count"].as_u64().unwrap_or(0);
            cb.cmp(&ca)
        });
    }

    Json(serde_json::json!({
        "total_books": cat.books.len(),
        "items": items,
    }))
}

// ============================================================================
// F04: Ibarat Full-Text Arabic Search (Tantivy)
// ============================================================================

#[derive(Debug, Deserialize)]
pub struct IbaratQuery {
    pub q: String,
    pub fan: Option<String>,
    pub book_id: Option<String>,
    pub limit: Option<usize>,
}

pub async fn search_ibarat(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Query(query): Query<IbaratQuery>,
) -> Result<impl IntoResponse, ApiErr> {
    let _user = require_user(&state, &headers).await?;
    let trimmed = query.q.trim();
    if trimmed.is_empty() {
        return Err(bad_req("Masukkan potongan ibarat Arab untuk mencari."));
    }

    let limit = query.limit.unwrap_or(8).clamp(1, 20);
    let hits = if let Some(pool) = &state.db_pool {
        crate::db::search_ibarat_pg(pool, trimmed, query.fan.as_deref(), query.book_id.as_deref(), limit)
            .await
            .map_err(|e| bad_req(format!("Kueri pencarian tidak valid: {e}")))?
    } else {
        let cat = state.catalog.read().await;
        cat.search
            .search_ibarat(trimmed, query.fan.as_deref(), query.book_id.as_deref(), limit)
            .map_err(|e| bad_req(format!("Kueri pencarian tidak valid: {e}")))?
    };

    let results: Vec<serde_json::Value> = hits
        .into_iter()
        .enumerate()
        .map(|(idx, hit)| {
            serde_json::json!({
                "rank": idx + 1,
                "book_id": hit.book_id,
                "slug": hit.slug,
                "title_latin": hit.title_latin,
                "title_arabic": hit.title_arabic,
                "access_tier": "free",
                "volume": hit.volume_number,
                "page": hit.page_number,
                "sheet": hit.sheet_number,
                "locked": false,
                "excerpt": serde_json::Value::String(hit.excerpt),
            })
        })
        .collect();

    Ok(Json(serde_json::json!({
        "query": trimmed,
        "total_matches": results.len(),
        "pro_locked_count": 0,
        "results": results,
    })))
}

// ============================================================================
// F05: Tanya AI (Grounded RAG Citations via Tantivy)
// ============================================================================

pub async fn get_ai_quota(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    Ok(Json(PublicUser::from(&user)))
}

pub async fn list_ai_conversations(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let now = Utc::now();
    let store = state.store.read().await;
    let mut convs: Vec<&AiConversation> = store
        .ai_conversations
        .iter()
        .filter(|c| c.user_id == user.id && c.expires_at > now)
        .collect();
    convs.sort_by(|a, b| b.last_active_at.cmp(&a.last_active_at));

    Ok(Json(serde_json::json!({ "conversations": convs })))
}

#[derive(Debug, Deserialize)]
pub struct CreateConversationInput {
    pub title: Option<String>,
    pub scope_book_id: Option<String>,
}

pub async fn create_ai_conversation(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(input): Json<CreateConversationInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let now = Utc::now();
    let conv = AiConversation {
        id: Uuid::new_v4(),
        user_id: user.id,
        scope_type: if input.scope_book_id.is_some() {
            "single_book".to_string()
        } else {
            "all_books".to_string()
        },
        scope_book_id: input.scope_book_id,
        title: input
            .title
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Obrolan baru".to_string()),
        last_active_at: now,
        expires_at: now + Duration::days(30),
        created_at: now,
    };

    let mut store = state.store.write().await;
    store.ai_conversations.push(conv.clone());
    state.persist_snapshot(&store);

    Ok((StatusCode::CREATED, Json(serde_json::json!({ "conversation": conv }))))
}

pub async fn get_ai_messages(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let store = state.store.read().await;
    let conv = store
        .ai_conversations
        .iter()
        .find(|c| c.id == id && c.user_id == user.id)
        .ok_or_else(|| not_found("Obrolan tidak ditemukan."))?;
    let messages: Vec<&AiMessage> = store
        .ai_messages
        .iter()
        .filter(|m| m.conversation_id == id && m.user_id == user.id)
        .collect();

    Ok(Json(serde_json::json!({
        "conversation": conv,
        "messages": messages,
    })))
}

#[derive(Debug, Deserialize)]
pub struct AskAiInput {
    pub question: String,
}

pub async fn post_ai_message(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(conv_id): Path<Uuid>,
    Json(input): Json<AskAiInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let question = input.question.trim();
    if question.len() < 3 {
        return Err(bad_req("Pertanyaan terlalu singkat."));
    }

    // Cek kepemilikan sesi & kuota Pro AI secara atomik
    {
        let mut store = state.store.write().await;
        let conv_exists = store
            .ai_conversations
            .iter()
            .any(|c| c.id == conv_id && c.user_id == user.id);
        if !conv_exists {
            return Err(not_found("Sesi obrolan tidak ditemukan."));
        }
        let is_super_admin = user.role == "super_admin";
        if user.tier != "pro" && !is_super_admin {
            return Err(forbidden(
                "Fitur Tanya AI tersedia pada paket Pro AI. Seluruh kitab, pencarian ibarat, Stabilo, dan unduhan PDF tetap 100% gratis.",
            ));
        }

        let daily_limit = if is_super_admin { 500 } else { 20 };
        let u = store
            .users
            .iter_mut()
            .find(|u| u.id == user.id)
            .ok_or_else(|| unauth("Pengguna tidak ditemukan."))?;

        if u.ai_daily_used < daily_limit {
            u.ai_daily_used += 1;
        } else if u.ai_balance_credits > 0 {
            u.ai_balance_credits -= 1;
        } else {
            return Err(forbidden(
                "Jatah Tanya AI harian (20 pertanyaan/hari) telah tercapai. Silakan lanjutkan besok.",
            ));
        }
    }

    // Deteksi jika pertanyaan menyebut nama kitab tertentu (scoping otomatis)
    let q_lower = question.to_lowercase();
    let (matched_book_id, matched_book_title) = {
        let cat = state.catalog.read().await;
        let matched = cat.books.iter().find(|b| {
            let latin_short = b
                .title_latin
                .split(" al-")
                .next()
                .unwrap_or(&b.title_latin)
                .to_lowercase();
            q_lower.contains(&b.title_latin.to_lowercase()) || q_lower.contains(&latin_short)
        });
        (
            matched.map(|b| b.id.clone()),
            matched.map(|b| b.title_latin.clone()),
        )
    };

    let (snippets, citations, summary_lines) = if let Some(pool) = &state.db_pool {
        let hits = crate::db::search_ibarat_pg(
            pool,
            question,
            None,
            matched_book_id.as_deref(),
            3,
        )
        .await
        .unwrap_or_default();

        let mut citations: Vec<AiCitation> = Vec::new();
        let mut summary_lines: Vec<String> = Vec::new();
        let mut snippets: Vec<RagSnippet> = Vec::new();

        for hit in &hits {
            if let Ok(Some(page)) =
                crate::db::fetch_book_sheet(pool, &hit.book_id, hit.sheet_number).await
            {
                citations.push(AiCitation {
                    book_id: hit.book_id.clone(),
                    slug: hit.slug.clone(),
                    title_latin: hit.title_latin.clone(),
                    title_arabic: hit.title_arabic.clone(),
                    volume: hit.volume_number,
                    page: hit.page_number,
                    sheet: hit.sheet_number,
                    excerpt: hit.excerpt.clone(),
                });
                snippets.push(RagSnippet {
                    book_title: hit.title_latin.clone(),
                    volume: hit.volume_number,
                    page: hit.page_number,
                    chapter: page.chapter_title.clone(),
                    arabic_excerpt: hit.excerpt.clone(),
                    indonesian_hint: page.translation_id_cached.clone(),
                });
                summary_lines.push(format!(
                    "Menurut {} (Juz {}, Hlm {} — {}): {}",
                    hit.title_latin,
                    hit.volume_number,
                    hit.page_number,
                    page.chapter_title,
                    page.translation_id_cached
                ));
            }
        }
        (snippets, citations, summary_lines)
    } else {
        let cat = state.catalog.read().await;
        let hits = cat
            .search
            .search_rag(question, matched_book_id.as_deref(), 3)
            .unwrap_or_default();

        let mut citations: Vec<AiCitation> = Vec::new();
        let mut summary_lines: Vec<String> = Vec::new();
        let mut snippets: Vec<RagSnippet> = Vec::new();

        for hit in &hits {
            if let Some(page) = cat
                .pages
                .iter()
                .find(|p| p.book_id == hit.book_id && p.sheet_number == hit.sheet_number)
            {
                citations.push(AiCitation {
                    book_id: hit.book_id.clone(),
                    slug: hit.slug.clone(),
                    title_latin: hit.title_latin.clone(),
                    title_arabic: hit.title_arabic.clone(),
                    volume: hit.volume_number,
                    page: hit.page_number,
                    sheet: hit.sheet_number,
                    excerpt: hit.excerpt.clone(),
                });
                snippets.push(RagSnippet {
                    book_title: hit.title_latin.clone(),
                    volume: hit.volume_number,
                    page: hit.page_number,
                    chapter: page.chapter_title.clone(),
                    arabic_excerpt: hit.excerpt.clone(),
                    indonesian_hint: page.translation_id_cached.clone(),
                });
                summary_lines.push(format!(
                    "Menurut {} (Juz {}, Hlm {} — {}): {}",
                    hit.title_latin,
                    hit.volume_number,
                    hit.page_number,
                    page.chapter_title,
                    page.translation_id_cached
                ));
            }
        }
        (snippets, citations, summary_lines)
    };

    let cfg = state.effective_config().await;
    let llm_answer = generate_rag_answer(&cfg, question, &snippets)
        .await
        .ok()
        .flatten();

    let answer_text = if let Some(generated) = llm_answer {
        generated
    } else if summary_lines.is_empty() {
        "Belum ditemukan nash yang cocok secara langsung di korpus kitab yang terindeks saat ini. Coba sebutkan istilah fikih atau nama kitab secara lebih spesifik.".to_string()
    } else {
        let scope_note = matched_book_title
            .map(|title| format!("Pencarian difokuskan pada kitab {title}.\n\n"))
            .unwrap_or_default();
        format!("{}{}", scope_note, summary_lines.join("\n\n"))
    };

    let now = Utc::now();
    let user_msg = AiMessage {
        id: Uuid::new_v4(),
        conversation_id: conv_id,
        user_id: user.id,
        role: "user".to_string(),
        content: question.to_string(),
        citations: Vec::new(),
        created_at: now,
    };
    let ai_msg = AiMessage {
        id: Uuid::new_v4(),
        conversation_id: conv_id,
        user_id: user.id,
        role: "assistant".to_string(),
        content: answer_text,
        citations,
        created_at: now + Duration::milliseconds(10),
    };

    let mut store = state.store.write().await;
    if let Some(conv) = store.ai_conversations.iter_mut().find(|c| c.id == conv_id) {
        if conv.title == "Obrolan baru" {
            conv.title = question.chars().take(48).collect();
        }
        conv.last_active_at = now;
        conv.expires_at = now + Duration::days(30);
    }
    store.ai_messages.push(user_msg.clone());
    store.ai_messages.push(ai_msg.clone());
    let updated_user = store
        .users
        .iter()
        .find(|u| u.id == user.id)
        .map(PublicUser::from);
    state.persist_snapshot(&store);

    Ok(Json(serde_json::json!({
        "user_message": user_msg,
        "assistant_message": ai_msg,
        "user": updated_user,
    })))
}

// ============================================================================
// F06: Reader (Text Sheets, Translate, Harakat, Chapters, PDF, Stabilo, Collections, Heartbeat)
// ============================================================================

#[derive(Debug, Deserialize)]
pub struct SheetsQuery {
    pub sheet: Option<i32>,
}

const SURAH_NAMES: [&str; 114] = [
    "سورة الفاتحة (Al-Fatihah)",
    "سورة البقرة (Al-Baqarah)",
    "سورة آل عمران (Ali 'Imran)",
    "سورة النساء (An-Nisa')",
    "سورة المائدة (Al-Ma'idah)",
    "سورة الأنعام (Al-An'am)",
    "سورة الأعراف (Al-A'raf)",
    "سورة الأنفال (Al-Anfal)",
    "سورة التوبة (At-Taubah)",
    "سورة يونس (Yunus)",
    "سورة هود (Hud)",
    "سورة يوسف (Yusuf)",
    "سورة الرعد (Ar-Ra'd)",
    "سورة إبراهيم (Ibrahim)",
    "سورة الحجر (Al-Hijr)",
    "سورة النحل (An-Nahl)",
    "سورة الإسراء (Al-Isra')",
    "سورة الكهف (Al-Kahf)",
    "سورة مريم (Maryam)",
    "سورة طه (Thaha)",
    "سورة الأنبياء (Al-Anbiya')",
    "سورة الحج (Al-Hajj)",
    "سورة المؤمنون (Al-Mu'minun)",
    "سورة النور (An-Nur)",
    "سورة الفرقان (Al-Furqan)",
    "سورة الشعراء (Asy-Syu'ara')",
    "سورة النمل (An-Naml)",
    "سورة القصص (Al-Qashash)",
    "سورة العنكبوت (Al-'Ankabut)",
    "سورة الروم (Ar-Rum)",
    "سورة لقمان (Luqman)",
    "سورة السجدة (As-Sajdah)",
    "سورة الأحزاب (Al-Ahzab)",
    "سورة سبأ (Saba')",
    "سورة فاطر (Fathir)",
    "سورة يس (Yasin)",
    "سورة الصافات (Ash-Shaffat)",
    "سورة ص (Shad)",
    "سورة الزمر (Az-Zumar)",
    "سورة غافر (Ghafir)",
    "سورة فصلت (Fushshilat)",
    "سورة الشورى (Asy-Syura)",
    "سورة الزخرف (Az-Zukhruf)",
    "سورة الدخان (Ad-Dukhan)",
    "سورة الجاثية (Al-Jatsiyah)",
    "سورة الأحقاف (Al-Ahqaf)",
    "سورة محمد (Muhammad)",
    "سورة الفتح (Al-Fath)",
    "سورة الحجرات (Al-Hujurat)",
    "سورة ق (Qaf)",
    "سورة الذاريات (Adz-Dzariyat)",
    "سورة الطور (Ath-Thur)",
    "سورة النجم (An-Najm)",
    "سورة القمر (Al-Qamar)",
    "سورة الرحمن (Ar-Rahman)",
    "سورة الواقعة (Al-Waqi'ah)",
    "سورة الحديد (Al-Hadid)",
    "سورة المجادلة (Al-Mujadalah)",
    "سورة الحشر (Al-Hasyr)",
    "سورة الممتحنة (Al-Mumtahanah)",
    "سورة الصف (Ash-Shaff)",
    "سورة الجمعة (Al-Jumu'ah)",
    "سورة المنافقون (Al-Munafiqun)",
    "سورة التغابن (At-Taghabun)",
    "سورة الطلاق (Ath-Thalaq)",
    "سورة التحريم (At-Tahrim)",
    "سورة الملك (Al-Mulk)",
    "سورة القلم (Al-Qalam)",
    "سورة الحاقة (Al-Haqqah)",
    "سورة المعارج (Al-Ma'arij)",
    "سورة نوح (Nuh)",
    "سورة الجن (Al-Jinn)",
    "سورة المزمل (Al-Muzzammil)",
    "سورة المدثر (Al-Muddatstsir)",
    "سورة القيامة (Al-Qiyamah)",
    "سورة الإنسان (Al-Insan)",
    "سورة المرسلات (Al-Mursalat)",
    "سورة النبأ (An-Naba')",
    "سورة النازعات (An-Nazi'at)",
    "سورة عبس ('Abasa)",
    "سورة التكوير (At-Takwir)",
    "سورة الانفطار (Al-Infithar)",
    "سورة المطففين (Al-Muthaffifin)",
    "سورة الانشقاق (Al-Insyiqaq)",
    "سورة البروج (Al-Buruj)",
    "سورة الطارق (Ath-Thariq)",
    "سورة الأعلى (Al-A'la)",
    "سورة الغاشية (Al-Ghasyiyah)",
    "سورة الفجر (Al-Fajr)",
    "سورة البلد (Al-Balad)",
    "سورة الشمس (Asy-Syams)",
    "سورة الليل (Al-Lail)",
    "سورة الضحى (Adh-Dhuha)",
    "سورة الشرح (Al-Insyirah)",
    "سورة التين (At-Tin)",
    "سورة العلق (Al-'Alaq)",
    "سورة القدر (Al-Qadr)",
    "سورة البينة (Al-Bayyinah)",
    "سورة الزلزلة (Az-Zalzalah)",
    "سورة العاديات (Al-'Adiyat)",
    "سورة القارعة (Al-Qari'ah)",
    "سورة التكاثر (At-Takatsur)",
    "سورة العصر (Al-'Ashr)",
    "سورة الهمزة (Al-Humazah)",
    "سورة الفيل (Al-Fil)",
    "سورة قريش (Quraisy)",
    "سورة الماعون (Al-Ma'un)",
    "سورة الكوثر (Al-Kautsar)",
    "سورة الكافرون (Al-Kafirun)",
    "سورة النصر (An-Nashr)",
    "سورة المسد (Al-Lahab)",
    "سورة الإخلاص (Al-Ikhlas)",
    "سورة الفلق (Al-Falaq)",
    "سورة الناس (An-Nas)",
];

fn has_readable_letters(s: &str) -> bool {
    s.chars().any(|c| {
        c.is_ascii_alphabetic()
            || ('\u{0621}'..='\u{064A}').contains(&c)
            || ('\u{0671}'..='\u{06D3}').contains(&c)
    })
}

/// Membersihkan tag HTML mentah Shamela/Maktabah, entitas HTML, dan baris titik-titik pemisah.
fn sanitize_book_html(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut chars = raw.chars().peekable();

    while let Some(ch) = chars.next() {
        if ch == '<' {
            let mut tag = String::new();
            while let Some(&next_ch) = chars.peek() {
                chars.next();
                if next_ch == '>' {
                    break;
                }
                tag.push(next_ch);
            }
            let lower = tag.trim().to_ascii_lowercase();
            if lower.contains("matn-hr") || lower.starts_with("hr") {
                if !out.ends_with("\n\n") {
                    if !out.ends_with('\n') {
                        out.push('\n');
                    }
                    out.push('\n');
                }
            } else if lower.starts_with("br")
                || lower.starts_with("/p")
                || lower.starts_with("/div")
                || lower.starts_with("/li")
                || lower.starts_with("/h")
                || lower.starts_with("div")
                || lower.starts_with("p ")
                || lower == "p"
            {
                if !out.is_empty() && !out.ends_with('\n') {
                    out.push('\n');
                }
            }
        } else if ch == '\r' {
            if chars.peek() == Some(&'\n') {
                chars.next();
            }
            out.push('\n');
        } else if ch == '\u{00a0}' {
            out.push(' ');
        } else {
            out.push(ch);
        }
    }

    let decoded = out
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&#39;", "'")
        .replace("&apos;", "'");

    let mut clean_lines: Vec<String> = Vec::new();
    let mut empty_run = 0usize;
    for line in decoded.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            if !clean_lines.is_empty() && empty_run == 0 {
                clean_lines.push(String::new());
                empty_run = 1;
            }
            continue;
        }
        let is_dot_separator = trimmed
            .chars()
            .all(|c| matches!(c, '.' | '·' | '•' | '-' | '_' | '=' | ' '));
        if is_dot_separator {
            continue;
        }
        empty_run = 0;
        clean_lines.push(trimmed.to_string());
    }

    while clean_lines.last().map(|l| l.is_empty()).unwrap_or(false) {
        clean_lines.pop();
    }

    // Gabungkan baris terpotong tengah kalimat dari teks Maktabah Syamilah agar rata kanan-kiri rapi
    let mut paragraphs: Vec<String> = Vec::new();
    let mut buf = String::new();

    for line in &clean_lines {
        if line.is_empty() {
            if !buf.is_empty() {
                paragraphs.push(std::mem::take(&mut buf));
            }
            continue;
        }
        let is_heading_or_meta = line.starts_with('[')
            || line.starts_with("المؤلف:")
            || line.starts_with("الناشر:")
            || line.starts_with("الطبعة:")
            || line.starts_with("باب ")
            || line.starts_with("فصل ")
            || line.starts_with("كتاب ")
            || line.starts_with("مسألة ")
            || line.starts_with("تنبيه")
            || line.starts_with("فرع ")
            || line.starts_with("تتمة")
            || line.starts_with("خاتمة");

        if is_heading_or_meta && !buf.is_empty() {
            paragraphs.push(std::mem::take(&mut buf));
        }

        if buf.is_empty() {
            buf.push_str(line);
        } else {
            buf.push(' ');
            buf.push_str(line);
        }

        let ends_paragraph = line.ends_with('.')
            || line.ends_with(':')
            || line.ends_with('؟')
            || line.ends_with('!')
            || line.ends_with(']')
            || line.ends_with("اه")
            || line.ends_with("اهـ")
            || line.starts_with("المؤلف:")
            || line.starts_with("الناشر:")
            || line.starts_with("الطبعة:");

        if ends_paragraph {
            paragraphs.push(std::mem::take(&mut buf));
        }
    }
    if !buf.is_empty() {
        paragraphs.push(buf);
    }

    paragraphs.join("\n")
}

fn clean_chapter_title(raw: &str) -> String {
    let mut s = raw
        .replace("###", " ")
        .replace('|', " ")
        .replace("~~", " ")
        .replace("#~#", " ")
        .replace("%~%", " ")
        .replace('¶', " ");

    // Potong catatan kurung ganda terpotong di akhir judul seperti "((مع تكملة السب"
    if let Some(idx) = s.find("((") {
        if !s[idx..].contains("))") {
            s.truncate(idx);
        }
    }
    s = s
        .replace("((", " ")
        .replace("))", " ")
        .replace('[', " ")
        .replace(']', " ");

    // Hapus token markup & editorial OpenITI
    let tokens: Vec<&str> = s
        .split_whitespace()
        .filter(|tok| {
            let t = *tok;
            let upper = t.to_ascii_uppercase();
            !matches!(
                upper.as_str(),
                "CHECK" | "EDIT" | "TODO" | "BOOK_TITLE" | "PARATEXT" | "FOOTNOTE" | "HEADER"
            ) && !(t.starts_with("PageV") && t.contains('P'))
                && !(t.starts_with("ms") && t.len() > 2 && t[2..].chars().all(|c| c.is_ascii_digit()))
                && !t.starts_with('@')
        })
        .collect();
    let trim_chars: &[char] = &['*', '•', '·', '-', '–', '—', ':', '=', '/', ' ', '\t'];
    s = tokens.join(" ").trim_matches(trim_chars).to_string();

    if s.is_empty() || !has_readable_letters(&s) {
        return String::new();
    }

    // Petakan "تفسير سورة <N>" atau "Surat <N>" ke nama surah lengkap
    if let Some(rest) = s.strip_prefix("تفسير سورة ") {
        let num_str: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
        if let Ok(num) = num_str.parse::<usize>() {
            if (1..=114).contains(&num) {
                let tail = rest[num_str.len()..].trim();
                let surah = SURAH_NAMES[num - 1];
                return if tail.is_empty() {
                    format!("تفسير {surah}")
                } else {
                    format!("تفسير {surah} {tail}")
                };
            }
        }
    } else if let Some(rest) = s.strip_prefix("Surat ") {
        let num_str: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
        if let Ok(num) = num_str.parse::<usize>() {
            if (1..=114).contains(&num) {
                let tail = rest[num_str.len()..].trim();
                let surah = SURAH_NAMES[num - 1];
                return if tail.is_empty() {
                    format!("Surat {num} · {surah}")
                } else {
                    format!("Surat {num} · {surah} {tail}")
                };
            }
        }
    }

    s
}

fn infer_volumes_for_r2(chapters: Vec<crate::r2::R2Chapter>) -> Vec<(String, i32, i32, i32)> {
    let total_sheets = chapters.len();
    let has_explicit = chapters.iter().any(|c| c.volume.is_some());
    if has_explicit {
        return chapters
            .into_iter()
            .map(|c| (c.title, c.volume.unwrap_or(1).max(1), c.sheet, c.page))
            .collect();
    }

    let mut out = Vec::with_capacity(total_sheets);
    let mut current_vol = 1i32;
    let mut prev_page = -1i32;
    let mut resets = 0usize;

    for c in &chapters {
        if prev_page > 10 && c.page < prev_page - 5 {
            current_vol += 1;
            resets += 1;
        }
        prev_page = c.page;
        out.push((c.title.clone(), current_vol, c.sheet, c.page));
    }

    // Jika tidak ada reset nomor halaman cetak namun kitab tebal (>100 lembar), bagi logis per 60 lembar (juz)
    if resets == 0 && total_sheets > 100 {
        for item in &mut out {
            item.1 = 1 + (item.2 - 1).max(0) / 60;
        }
    }

    out
}

fn clean_and_dedupe_chapters(
    raw: Vec<(String, i32, i32, i32)>,
) -> (Vec<serde_json::Value>, Vec<serde_json::Value>) {
    struct Entry {
        title: String,
        volume: i32,
        start_sheet: i32,
        end_sheet: i32,
        page: i32,
    }
    struct VolStats {
        start_sheet: i32,
        end_sheet: i32,
        chapter_count: usize,
    }

    let mut merged: Vec<Entry> = Vec::new();
    for (title_raw, vol_raw, sheet, page) in raw {
        let vol = vol_raw.max(1);
        let cleaned = clean_chapter_title(&title_raw);
        let title = if cleaned.is_empty() {
            if let Some(last) = merged.last() {
                if last.volume == vol {
                    last.title.clone()
                } else {
                    format!("Pasal {sheet}")
                }
            } else {
                format!("Pasal {sheet}")
            }
        } else {
            cleaned
        };
        if let Some(last) = merged.last_mut() {
            if last.volume == vol && last.title == title {
                last.end_sheet = last.end_sheet.max(sheet);
                continue;
            }
        }
        merged.push(Entry {
            title,
            volume: vol,
            start_sheet: sheet,
            end_sheet: sheet,
            page,
        });
    }

    let mut vol_map: std::collections::BTreeMap<i32, VolStats> = std::collections::BTreeMap::new();
    for e in &merged {
        let st = vol_map.entry(e.volume).or_insert(VolStats {
            start_sheet: e.start_sheet,
            end_sheet: e.end_sheet,
            chapter_count: 0,
        });
        st.start_sheet = st.start_sheet.min(e.start_sheet);
        st.end_sheet = st.end_sheet.max(e.end_sheet);
        st.chapter_count += 1;
    }

    let volumes: Vec<serde_json::Value> = vol_map
        .into_iter()
        .map(|(vol, st)| {
            serde_json::json!({
                "volume": vol,
                "label": format!("Jilid {vol}"),
                "start_sheet": st.start_sheet,
                "end_sheet": st.end_sheet,
                "chapter_count": st.chapter_count,
            })
        })
        .collect();

    let chapters: Vec<serde_json::Value> = merged
        .into_iter()
        .map(|e| {
            serde_json::json!({
                "title": e.title,
                "volume": e.volume,
                "sheet": e.start_sheet,
                "end_sheet": e.end_sheet,
                "page": e.page,
            })
        })
        .collect();

    (volumes, chapters)
}

pub async fn get_book_sheets(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(slug): Path<String>,
    Query(query): Query<SheetsQuery>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let book = {
        let cat = state.catalog.read().await;
        let book = cat
            .books
            .iter()
            .find(|b| b.slug == slug)
            .cloned()
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?;
        require_book_access(&user, &book)?;
        book
    };

    let (last_sheet, is_bookmarked) = {
        let store = state.store.read().await;
        let act_sheet = store
            .reading_activities
            .iter()
            .filter(|a| a.user_id == user.id && a.book_id == book.id)
            .max_by_key(|a| a.updated_at)
            .map(|a| a.last_sheet);
        let col_opt = store
            .collections
            .iter()
            .find(|c| c.user_id == user.id && c.book_id == book.id);
        let s = act_sheet
            .or_else(|| col_opt.map(|c| c.last_page))
            .unwrap_or(1)
            .max(1);
        (s, col_opt.is_some())
    };

    let (mut sheets, total_sheets, current_sheet, volumes, chapters) = if crate::r2::is_r2_book(&book) {
        if let Some(base) = &state.config.r2_public_base_url {
            let req_sheet = query.sheet.unwrap_or(last_sheet).max(1);
            let (mut sheets, total, r2_chapters) =
                crate::r2::fetch_r2_pages_window(base, &book.slug, req_sheet)
                    .await
                    .map_err(|e| bad_req(format!("Gagal memuat lembaran kitab dari R2: {e}")))?;
            let with_vols = infer_volumes_for_r2(r2_chapters);
            let vol_by_sheet: std::collections::HashMap<i32, i32> = with_vols
                .iter()
                .map(|(_, vol, sheet, _)| (*sheet, *vol))
                .collect();
            for p in &mut sheets {
                if let Some(&v) = vol_by_sheet.get(&p.sheet_number) {
                    p.volume_number = v;
                }
            }
            let (volumes, chapters) = clean_and_dedupe_chapters(with_vols);
            let current = req_sheet.clamp(1, total.max(1));
            (sheets, total.max(1), current, volumes, chapters)
        } else {
            return Err(bad_req("Storage Cloudflare R2 belum dikonfigurasi."));
        }
    } else if let Some(pool) = &state.db_pool {
        let req_sheet = query.sheet.unwrap_or(last_sheet).max(1);
        let (sheets, total) = crate::db::fetch_book_pages_window(pool, &book.id, req_sheet, 20)
            .await
            .map_err(|e| bad_req(format!("Gagal memuat lembaran kitab: {e}")))?;
        let chapters_raw = crate::db::fetch_book_chapters(pool, &book.id)
            .await
            .unwrap_or_default();
        let (volumes, chapters) = clean_and_dedupe_chapters(chapters_raw);
        let current = req_sheet.clamp(1, total.max(1));
        (sheets, total.max(1), current, volumes, chapters)
    } else {
        let cat = state.catalog.read().await;
        let mut all_sheets: Vec<turats_core::models::BookPage> = cat
            .pages
            .iter()
            .filter(|p| p.book_id == book.id)
            .cloned()
            .collect();
        all_sheets.sort_by_key(|p| p.sheet_number);
        let total = all_sheets.len() as i32;
        let current = query.sheet.unwrap_or(last_sheet).clamp(1, total.max(1));
        let (volumes, chapters) = clean_and_dedupe_chapters(
            all_sheets
                .iter()
                .map(|p| (p.chapter_title.clone(), p.volume_number, p.sheet_number, p.page_number))
                .collect(),
        );
        let windowed = if all_sheets.len() > 25 {
            let half = 10usize;
            let pos = all_sheets
                .iter()
                .position(|p| p.sheet_number >= current)
                .unwrap_or(0);
            let max_start = all_sheets.len().saturating_sub(20);
            let start = pos.saturating_sub(half).min(max_start);
            all_sheets.into_iter().skip(start).take(20).collect()
        } else {
            all_sheets
        };
        (windowed, total.max(1), current, volumes, chapters)
    };

    let db_enrichments = if let Some(pool) = &state.db_pool {
        let nums: Vec<i32> = sheets.iter().map(|s| s.sheet_number).collect();
        crate::db::fetch_sheet_enrichments_pg(pool, &book.id, &nums)
            .await
            .unwrap_or_default()
    } else {
        std::collections::HashMap::new()
    };

    let mut sheet_values: Vec<serde_json::Value> = Vec::with_capacity(sheets.len());
    for p in &mut sheets {
        let cleaned = clean_chapter_title(&p.chapter_title);
        p.chapter_title = if cleaned.is_empty() {
            format!("Pasal {}", p.sheet_number)
        } else {
            cleaned
        };
        p.content_arabic_raw = sanitize_book_html(&p.content_arabic_raw);
        if !p.content_with_harakat_cached.is_empty() {
            p.content_with_harakat_cached = sanitize_book_html(&p.content_with_harakat_cached);
        }

        let mut db_has_harakat = false;
        let mut db_has_translation = false;
        if let Some((h, t)) = db_enrichments.get(&p.sheet_number) {
            if !h.trim().is_empty() {
                p.content_with_harakat_cached = sanitize_book_html(h);
                db_has_harakat = true;
            }
            if !t.trim().is_empty() {
                p.translation_id_cached = t.clone();
                db_has_translation = true;
            }
        }

        let mut val = serde_json::to_value(&*p).unwrap_or_else(|_| serde_json::json!({}));
        if let Some(obj) = val.as_object_mut() {
            obj.insert("db_has_harakat".into(), serde_json::Value::Bool(db_has_harakat));
            obj.insert("db_has_translation".into(), serde_json::Value::Bool(db_has_translation));
        }
        sheet_values.push(val);
    }

    Ok(Json(serde_json::json!({
        "book": book,
        "total_sheets": total_sheets,
        "current_sheet": current_sheet,
        "saved_sheet": last_sheet,
        "is_bookmarked": is_bookmarked,
        "sheets": sheet_values,
        "volumes": volumes,
        "chapters": chapters,
    })))
}

pub async fn translate_sheet(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path((slug, sheet)): Path<(String, i32)>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let book = {
        let cat = state.catalog.read().await;
        let book = cat
            .books
            .iter()
            .find(|b| b.slug == slug)
            .cloned()
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?;
        require_book_access(&user, &book)?;
        book
    };
    let page = if crate::r2::is_r2_book(&book) {
        let Some(base) = &state.config.r2_public_base_url else {
            return Err(bad_req("Storage Cloudflare R2 belum dikonfigurasi."));
        };
        crate::r2::fetch_r2_sheet(base, &book.slug, sheet)
            .await
            .map_err(|e| bad_req(format!("Gagal membaca lembar dari R2: {e}")))?
            .ok_or_else(|| not_found("Lembar tidak ditemukan."))?
    } else if let Some(pool) = &state.db_pool {
        crate::db::fetch_book_sheet(pool, &book.id, sheet)
            .await
            .map_err(|e| bad_req(format!("Gagal membaca lembar: {e}")))?
            .ok_or_else(|| not_found("Lembar tidak ditemukan."))?
    } else {
        let cat = state.catalog.read().await;
        cat.pages
            .iter()
            .find(|p| p.book_id == book.id && p.sheet_number == sheet)
            .cloned()
            .ok_or_else(|| not_found("Lembar tidak ditemukan."))?
    };

    if let Some(pool) = &state.db_pool {
        if let Ok(Some((_, db_trans))) =
            crate::db::fetch_single_enrichment_pg(pool, &book.id, sheet).await
        {
            if !db_trans.trim().is_empty() {
                return Ok(Json(serde_json::json!({
                    "sheet": sheet,
                    "translation_id": db_trans,
                    "source": "database",
                    "quota_remaining": 5000,
                })));
            }
        }
    }

    let is_super_admin = user.role == "super_admin";
    if user.tier != "pro" && !is_super_admin {
        return Err(forbidden(
            "Fitur Terjemah AI tersedia pada paket Pro AI. Seluruh kitab dan pembaca tetap 100% gratis.",
        ));
    }

    let limit = if is_super_admin { 5000 } else { 200 };
    if user.translate_quota_used >= limit {
        return Err(forbidden("Kuota terjemah AI telah mencapai batas harian Anda."));
    }

    let clean_raw = sanitize_book_html(&page.content_arabic_raw);
    let cfg = state.effective_config().await;
    let (translation_id, source) = match translate_arabic_page(
        &cfg,
        &book.title_latin,
        &clean_raw,
    )
    .await
    {
        Ok(Some(text)) => {
            if let Some(pool) = &state.db_pool {
                let _ = crate::db::upsert_sheet_enrichment_pg(
                    pool,
                    &book.id,
                    sheet,
                    None,
                    Some(&text),
                    "llm_cache",
                )
                .await;
            }
            (text, "llm")
        }
        _ => {
            if page.translation_id_cached.trim().is_empty() {
                return Err(ApiErr(
                    StatusCode::SERVICE_UNAVAILABLE,
                    "Terjemahan AI belum aktif karena API Key Gemini/OpenAI belum diisi. Super Admin dapat menambahkannya di /admin → Pengaturan Integrasi.".into(),
                ));
            }
            (page.translation_id_cached.clone(), "cache")
        }
    };

    let mut store = state.store.write().await;
    let u = store
        .users
        .iter_mut()
        .find(|u| u.id == user.id)
        .ok_or_else(|| unauth("Pengguna tidak ditemukan."))?;
    if u.translate_quota_used >= limit {
        return Err(forbidden("Kuota terjemah halaman telah mencapai batas paket Anda."));
    }
    u.translate_quota_used += 1;
    let remaining = (limit - u.translate_quota_used).max(0);
    state.persist_snapshot(&store);

    Ok(Json(serde_json::json!({
        "sheet": sheet,
        "translation_id": translation_id,
        "source": source,
        "quota_remaining": remaining,
    })))
}

pub async fn vocalize_sheet_harakat(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path((slug, sheet)): Path<(String, i32)>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let (book_id, is_r2) = {
        let cat = state.catalog.read().await;
        let book = cat
            .books
            .iter()
            .find(|b| b.slug == slug)
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?;
        require_book_access(&user, book)?;
        (book.id.clone(), crate::r2::is_r2_book(book))
    };
    let page = if is_r2 {
        let Some(base) = &state.config.r2_public_base_url else {
            return Err(bad_req("Storage Cloudflare R2 belum dikonfigurasi."));
        };
        crate::r2::fetch_r2_sheet(base, &slug, sheet)
            .await
            .map_err(|e| bad_req(format!("Gagal membaca lembar dari R2: {e}")))?
            .ok_or_else(|| not_found("Lembar tidak ditemukan."))?
    } else if let Some(pool) = &state.db_pool {
        crate::db::fetch_book_sheet(pool, &book_id, sheet)
            .await
            .map_err(|e| bad_req(format!("Gagal membaca lembar: {e}")))?
            .ok_or_else(|| not_found("Lembar tidak ditemukan."))?
    } else {
        let cat = state.catalog.read().await;
        cat.pages
            .iter()
            .find(|p| p.book_id == book_id && p.sheet_number == sheet)
            .cloned()
            .ok_or_else(|| not_found("Lembar tidak ditemukan."))?
    };

    if let Some(pool) = &state.db_pool {
        if let Ok(Some((db_harakat, _))) =
            crate::db::fetch_single_enrichment_pg(pool, &book_id, sheet).await
        {
            if !db_harakat.trim().is_empty() {
                return Ok(Json(serde_json::json!({
                    "sheet": sheet,
                    "content_with_harakat": sanitize_book_html(&db_harakat),
                    "source": "database",
                    "note": "Harakat tersimpan langsung di database Perpus Islam.",
                    "quota_remaining": 5000,
                })));
            }
        }
    }

    let is_super_admin = user.role == "super_admin";
    if user.tier != "pro" && !is_super_admin {
        return Err(forbidden(
            "Fitur Harakat AI tersedia pada paket Pro AI. Seluruh kitab dan pembaca tetap 100% gratis.",
        ));
    }

    let limit = if is_super_admin { 5000 } else { 200 };
    if user.translate_quota_used >= limit {
        return Err(forbidden("Kuota terjemah/harakat AI telah mencapai batas harian Anda."));
    }

    let clean_raw = sanitize_book_html(&page.content_arabic_raw);
    let clean_cached_harakat = if page.content_with_harakat_cached.trim().is_empty() {
        String::new()
    } else {
        sanitize_book_html(&page.content_with_harakat_cached)
    };
    let cfg = state.effective_config().await;
    let (content_with_harakat, source) =
        match vocalize_arabic_page(&cfg, &clean_raw).await {
            Ok(Some(text)) => {
                if let Some(pool) = &state.db_pool {
                    let _ = crate::db::upsert_sheet_enrichment_pg(
                        pool,
                        &book_id,
                        sheet,
                        Some(&text),
                        None,
                        "llm_cache",
                    )
                    .await;
                }
                (text, "llm")
            }
            _ => {
                if !clean_cached_harakat.trim().is_empty() {
                    (clean_cached_harakat, "cache")
                } else if page.has_harakat {
                    let remaining = (limit - user.translate_quota_used).max(0);
                    return Ok(Json(serde_json::json!({
                        "sheet": sheet,
                        "content_with_harakat": clean_raw,
                        "source": "already_vocalized",
                        "note": "Teks lembar ini sudah dilengkapi harakat asli.",
                        "quota_remaining": remaining,
                    })));
                } else {
                    return Err(ApiErr(
                        StatusCode::SERVICE_UNAVAILABLE,
                        "Pemberian harakat AI untuk kitab gundul memerlukan API Key Gemini/OpenAI. Super Admin dapat mengaktifkannya di /admin → Pengaturan Integrasi.".into(),
                    ));
                }
            }
        };

    let mut store = state.store.write().await;
    let u = store
        .users
        .iter_mut()
        .find(|u| u.id == user.id)
        .ok_or_else(|| unauth("Pengguna tidak ditemukan."))?;
    if u.translate_quota_used >= limit {
        return Err(forbidden("Kuota terjemah/harakat telah mencapai batas paket Anda."));
    }
    u.translate_quota_used += 1;
    let remaining = (limit - u.translate_quota_used).max(0);
    state.persist_snapshot(&store);

    Ok(Json(serde_json::json!({
        "sheet": sheet,
        "content_with_harakat": content_with_harakat,
        "source": source,
        "quota_remaining": remaining,
    })))
}

pub async fn map_book_chapters(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(slug): Path<String>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    if user.tier != "pro" && user.role != "super_admin" {
        return Err(forbidden("Pemetaan pasal otomatis tersedia untuk akun Pro."));
    }
    let (book_id, is_r2) = {
        let cat = state.catalog.read().await;
        cat.books
            .iter()
            .find(|b| b.slug == slug)
            .map(|b| (b.id.clone(), crate::r2::is_r2_book(b)))
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?
    };
    let (volumes, chapters) = if is_r2 {
        if let Some(base) = &state.config.r2_public_base_url {
            crate::r2::fetch_r2_meta(base, &slug)
                .await
                .map(|m| clean_and_dedupe_chapters(infer_volumes_for_r2(m.chapters)))
                .unwrap_or_default()
        } else {
            (Vec::new(), Vec::new())
        }
    } else if let Some(pool) = &state.db_pool {
        clean_and_dedupe_chapters(
            crate::db::fetch_book_chapters(pool, &book_id)
                .await
                .unwrap_or_default(),
        )
    } else {
        let cat = state.catalog.read().await;
        clean_and_dedupe_chapters(
            cat.pages
                .iter()
                .filter(|p| p.book_id == book_id)
                .map(|p| (p.chapter_title.clone(), p.volume_number, p.sheet_number, p.page_number))
                .collect(),
        )
    };
    Ok(Json(serde_json::json!({ "volumes": volumes, "chapters": chapters })))
}

#[derive(Debug, Deserialize)]
pub struct PdfQuery {
    pub download: Option<bool>,
}

pub async fn get_book_pdf_info(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(slug): Path<String>,
    Query(query): Query<PdfQuery>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let book = {
        let cat = state.catalog.read().await;
        let book = cat
            .books
            .iter()
            .find(|b| b.slug == slug)
            .cloned()
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?;
        require_book_access(&user, &book)?;
        book
    };
    let (pages, total_pages) = if crate::r2::is_r2_book(&book) {
        if let Some(base) = &state.config.r2_public_base_url {
            let (pages, total, _) = crate::r2::fetch_r2_pages_window(base, &book.slug, 1)
                .await
                .map_err(|e| bad_req(format!("Gagal membaca halaman PDF dari R2: {e}")))?;
            (pages, total.max(0) as usize)
        } else {
            (Vec::new(), book.total_digital_sheets.max(0) as usize)
        }
    } else if let Some(pool) = &state.db_pool {
        let (pages, total) = crate::db::fetch_book_pages_window(pool, &book.id, 1, 60)
            .await
            .map_err(|e| bad_req(format!("Gagal membaca halaman PDF: {e}")))?;
        (pages, total.max(0) as usize)
    } else {
        let cat = state.catalog.read().await;
        let pages: Vec<turats_core::models::BookPage> = cat
            .pages
            .iter()
            .filter(|p| p.book_id == book.id)
            .cloned()
            .collect();
        let total = pages.len();
        (pages, total)
    };

    if query.download.unwrap_or(false) {
        let mut store = state.store.write().await;
        if let Some(u) = store.users.iter_mut().find(|u| u.id == user.id) {
            u.download_quota_used += 1;
            state.persist_snapshot(&store);
        }
    }

    let (pdf_url, pdf_source) = (
        format!("/api/v1/books/{}/pdf", book.slug),
        if crate::r2::is_r2_book(&book) {
            "r2_generated"
        } else {
            "local_generated"
        },
    );

    Ok(Json(serde_json::json!({
        "book": book,
        "total_pages": total_pages,
        "pages": pages,
        "file_size_bytes": book.file_size_bytes,
        "pdf_url": pdf_url,
        "pdf_source": pdf_source,
    })))
}

pub async fn stream_book_pdf(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(slug): Path<String>,
    Query(query): Query<PdfQuery>,
) -> Result<Response, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let book = {
        let cat = state.catalog.read().await;
        let book = cat
            .books
            .iter()
            .find(|b| b.slug == slug)
            .cloned()
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?;
        require_book_access(&user, &book)?;
        book
    };
    let pages = if crate::r2::is_r2_book(&book) {
        if let Some(base) = &state.config.r2_public_base_url {
            let (pages, _, _) = crate::r2::fetch_r2_pages_window(base, &book.slug, 1)
                .await
                .map_err(|e| bad_req(format!("Gagal membuat PDF dari R2: {e}")))?;
            pages
        } else {
            return Err(bad_req("Storage Cloudflare R2 belum dikonfigurasi."));
        }
    } else if let Some(pool) = &state.db_pool {
        let (pages, _) = crate::db::fetch_book_pages_window(pool, &book.id, 1, 60)
            .await
            .map_err(|e| bad_req(format!("Gagal membuat PDF: {e}")))?;
        pages
    } else {
        let cat = state.catalog.read().await;
        cat.pages
            .iter()
            .filter(|p| p.book_id == book.id)
            .cloned()
            .collect()
    };

    let is_download = query.download.unwrap_or(false);
    if is_download {
        let mut store = state.store.write().await;
        if let Some(u) = store.users.iter_mut().find(|u| u.id == user.id) {
            u.download_quota_used += 1;
            state.persist_snapshot(&store);
        }
    }

    let page_refs: Vec<&turats_core::models::BookPage> = pages.iter().collect();
    let pdf_bytes = crate::pdf::generate_book_pdf(&book, &page_refs);
    let disp = if is_download {
        format!("attachment; filename=\"{}.pdf\"", book.slug)
    } else {
        format!("inline; filename=\"{}.pdf\"", book.slug)
    };

    Ok((
        StatusCode::OK,
        [
            (CONTENT_TYPE, HeaderValue::from_static("application/pdf")),
            (ACCEPT_RANGES, HeaderValue::from_static("bytes")),
            (
                CONTENT_DISPOSITION,
                HeaderValue::from_str(&disp)
                    .unwrap_or_else(|_| HeaderValue::from_static("inline")),
            ),
        ],
        pdf_bytes,
    )
        .into_response())
}

#[derive(Debug, Deserialize)]
pub struct HighlightsQuery {
    pub mode: Option<String>,
}

pub async fn list_highlights(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(slug): Path<String>,
    Query(query): Query<HighlightsQuery>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let book_id = {
        let cat = state.catalog.read().await;
        cat.books
            .iter()
            .find(|b| b.slug == slug)
            .map(|b| b.id.clone())
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?
    };
    let store = state.store.read().await;
    let items: Vec<&BookHighlight> = store
        .highlights
        .iter()
        .filter(|h| {
            h.user_id == user.id
                && h.book_id == book_id
                && query
                    .mode
                    .as_deref()
                    .map(|m| h.reader_mode == m)
                    .unwrap_or(true)
        })
        .collect();

    Ok(Json(serde_json::json!({ "highlights": items })))
}

#[derive(Debug, Deserialize)]
pub struct CreateHighlightInput {
    pub reader_mode: String,
    pub page_or_sheet_number: i32,
    pub color: String,
    pub selection_payload: serde_json::Value,
}

pub async fn create_highlight(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(slug): Path<String>,
    Json(input): Json<CreateHighlightInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let book_id = {
        let cat = state.catalog.read().await;
        let book = cat
            .books
            .iter()
            .find(|b| b.slug == slug)
            .ok_or_else(|| not_found("Kitab tidak ditemukan."))?;
        require_book_access(&user, book)?;
        book.id.clone()
    };

    if !matches!(input.reader_mode.as_str(), "text" | "pdf_makna") {
        return Err(bad_req("Mode reader Stabilo tidak valid."));
    }
    if !matches!(
        input.color.as_str(),
        "yellow" | "green" | "pink" | "blue" | "orange"
    ) {
        return Err(bad_req("Warna Stabilo tidak valid."));
    }

    let hl = BookHighlight {
        id: Uuid::new_v4(),
        user_id: user.id,
        book_id,
        reader_mode: input.reader_mode,
        page_or_sheet_number: input.page_or_sheet_number.max(1),
        color: input.color,
        selection_payload: input.selection_payload,
        created_at: Utc::now(),
    };

    let mut store = state.store.write().await;
    store.highlights.push(hl.clone());
    state.persist_snapshot(&store);

    Ok((StatusCode::CREATED, Json(serde_json::json!({ "highlight": hl }))))
}

pub async fn delete_highlight(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let mut store = state.store.write().await;
    let before = store.highlights.len();
    store
        .highlights
        .retain(|h| !(h.id == id && h.user_id == user.id));
    if store.highlights.len() == before {
        return Err(not_found("Sorotan Stabilo tidak ditemukan."));
    }
    state.persist_snapshot(&store);
    Ok(Json(serde_json::json!({ "deleted": true })))
}

pub async fn list_collections(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let books = {
        let cat = state.catalog.read().await;
        cat.books.clone()
    };
    let store = state.store.read().await;
    let items: Vec<serde_json::Value> = store
        .collections
        .iter()
        .filter(|c| c.user_id == user.id)
        .filter_map(|c| {
            books.iter().find(|b| b.id == c.book_id).map(|book| {
                serde_json::json!({
                    "collection": c,
                    "book": book,
                })
            })
        })
        .collect();
    Ok(Json(serde_json::json!({ "items": items })))
}

#[derive(Debug, Deserialize, Default)]
pub struct SaveCollectionBody {
    pub last_volume: Option<i32>,
    pub last_page: Option<i32>,
    pub last_sheet: Option<i32>,
}

pub async fn save_to_collection(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(book_id): Path<String>,
    body: Option<Json<SaveCollectionBody>>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let book_exists = {
        let cat = state.catalog.read().await;
        cat.books.iter().any(|b| b.id == book_id)
    };
    if !book_exists {
        return Err(not_found("Kitab tidak ditemukan."));
    }
    let payload = body.map(|b| b.0).unwrap_or_default();
    let has_position = payload.last_sheet.is_some() || payload.last_page.is_some();
    let vol = payload.last_volume.unwrap_or(1).max(1);
    let sheet = payload.last_sheet.or(payload.last_page).unwrap_or(1).max(1);
    let now = Utc::now();

    let mut store = state.store.write().await;
    let (final_vol, final_sheet) = if let Some(existing) = store
        .collections
        .iter_mut()
        .find(|c| c.user_id == user.id && c.book_id == book_id)
    {
        if payload.last_volume.is_some() {
            existing.last_volume = vol;
        }
        if has_position {
            existing.last_page = sheet;
        }
        (existing.last_volume.max(1), existing.last_page.max(1))
    } else {
        store.collections.push(BookmarkItem {
            id: Uuid::new_v4(),
            user_id: user.id,
            book_id: book_id.clone(),
            last_volume: vol,
            last_page: sheet,
            created_at: now,
        });
        (vol, sheet)
    };

    if has_position {
        let today = local_jakarta_date();
        if let Some(act) = store
            .reading_activities
            .iter_mut()
            .find(|a| a.user_id == user.id && a.book_id == book_id && a.activity_date == today)
        {
            act.last_volume = final_vol;
            act.last_page = final_sheet;
            act.last_sheet = final_sheet;
            act.updated_at = now;
        } else {
            store.reading_activities.push(ReadingActivity {
                id: Uuid::new_v4(),
                user_id: user.id,
                book_id,
                activity_date: today,
                duration_seconds: 0,
                last_volume: final_vol,
                last_page: final_sheet,
                last_sheet: final_sheet,
                updated_at: now,
            });
        }
    }

    state.persist_snapshot(&store);
    Ok(Json(serde_json::json!({
        "saved": true,
        "last_volume": final_vol,
        "last_page": final_sheet,
        "last_sheet": final_sheet,
    })))
}

pub async fn remove_from_collection(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(book_id): Path<String>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let mut store = state.store.write().await;
    store
        .collections
        .retain(|c| !(c.user_id == user.id && c.book_id == book_id));
    state.persist_snapshot(&store);
    Ok(Json(serde_json::json!({ "saved": false })))
}

#[derive(Debug, Deserialize)]
pub struct HeartbeatInput {
    pub book_id: String,
    pub delta_seconds: i32,
    pub volume: Option<i32>,
    pub page: Option<i32>,
    pub sheet: Option<i32>,
}

pub async fn reading_heartbeat(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(input): Json<HeartbeatInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let book_exists = {
        let cat = state.catalog.read().await;
        cat.books.iter().any(|b| b.id == input.book_id)
    };
    if !book_exists {
        return Err(not_found("Kitab tidak ditemukan."));
    }
    let today = local_jakarta_date();
    let delta = input.delta_seconds.clamp(0, 600);
    let now = Utc::now();

    let mut store = state.store.write().await;
    if let Some(act) = store
        .reading_activities
        .iter_mut()
        .find(|a| a.user_id == user.id && a.book_id == input.book_id && a.activity_date == today)
    {
        act.duration_seconds += delta;
        if let Some(v) = input.volume {
            act.last_volume = v.max(1);
        }
        if let Some(p) = input.page {
            act.last_page = p.max(1);
        }
        if let Some(s) = input.sheet {
            act.last_sheet = s.max(1);
        }
        act.updated_at = now;
    } else {
        store.reading_activities.push(ReadingActivity {
            id: Uuid::new_v4(),
            user_id: user.id,
            book_id: input.book_id,
            activity_date: today,
            duration_seconds: delta,
            last_volume: input.volume.unwrap_or(1).max(1),
            last_page: input.page.unwrap_or(1).max(1),
            last_sheet: input.sheet.unwrap_or(1).max(1),
            updated_at: now,
        });
    }

    let today_seconds: i32 = store
        .reading_activities
        .iter()
        .filter(|a| a.user_id == user.id && a.activity_date == today)
        .map(|a| a.duration_seconds)
        .sum();
    state.persist_snapshot(&store);

    Ok(Json(serde_json::json!({
        "today_seconds": today_seconds,
        "activity_date": today,
    })))
}

// ============================================================================
// F07: Auth, Profile, Preferences & Reading Activity
// ============================================================================

#[derive(Debug, Deserialize)]
pub struct RegisterInput {
    pub name: String,
    pub email: String,
    pub password: String,
    pub promoter_code: Option<String>,
}

pub async fn register(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(input): Json<RegisterInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let name = input.name.trim();
    let email = input.email.trim().to_lowercase();
    if name.len() < 2 {
        return Err(bad_req("Nama minimal 2 karakter."));
    }
    if !email.contains('@') || !email.contains('.') {
        return Err(bad_req("Format email tidak valid."));
    }
    if input.password.len() < 6 {
        return Err(bad_req("Kata sandi minimal 6 karakter."));
    }

    let ip_key = format!("reg:{}", client_ip_hash(&headers));
    {
        let mut store = state.store.write().await;
        enforce_rate_limit(
            &mut store.rate_limits,
            ip_key,
            5,
            Duration::hours(24),
            "Batas pendaftaran harian dari perangkat ini tercapai. Coba lagi besok.",
        )?;
        if store.users.iter().any(|u| u.email.to_lowercase() == email) {
            return Err(bad_req("Email sudah terdaftar."));
        }
    }

    let salt = SaltString::generate(&mut OsRng);
    let password_hash = Argon2::default()
        .hash_password(input.password.as_bytes(), &salt)
        .map_err(|_| bad_req("Gagal memproses kata sandi."))?
        .to_string();

    let mut store = state.store.write().await;
    if store.users.iter().any(|u| u.email.to_lowercase() == email) {
        return Err(bad_req("Email sudah terdaftar."));
    }

    let uid = Uuid::new_v4();
    let user = User {
        id: uid,
        name: name.to_string(),
        email,
        password_hash,
        google_id: None,
        locale: "id".to_string(),
        role: "user".to_string(),
        tier: "free".to_string(),
        pro_activated_at: None,
        ai_daily_used: 0,
        ai_daily_reset_date: local_jakarta_date(),
        ai_balance_credits: 0,
        translate_quota_used: 0,
        download_quota_used: 0,
        promoter_code: input.promoter_code.filter(|s| !s.trim().is_empty()),
        created_at: Utc::now(),
    };

    let raw_token = format!("{}-{}", Uuid::new_v4(), Uuid::new_v4());
    store.sessions.push(SessionRecord {
        token_hash: hash_token(&raw_token),
        user_id: uid,
        expires_at: Utc::now() + Duration::days(30),
    });
    store
        .preferences
        .insert(uid, UserReadingPreference::default_for(uid));
    store.users.push(user.clone());
    state.persist_snapshot(&store);

    let mut resp = (
        StatusCode::CREATED,
        Json(serde_json::json!({
            "token": raw_token,
            "user": PublicUser::from(&user),
        })),
    )
        .into_response();
    resp.headers_mut().insert(
        SET_COOKIE,
        session_cookie_header(&raw_token, state.config.session_cookie_secure),
    );
    Ok(resp)
}

#[derive(Debug, Deserialize)]
pub struct LoginInput {
    pub email: String,
    pub password: String,
}

pub async fn login(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(input): Json<LoginInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let email = input.email.trim().to_lowercase();
    let login_key = format!("login:{}:{}", client_ip_hash(&headers), hash_token(&email));
    let mut store = state.store.write().await;
    enforce_rate_limit(
        &mut store.rate_limits,
        login_key,
        10,
        Duration::minutes(15),
        "Terlalu banyak percobaan masuk. Tunggu beberapa menit sebelum mencoba lagi.",
    )?;

    let user = store
        .users
        .iter()
        .find(|u| u.email.to_lowercase() == email)
        .cloned()
        .ok_or_else(|| unauth("Email atau kata sandi salah."))?;

    let parsed = PasswordHash::new(&user.password_hash)
        .map_err(|_| unauth("Email atau kata sandi salah."))?;
    Argon2::default()
        .verify_password(input.password.as_bytes(), &parsed)
        .map_err(|_| unauth("Email atau kata sandi salah."))?;

    let raw_token = format!("{}-{}", Uuid::new_v4(), Uuid::new_v4());
    store.sessions.push(SessionRecord {
        token_hash: hash_token(&raw_token),
        user_id: user.id,
        expires_at: Utc::now() + Duration::days(30),
    });
    state.persist_snapshot(&store);

    let mut resp = Json(serde_json::json!({
        "token": raw_token,
        "user": PublicUser::from(&user),
    }))
    .into_response();
    resp.headers_mut().insert(
        SET_COOKIE,
        session_cookie_header(&raw_token, state.config.session_cookie_secure),
    );
    Ok(resp)
}

pub async fn logout(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if let Some(raw_token) = extract_bearer_or_cookie(&headers) {
        let th = hash_token(&raw_token);
        let mut store = state.store.write().await;
        store.sessions.retain(|s| s.token_hash != th);
        state.persist_snapshot(&store);
    }
    let mut resp = Json(serde_json::json!({ "ok": true })).into_response();
    resp.headers_mut().insert(
        SET_COOKIE,
        HeaderValue::from_static("turats_session=; Path=/; HttpOnly; Max-Age=0"),
    );
    resp
}

pub async fn logout_all(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let mut store = state.store.write().await;
    store.sessions.retain(|s| s.user_id != user.id);
    state.persist_snapshot(&store);

    let mut resp = Json(serde_json::json!({ "ok": true })).into_response();
    resp.headers_mut().insert(
        SET_COOKIE,
        HeaderValue::from_static("turats_session=; Path=/; HttpOnly; Max-Age=0"),
    );
    Ok(resp)
}

#[derive(Debug, Deserialize)]
pub struct ForgotInput {
    pub email: String,
}

pub async fn forgot_password(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(input): Json<ForgotInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let email = input.email.trim().to_lowercase();
    let rl_key = format!("forgot:{}:{}", client_ip_hash(&headers), hash_token(&email));
    let raw_reset_token = format!("{}-{}", Uuid::new_v4(), Uuid::new_v4());

    let target_user = {
        let mut store = state.store.write().await;
        enforce_rate_limit(
            &mut store.rate_limits,
            rl_key,
            3,
            Duration::hours(1),
            "Terlalu banyak permintaan atur ulang sandi. Tunggu 1 jam sebelum mencoba lagi.",
        )?;
        let maybe_uid = store
            .users
            .iter()
            .find(|u| u.email.to_lowercase() == email)
            .map(|u| (u.id, u.name.clone(), u.email.clone()));
        if let Some((uid, name, addr)) = maybe_uid {
            store.password_reset_tokens.push(PasswordResetRecord {
                token_hash: hash_token(&raw_reset_token),
                user_id: uid,
                expires_at: Utc::now() + Duration::minutes(30),
                used_at: None,
            });
            state.persist_snapshot(&store);
            Some((name, addr))
        } else {
            None
        }
    };

    if let Some((name, addr)) = target_user {
        let reset_url = format!("{}/profil?reset={}", state.config.app_base_url, raw_reset_token);
        let html = format!(
            "<p>Assalamu'alaikum {},</p><p>Silakan klik tautan berikut untuk mengatur ulang kata sandi Anda (berlaku 30 menit):</p><p><a href=\"{}\">Atur ulang kata sandi</a></p>",
            name, reset_url
        );
        let _ = send_transactional_email(
            &state.config,
            &addr,
            "Atur ulang kata sandi Perpus Islam",
            &html,
        )
        .await;
    }

    Ok(Json(serde_json::json!({
        "ok": true,
        "message": "Jika email terdaftar, tautan atur ulang kata sandi telah dikirim."
    })))
}

#[derive(Debug, Deserialize)]
pub struct ResetPasswordInput {
    pub token: String,
    pub new_password: String,
}

pub async fn reset_password(
    State(state): State<Arc<AppState>>,
    Json(input): Json<ResetPasswordInput>,
) -> Result<impl IntoResponse, ApiErr> {
    if input.new_password.len() < 6 {
        return Err(bad_req("Kata sandi baru minimal 6 karakter."));
    }
    let th = hash_token(input.token.trim());
    let salt = SaltString::generate(&mut OsRng);
    let new_hash = Argon2::default()
        .hash_password(input.new_password.as_bytes(), &salt)
        .map_err(|_| bad_req("Gagal memproses kata sandi."))?
        .to_string();

    let mut store = state.store.write().await;
    let now = Utc::now();
    let uid = {
        let rec = store
            .password_reset_tokens
            .iter_mut()
            .find(|t| t.token_hash == th && t.used_at.is_none() && t.expires_at > now)
            .ok_or_else(|| bad_req("Token atur ulang sandi tidak valid atau sudah kedaluwarsa."))?;
        rec.used_at = Some(now);
        rec.user_id
    };

    if let Some(u) = store.users.iter_mut().find(|u| u.id == uid) {
        u.password_hash = new_hash;
    }
    // Cabut seluruh sesi lama setelah kata sandi berubah
    store.sessions.retain(|s| s.user_id != uid);
    state.persist_snapshot(&store);

    Ok(Json(serde_json::json!({ "ok": true })))
}

#[derive(Debug, Deserialize)]
pub struct GoogleStartQuery {
    pub redirect_mode: Option<String>,
}

pub async fn google_oauth_start(
    State(state): State<Arc<AppState>>,
    Query(query): Query<GoogleStartQuery>,
) -> Result<impl IntoResponse, ApiErr> {
    if !state.config.google_oauth_configured() {
        return Err(ApiErr(
            StatusCode::SERVICE_UNAVAILABLE,
            "Google OAuth belum dikonfigurasi. Isi GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET di .env.local."
                .to_string(),
        ));
    }

    let oauth_state = Uuid::new_v4().to_string();
    let mode = if query.redirect_mode.as_deref() == Some("app") {
        "app"
    } else {
        "web"
    };
    {
        let mut store = state.store.write().await;
        store.oauth_states.push(OAuthStateRecord {
            state: oauth_state.clone(),
            redirect_mode: mode.to_string(),
            expires_at: Utc::now() + Duration::minutes(10),
        });
    }

    let url = build_google_auth_url(&state.config, &oauth_state)
        .map_err(|e| bad_req(format!("Gagal membangun URL Google OAuth: {e}")))?;

    Ok(axum::response::Redirect::temporary(&url))
}

#[derive(Debug, Deserialize)]
pub struct GoogleCallbackQuery {
    pub code: String,
    pub state: String,
}

pub async fn google_oauth_callback(
    State(state): State<Arc<AppState>>,
    Query(query): Query<GoogleCallbackQuery>,
) -> Result<impl IntoResponse, ApiErr> {
    let now = Utc::now();
    let mode = {
        let mut store = state.store.write().await;
        let idx = store
            .oauth_states
            .iter()
            .position(|o| o.state == query.state && o.expires_at > now)
            .ok_or_else(|| bad_req("State OAuth tidak valid atau kedaluwarsa."))?;
        let rec = store.oauth_states.remove(idx);
        rec.redirect_mode
    };

    let info = exchange_google_code(&state.config, &query.code)
        .await
        .map_err(|_| unauth("Gagal memverifikasi akun Google."))?;

    let email = info.email.trim().to_lowercase();
    let display_name = info
        .name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Pembaca Google".to_string());

    let mut store = state.store.write().await;
    let uid = if let Some(existing) = store
        .users
        .iter_mut()
        .find(|u| u.google_id.as_deref() == Some(&info.sub) || u.email.to_lowercase() == email)
    {
        if existing.google_id.is_none() {
            existing.google_id = Some(info.sub);
        }
        existing.id
    } else {
        let new_id = Uuid::new_v4();
        store.users.push(User {
            id: new_id,
            name: display_name,
            email,
            password_hash: String::new(),
            google_id: Some(info.sub),
            locale: "id".to_string(),
            role: "user".to_string(),
            tier: "free".to_string(),
            pro_activated_at: None,
            ai_daily_used: 0,
            ai_daily_reset_date: local_jakarta_date(),
            ai_balance_credits: 0,
            translate_quota_used: 0,
            download_quota_used: 0,
            promoter_code: None,
            created_at: now,
        });
        store
            .preferences
            .insert(new_id, UserReadingPreference::default_for(new_id));
        new_id
    };

    let raw_token = format!("{}-{}", Uuid::new_v4(), Uuid::new_v4());
    store.sessions.push(SessionRecord {
        token_hash: hash_token(&raw_token),
        user_id: uid,
        expires_at: now + Duration::days(30),
    });
    state.persist_snapshot(&store);

    let target = if mode == "app" {
        format!("turats://auth?token={raw_token}")
    } else {
        format!("{}/profil", state.config.app_base_url)
    };
    let mut resp = axum::response::Redirect::temporary(&target).into_response();
    resp.headers_mut().insert(
        SET_COOKIE,
        session_cookie_header(&raw_token, state.config.session_cookie_secure),
    );
    Ok(resp)
}

pub async fn delete_me(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let mut store = state.store.write().await;

    store.users.retain(|u| u.id != user.id);
    store.sessions.retain(|s| s.user_id != user.id);
    store.password_reset_tokens.retain(|t| t.user_id != user.id);
    store.preferences.remove(&user.id);
    store.highlights.retain(|h| h.user_id != user.id);
    store.collections.retain(|c| c.user_id != user.id);
    store.reading_activities.retain(|a| a.user_id != user.id);
    store.ai_conversations.retain(|c| c.user_id != user.id);
    store.ai_messages.retain(|m| m.user_id != user.id);
    store.orders.retain(|o| o.user_id != user.id);
    state.persist_snapshot(&store);

    let mut resp = Json(serde_json::json!({ "deleted": true })).into_response();
    resp.headers_mut().insert(
        SET_COOKIE,
        HeaderValue::from_static("turats_session=; Path=/; HttpOnly; Max-Age=0"),
    );
    Ok(resp)
}

pub async fn get_me(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    Ok(Json(serde_json::json!({ "user": PublicUser::from(&user) })))
}

#[derive(Debug, Deserialize)]
pub struct PatchMeInput {
    pub name: Option<String>,
    pub locale: Option<String>,
    pub new_password: Option<String>,
}

pub async fn patch_me(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(input): Json<PatchMeInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let mut store = state.store.write().await;
    let u = store
        .users
        .iter_mut()
        .find(|u| u.id == user.id)
        .ok_or_else(|| unauth("Pengguna tidak ditemukan."))?;

    if let Some(n) = input.name {
        let trimmed = n.trim();
        if trimmed.len() >= 2 {
            u.name = trimmed.to_string();
        }
    }
    if let Some(loc) = input.locale {
        if matches!(loc.as_str(), "id" | "ar" | "en") {
            u.locale = loc;
        }
    }
    if let Some(pw) = input.new_password {
        if pw.len() < 6 {
            return Err(bad_req("Kata sandi baru minimal 6 karakter."));
        }
        let salt = SaltString::generate(&mut OsRng);
        u.password_hash = Argon2::default()
            .hash_password(pw.as_bytes(), &salt)
            .map_err(|_| bad_req("Gagal memproses kata sandi."))?
            .to_string();
    }
    let updated = PublicUser::from(&*u);
    state.persist_snapshot(&store);
    Ok(Json(serde_json::json!({ "user": updated })))
}

pub async fn get_preferences(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let store = state.store.read().await;
    let pref = store
        .preferences
        .get(&user.id)
        .cloned()
        .unwrap_or_else(|| UserReadingPreference::default_for(user.id));
    Ok(Json(serde_json::json!({ "preferences": pref })))
}

#[derive(Debug, Deserialize)]
pub struct UpdatePrefInput {
    pub pdf_night_mode: Option<bool>,
    pub catalog_columns: Option<i16>,
    pub arabic_font_family: Option<String>,
    pub arabic_font_scale_pct: Option<i16>,
    pub prefer_harakat: Option<bool>,
    pub reset: Option<bool>,
}

pub async fn put_preferences(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(input): Json<UpdatePrefInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let mut store = state.store.write().await;
    let pref = if input.reset.unwrap_or(false) {
        UserReadingPreference::default_for(user.id)
    } else {
        let mut current = store
            .preferences
            .get(&user.id)
            .cloned()
            .unwrap_or_else(|| UserReadingPreference::default_for(user.id));
        if let Some(v) = input.pdf_night_mode {
            current.pdf_night_mode = v;
        }
        if let Some(cols) = input.catalog_columns {
            if cols == 2 || cols == 3 {
                current.catalog_columns = cols;
            }
        }
        if let Some(font) = input.arabic_font_family {
            if matches!(font.as_str(), "uthmanic" | "naskh" | "amiri" | "scheherazade") {
                current.arabic_font_family = font;
            }
        }
        if let Some(scale) = input.arabic_font_scale_pct {
            current.arabic_font_scale_pct = scale.clamp(70, 200);
        }
        if let Some(harakat) = input.prefer_harakat {
            current.prefer_harakat = harakat;
        }
        current.updated_at = Utc::now();
        current
    };

    store.preferences.insert(user.id, pref.clone());
    state.persist_snapshot(&store);
    Ok(Json(serde_json::json!({ "preferences": pref })))
}

pub async fn get_my_activity(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let today = local_jakarta_date();
    let store = state.store.read().await;

    let user_acts: Vec<&ReadingActivity> = store
        .reading_activities
        .iter()
        .filter(|a| a.user_id == user.id)
        .collect();

    let mut days_14 = Vec::with_capacity(14);
    for offset in (0..14).rev() {
        let date = today - Duration::days(offset);
        let secs: i32 = user_acts
            .iter()
            .filter(|a| a.activity_date == date)
            .map(|a| a.duration_seconds)
            .sum();
        days_14.push(serde_json::json!({
            "date": date,
            "minutes": (secs as f64 / 60.0).ceil() as i32,
            "seconds": secs,
        }));
    }

    let mut distinct_books: Vec<&str> = user_acts.iter().map(|a| a.book_id.as_str()).collect();
    distinct_books.sort_unstable();
    distinct_books.dedup();

    let total_seconds: i32 = user_acts.iter().map(|a| a.duration_seconds).sum();
    let total_minutes = (total_seconds as f64 / 60.0).ceil() as i32;

    let mut streak = 0i32;
    for offset in 0..365 {
        let d = today - Duration::days(offset);
        let active = user_acts
            .iter()
            .any(|a| a.activity_date == d && a.duration_seconds > 0);
        if active {
            streak += 1;
        } else if offset == 0 {
            continue;
        } else {
            break;
        }
    }

    let download_limit = 9999;
    Ok(Json(serde_json::json!({
        "days_14": days_14,
        "books_read": distinct_books.len(),
        "total_minutes": total_minutes,
        "streak_days": streak,
        "download_quota": {
            "used": user.download_quota_used,
            "limit": download_limit,
            "remaining": (download_limit - user.download_quota_used).max(0),
        }
    })))
}

pub async fn clear_reading_history(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let mut store = state.store.write().await;
    store.reading_activities.retain(|a| a.user_id != user.id);
    state.persist_snapshot(&store);
    Ok(Json(serde_json::json!({ "cleared": true })))
}

// ============================================================================
// F08 & Bantuan: Checkout Pro (Demo Sandbox) & FAQ Assistant
// ============================================================================

#[derive(Debug, Deserialize)]
pub struct CheckoutInput {
    pub customer_name: String,
    pub customer_email: String,
    pub phone_country: Option<String>,
    pub phone: String,
    pub payment_method: String,
    pub plan: Option<String>,
    pub idempotency_key: Option<String>,
}

pub async fn checkout_pro(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(input): Json<CheckoutInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    if input.customer_name.trim().len() < 2 || input.phone.trim().len() < 6 {
        return Err(bad_req("Lengkapi nama dan nomor HP/WhatsApp."));
    }
    if !matches!(input.payment_method.as_str(), "qris" | "va") {
        return Err(bad_req("Pilih metode pembayaran qris atau va."));
    }
    let plan = input.plan.as_deref().unwrap_or("monthly");
    let (order_type, amount_minor) = if plan == "annual" {
        ("pro_ai_annual", 249_000i64)
    } else {
        ("pro_ai_monthly", 29_000i64)
    };
    let idem = input
        .idempotency_key
        .unwrap_or_else(|| Uuid::new_v4().to_string());

    let cfg = state.effective_config().await;
    let mut store = state.store.write().await;
    if let Some(existing) = store.orders.iter().find(|o| o.idempotency_key == idem).cloned() {
        let updated_user = store
            .users
            .iter()
            .find(|u| u.id == user.id)
            .map(PublicUser::from);
        return Ok(Json(serde_json::json!({
            "order": existing,
            "user": updated_user,
        })));
    }

    let now = Utc::now();
    let is_sandbox = cfg.payment_provider == "sandbox";
    let order = OrderPayment {
        id: Uuid::new_v4(),
        user_id: user.id,
        order_type: order_type.to_string(),
        amount_minor,
        currency: "IDR".to_string(),
        customer_name: input.customer_name.trim().to_string(),
        customer_email: input.customer_email.trim().to_string(),
        customer_phone_country: input.phone_country.unwrap_or_else(|| "+62".to_string()),
        customer_phone: input.phone.trim().to_string(),
        payment_method: input.payment_method,
        idempotency_key: idem,
        status: if is_sandbox { "paid".to_string() } else { "pending".to_string() },
        paid_at: if is_sandbox { Some(now) } else { None },
        created_at: now,
    };

    if is_sandbox {
        if let Some(u) = store.users.iter_mut().find(|u| u.id == user.id) {
            u.tier = "pro".to_string();
            u.pro_activated_at = Some(now);
        }
    }
    store.orders.push(order.clone());
    let updated_user = store
        .users
        .iter()
        .find(|u| u.id == user.id)
        .map(PublicUser::from);
    state.persist_snapshot(&store);

    Ok(Json(serde_json::json!({
        "order": order,
        "user": updated_user,
        "note": if is_sandbox {
            "Aktivasi Paket Pro AI sandbox berhasil. Fitur Tanya AI, Terjemah AI, Harakat AI, dan Pemetaan Pasal AI kini aktif."
        } else {
            "Tagihan dibuat. Paket Pro AI aktif otomatis setelah webhook pembayaran terverifikasi."
        },
    })))
}

#[derive(Debug, Deserialize)]
pub struct PaymentWebhookInput {
    pub provider: Option<String>,
    pub event_id: Option<String>,
    pub order_id: String,
    pub status_code: Option<String>,
    pub gross_amount: Option<String>,
    pub transaction_status: Option<String>,
    pub signature_key: Option<String>,
}

pub async fn payment_webhook(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(input): Json<PaymentWebhookInput>,
) -> Result<impl IntoResponse, ApiErr> {
    let provider = input
        .provider
        .as_deref()
        .unwrap_or("midtrans")
        .to_lowercase();

    if provider == "xendit" {
        let expected = state
            .config
            .xendit_webhook_token
            .as_deref()
            .ok_or_else(|| unauth("Token webhook Xendit belum dikonfigurasi."))?;
        let provided = headers
            .get("x-callback-token")
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| unauth("Header x-callback-token tidak ditemukan."))?;
        if !verify_xendit_token(expected, provided) {
            return Err(unauth("Token webhook Xendit tidak valid."));
        }
    } else {
        let server_key = state
            .config
            .midtrans_server_key
            .as_deref()
            .ok_or_else(|| unauth("Server key Midtrans belum dikonfigurasi."))?;
        let status_code = input.status_code.as_deref().unwrap_or("");
        let gross_amount = input.gross_amount.as_deref().unwrap_or("");
        let sig = input
            .signature_key
            .as_deref()
            .ok_or_else(|| unauth("Signature webhook Midtrans tidak ditemukan."))?;
        if !verify_midtrans_signature(&input.order_id, status_code, gross_amount, server_key, sig) {
            return Err(unauth("Signature webhook Midtrans tidak valid."));
        }
    }

    let event_id = input
        .event_id
        .clone()
        .unwrap_or_else(|| format!("{}:{}", input.order_id, input.transaction_status.as_deref().unwrap_or("settlement")));

    let receipt_target: Option<(String, String)>;
    {
        let mut store = state.store.write().await;
        if store
            .processed_webhooks
            .iter()
            .any(|w| w.provider == provider && w.event_id == event_id)
        {
            return Ok(Json(serde_json::json!({
                "received": true,
                "idempotent": true,
            })));
        }

        let order_uuid = Uuid::parse_str(input.order_id.trim())
            .map_err(|_| bad_req("Format order_id tidak valid."))?;
        let now = Utc::now();
        let tx_status = input
            .transaction_status
            .as_deref()
            .unwrap_or("settlement")
            .to_lowercase();
        let settled = matches!(tx_status.as_str(), "settlement" | "capture" | "paid");

        let user_id = {
            let order = store
                .orders
                .iter_mut()
                .find(|o| o.id == order_uuid)
                .ok_or_else(|| not_found("Pesanan tidak ditemukan."))?;
            if settled && order.status != "paid" {
                order.status = "paid".to_string();
                order.paid_at = Some(now);
            }
            order.user_id
        };

        receipt_target = if settled {
            store.users.iter_mut().find(|u| u.id == user_id).map(|u| {
                u.tier = "pro".to_string();
                u.pro_activated_at = Some(now);
                (u.name.clone(), u.email.clone())
            })
        } else {
            None
        };

        store.processed_webhooks.push(ProcessedWebhookRecord {
            provider,
            event_id,
            processed_at: now,
        });
        state.persist_snapshot(&store);
    }

    if let Some((name, email)) = receipt_target {
        let html = format!(
            "<p>Assalamu'alaikum {},</p><p>Paket Pro AI Perpus Islam Anda telah aktif. Fitur Tanya AI, Terjemah AI, Harakat AI, dan Pemetaan Pasal AI kini siap digunakan.</p>",
            name
        );
        let _ = send_transactional_email(
            &state.config,
            &email,
            "Aktivasi Paket Pro AI Perpus Islam Berhasil",
            &html,
        )
        .await;
    }

    Ok(Json(serde_json::json!({
        "received": true,
        "idempotent": false,
    })))
}

pub async fn get_payment_status(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, ApiErr> {
    let user = require_user(&state, &headers).await?;
    let store = state.store.read().await;
    let order = store
        .orders
        .iter()
        .find(|o| o.id == id && o.user_id == user.id)
        .ok_or_else(|| not_found("Pesanan tidak ditemukan."))?;
    Ok(Json(serde_json::json!({ "order": order })))
}

pub async fn list_help_faq(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    Json(serde_json::json!({ "categories": state.faqs }))
}

#[derive(Debug, Deserialize)]
pub struct HelpAskInput {
    pub question: String,
}

pub async fn ask_help_assistant(
    State(state): State<Arc<AppState>>,
    Json(input): Json<HelpAskInput>,
) -> impl IntoResponse {
    let q = input.question.trim().to_lowercase();
    let matched = state
        .faqs
        .iter()
        .flat_map(|c| c.items.iter())
        .find(|item| {
            let iq = item.question.to_lowercase();
            q.split_whitespace()
                .filter(|w| w.len() >= 4)
                .any(|w| iq.contains(w) || item.answer.to_lowercase().contains(w))
        });

    let answer = match matched {
        Some(faq) => faq.answer.clone(),
        None => "Anda dapat menjelajahi katalog menurut Fan Ilmu atau Pengarang, mencari potongan teks Arab lewat Pencarian Ibarat, membaca teks digital atau PDF Makna dengan Stabilo 5 warna, dan bertanya ke Tanya AI dengan menyebut nama kitab tujuan.".to_string(),
    };

    Json(serde_json::json!({ "answer": answer }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clean_chapter_title_sanitizes_openiti_artifacts_and_surahs() {
        assert_eq!(clean_chapter_title("CHECK [الجزء 1]"), "الجزء 1");
        assert_eq!(
            clean_chapter_title("[المجموع شرح المهذب ((مع تكملة السب"),
            "المجموع شرح المهذب"
        );
        assert_eq!(
            clean_chapter_title("* باب في نسب الشافعي"),
            "باب في نسب الشافعي"
        );
        assert_eq!(clean_chapter_title("• أقسام المياه"), "أقسام المياه");
        assert_eq!(
            clean_chapter_title("تفسير سورة 1"),
            "تفسير سورة الفاتحة (Al-Fatihah)"
        );
        assert_eq!(clean_chapter_title("1-"), "");
    }

    #[test]
    fn clean_and_dedupe_chapters_inherits_stub_titles_in_same_volume() {
        let (vols, chs) = clean_and_dedupe_chapters(vec![
            ("مقدمة".to_string(), 1, 1, 1),
            ("1-".to_string(), 1, 2, 2),
            ("CHECK [فصل في الطهارة]".to_string(), 1, 3, 3),
        ]);
        assert_eq!(vols.len(), 1);
        assert_eq!(chs.len(), 2);
        assert_eq!(chs[0]["title"], "مقدمة");
        assert_eq!(chs[0]["end_sheet"], 2);
        assert_eq!(chs[1]["title"], "فصل في الطهارة");
    }

    #[test]
    fn sanitize_book_html_strips_shamela_tags_and_dots() {
        let raw = "<div dir=\"rtl\" id=\"book-container\">\n<span class=\"matn\">بسم الله الرحمن الرحيم\n</span><span class=\"matn-hr\">\u{00a0}</span>وها أنا أشرع\n<span class=\"matn\">. . . . . . .\n. . . .\n</span><span class=\"matn-hr\">\u{00a0}</span>إلا بارك\nفيه &amp; أكثر.";
        let cleaned = sanitize_book_html(raw);
        assert!(!cleaned.contains('<'));
        assert!(!cleaned.contains('>'));
        assert!(!cleaned.contains("book-container"));
        assert!(!cleaned.contains(". . . ."));
        assert!(cleaned.contains("بسم الله الرحمن الرحيم"));
        assert!(cleaned.contains("إلا بارك فيه & أكثر."));
    }
}
