use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHasher, SaltString};
use argon2::Argon2;
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use tokio::sync::RwLock;
use turats_core::models::{
    AiConversation, AiMessage, Author, Book, BookHighlight, BookPage, BookRequest, BookmarkItem,
    Fan, FaqCategory, OrderPayment, ReadingActivity, User, UserReadingPreference,
};
use turats_core::seed::{build_seed_catalog, build_seed_faqs};
use turats_search::TuratsSearchIndex;
use uuid::Uuid;

use crate::config::AppConfig;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionRecord {
    pub token_hash: String,
    pub user_id: Uuid,
    pub expires_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PasswordResetRecord {
    pub token_hash: String,
    pub user_id: Uuid,
    pub expires_at: DateTime<Utc>,
    pub used_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OAuthStateRecord {
    pub state: String,
    pub redirect_mode: String,
    pub expires_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProcessedWebhookRecord {
    pub provider: String,
    pub event_id: String,
    pub processed_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeadLetterRecord {
    pub job_name: String,
    pub error_message: String,
    pub failed_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct RuntimeSettings {
    #[serde(default)]
    pub llm_provider: Option<String>,
    #[serde(default)]
    pub gemini_model: Option<String>,
    #[serde(default)]
    pub openai_model: Option<String>,
    #[serde(default)]
    pub openai_base_url: Option<String>,
    #[serde(default)]
    pub gemini_api_key: Option<String>,
    #[serde(default)]
    pub openai_api_key: Option<String>,
    #[serde(default)]
    pub payment_provider: Option<String>,
    #[serde(default)]
    pub announcement_banner: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogSnapshot {
    pub fans: Vec<Fan>,
    pub authors: Vec<Author>,
    pub books: Vec<Book>,
    pub pages: Vec<BookPage>,
}

pub struct CatalogStore {
    pub fans: Vec<Fan>,
    pub authors: Vec<Author>,
    pub books: Vec<Book>,
    pub pages: Vec<BookPage>,
    pub total_pages_count: usize,
    pub search: Arc<TuratsSearchIndex>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct PersistedStore {
    pub users: Vec<User>,
    pub sessions: Vec<SessionRecord>,
    #[serde(default)]
    pub password_reset_tokens: Vec<PasswordResetRecord>,
    #[serde(default)]
    pub oauth_states: Vec<OAuthStateRecord>,
    #[serde(default)]
    pub processed_webhooks: Vec<ProcessedWebhookRecord>,
    #[serde(default)]
    pub rate_limits: HashMap<String, Vec<DateTime<Utc>>>,
    #[serde(default)]
    pub dead_letters: Vec<DeadLetterRecord>,
    #[serde(default)]
    pub runtime_settings: RuntimeSettings,
    #[serde(default)]
    pub catalog_override: Option<CatalogSnapshot>,
    pub preferences: HashMap<Uuid, UserReadingPreference>,
    pub highlights: Vec<BookHighlight>,
    pub collections: Vec<BookmarkItem>,
    pub reading_activities: Vec<ReadingActivity>,
    pub ai_conversations: Vec<AiConversation>,
    pub ai_messages: Vec<AiMessage>,
    pub orders: Vec<OrderPayment>,
    pub book_requests: Vec<BookRequest>,
}

pub struct AppState {
    pub config: AppConfig,
    pub db_pool: Option<PgPool>,
    pub catalog: RwLock<CatalogStore>,
    pub faqs: Vec<FaqCategory>,
    pub store: RwLock<PersistedStore>,
    pub state_path: Option<PathBuf>,
}

impl AppState {
    pub async fn initialize(config: AppConfig, db_pool: Option<PgPool>) -> anyhow::Result<Arc<Self>> {
        let faqs = build_seed_faqs();
        let state_path = config.state_path.clone();

        let mut store = if let Some(pool) = &db_pool {
            match crate::db::load_persisted_state(pool).await? {
                Some(loaded) => loaded,
                None => PersistedStore::default(),
            }
        } else {
            match &state_path {
                Some(path) if path.exists() => {
                    let raw = fs::read_to_string(path)?;
                    serde_json::from_str(&raw).unwrap_or_default()
                }
                _ => PersistedStore::default(),
            }
        };

        let (fans, authors, books, pages, total_pages_count, search) = if let Some(pool) = &db_pool {
            let seed = build_seed_catalog();
            crate::db::seed_corpus_if_empty(pool, &seed).await?;
            let (fans, authors, books, total_pages_count) =
                crate::db::load_corpus_metadata(pool).await?;
            let empty_search = Arc::new(TuratsSearchIndex::build_in_ram(&[], &[])?);
            (fans, authors, books, Vec::new(), total_pages_count, empty_search)
        } else {
            let (fans, authors, books, pages) = match store.catalog_override.clone() {
                Some(snap) if !snap.books.is_empty() => {
                    (snap.fans, snap.authors, snap.books, snap.pages)
                }
                _ => {
                    let seed = build_seed_catalog();
                    (seed.fans, seed.authors, seed.books, seed.pages)
                }
            };
            let total_pages_count = pages.len();
            let search = Arc::new(TuratsSearchIndex::build_in_ram(&books, &pages)?);
            (fans, authors, books, pages, total_pages_count, search)
        };

        let bootstrap_changed = bootstrap_super_admin(&config, &mut store);
        if bootstrap_changed {
            if let Some(pool) = &db_pool {
                let _ = crate::db::save_persisted_state(pool, &store).await;
            }
        }

        let app = Arc::new(Self {
            config,
            db_pool,
            catalog: RwLock::new(CatalogStore {
                fans,
                authors,
                books,
                pages,
                total_pages_count,
                search,
            }),
            faqs,
            store: RwLock::new(store),
            state_path,
        });

        if bootstrap_changed && app.db_pool.is_none() {
            if let Ok(guard) = app.store.try_read() {
                app.persist_snapshot(&guard);
            }
        }

        Ok(app)
    }

    pub async fn effective_config(&self) -> AppConfig {
        let mut cfg = self.config.clone();
        let store = self.store.read().await;
        let rt = &store.runtime_settings;
        if let Some(p) = rt.llm_provider.as_deref().filter(|s| !s.trim().is_empty()) {
            cfg.llm_provider = p.trim().to_lowercase();
        }
        if let Some(m) = rt.gemini_model.as_deref().filter(|s| !s.trim().is_empty()) {
            cfg.gemini_model = m.trim().to_string();
        }
        if let Some(m) = rt.openai_model.as_deref().filter(|s| !s.trim().is_empty()) {
            cfg.openai_model = m.trim().to_string();
        }
        if let Some(u) = rt.openai_base_url.as_deref().filter(|s| !s.trim().is_empty()) {
            cfg.openai_base_url = u.trim().trim_end_matches('/').to_string();
        }
        if let Some(k) = rt.gemini_api_key.as_deref().filter(|s| !s.trim().is_empty()) {
            cfg.gemini_api_key = Some(k.trim().to_string());
        }
        if let Some(k) = rt.openai_api_key.as_deref().filter(|s| !s.trim().is_empty()) {
            cfg.openai_api_key = Some(k.trim().to_string());
        }
        if let Some(p) = rt.payment_provider.as_deref().filter(|s| !s.trim().is_empty()) {
            cfg.payment_provider = p.trim().to_lowercase();
        }
        cfg
    }

    pub async fn refresh_pg_metadata(&self) -> anyhow::Result<()> {
        let Some(pool) = &self.db_pool else {
            return Ok(());
        };
        crate::db::recompute_counts_pg(pool).await?;
        let (fans, authors, books, total_pages_count) =
            crate::db::load_corpus_metadata(pool).await?;
        let mut cat = self.catalog.write().await;
        cat.fans = fans;
        cat.authors = authors;
        cat.books = books;
        cat.total_pages_count = total_pages_count;
        Ok(())
    }

    pub async fn rebuild_catalog_index_and_persist(&self) -> anyhow::Result<()> {
        if self.db_pool.is_some() {
            return self.refresh_pg_metadata().await;
        }
        let snapshot = {
            let mut cat = self.catalog.write().await;
            recompute_catalog_counts(&mut cat);
            cat.total_pages_count = cat.pages.len();
            cat.search = Arc::new(TuratsSearchIndex::build_in_ram(&cat.books, &cat.pages)?);
            CatalogSnapshot {
                fans: cat.fans.clone(),
                authors: cat.authors.clone(),
                books: cat.books.clone(),
                pages: cat.pages.clone(),
            }
        };

        let mut store = self.store.write().await;
        store.catalog_override = Some(snapshot);
        self.persist_snapshot(&store);
        Ok(())
    }

    pub fn persist_snapshot(&self, snapshot: &PersistedStore) {
        if let Some(pool) = &self.db_pool {
            let pool = pool.clone();
            let snap = snapshot.clone();
            tokio::spawn(async move {
                if let Err(err) = crate::db::save_persisted_state(&pool, &snap).await {
                    tracing::error!("Failed saving app state to PostgreSQL: {err}");
                }
            });
            return;
        }
        let Some(path) = &self.state_path else {
            return;
        };
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let tmp = tmp_path_for(path);
        if let Ok(json) = serde_json::to_string_pretty(snapshot) {
            if fs::write(&tmp, json).is_ok() {
                let _ = fs::rename(tmp, path);
            }
        }
    }
}

fn bootstrap_super_admin(config: &AppConfig, store: &mut PersistedStore) -> bool {
    let Some(raw_pw) = config.super_admin_password.as_deref() else {
        return false;
    };
    let pw = raw_pw.trim();
    if pw.chars().count() < 8 {
        tracing::warn!("SUPER_ADMIN_PASSWORD diabaikan karena kurang dari 8 karakter");
        return false;
    }

    let email = config.super_admin_email.trim().to_lowercase();
    if email.is_empty() {
        return false;
    }

    let salt = SaltString::generate(&mut OsRng);
    let Ok(password_hash) = Argon2::default()
        .hash_password(pw.as_bytes(), &salt)
        .map(|h| h.to_string())
    else {
        return false;
    };

    let now = Utc::now();
    if let Some(existing) = store
        .users
        .iter_mut()
        .find(|u| u.email.to_lowercase() == email)
    {
        existing.role = "super_admin".to_string();
        existing.tier = "pro".to_string();
        if existing.pro_activated_at.is_none() {
            existing.pro_activated_at = Some(now);
        }
        if existing.password_hash.is_empty() {
            existing.password_hash = password_hash;
        }
        if existing.name.trim().is_empty() {
            existing.name = config.super_admin_name.clone();
        }
        tracing::info!("Super Admin account synchronized for {}", email);
        return true;
    }

    let uid = Uuid::new_v4();
    store.users.push(User {
        id: uid,
        name: config.super_admin_name.clone(),
        email: email.clone(),
        password_hash,
        google_id: None,
        locale: "id".to_string(),
        role: "super_admin".to_string(),
        tier: "pro".to_string(),
        pro_activated_at: Some(now),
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
        .entry(uid)
        .or_insert_with(|| UserReadingPreference::default_for(uid));
    tracing::info!("Super Admin account bootstrapped for {}", email);
    true
}

fn recompute_catalog_counts(cat: &mut CatalogStore) {
    let mut page_counts: HashMap<String, i32> = HashMap::new();
    for page in &cat.pages {
        *page_counts.entry(page.book_id.clone()).or_insert(0) += 1;
    }

    for book in &mut cat.books {
        if let Some(cnt) = page_counts.get(&book.id) {
            book.total_digital_sheets = *cnt;
            if book.total_pages < *cnt {
                book.total_pages = *cnt;
            }
            book.has_digital_text = *cnt > 0;
        } else {
            book.total_digital_sheets = 0;
        }
    }

    for fan in &mut cat.fans {
        fan.book_count = cat.books.iter().filter(|b| b.fan_id == fan.id).count();
    }

    for author in &mut cat.authors {
        let mut fan_ids = HashSet::new();
        let mut count = 0;
        for book in &cat.books {
            if book.author_id == author.id {
                count += 1;
                fan_ids.insert(book.fan_id.as_str());
            }
        }
        author.book_count = count;
        author.fan_count = fan_ids.len();
    }
}

fn tmp_path_for(path: &Path) -> PathBuf {
    let mut tmp = path.to_path_buf();
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("json");
    tmp.set_extension(format!("{ext}.tmp"));
    tmp
}

pub fn hash_token(raw: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(raw.as_bytes());
    format!("{:x}", hasher.finalize())
}

pub fn local_jakarta_date() -> NaiveDate {
    let jakarta = chrono::FixedOffset::east_opt(7 * 3600).expect("valid offset");
    Utc::now().with_timezone(&jakarta).date_naive()
}
