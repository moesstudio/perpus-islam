use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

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
    pub fans: Vec<Fan>,
    pub authors: Vec<Author>,
    pub books: Vec<Book>,
    pub pages: Vec<BookPage>,
    pub faqs: Vec<FaqCategory>,
    pub search: Arc<TuratsSearchIndex>,
    pub store: RwLock<PersistedStore>,
    pub state_path: Option<PathBuf>,
}

impl AppState {
    pub fn initialize(config: AppConfig, db_pool: Option<PgPool>) -> anyhow::Result<Arc<Self>> {
        let catalog = build_seed_catalog();
        let search = Arc::new(TuratsSearchIndex::build_in_ram(&catalog.books, &catalog.pages)?);
        let faqs = build_seed_faqs();

        let state_path = config.state_path.clone();
        let store = match &state_path {
            Some(path) if path.exists() => {
                let raw = fs::read_to_string(path)?;
                serde_json::from_str(&raw).unwrap_or_default()
            }
            _ => PersistedStore::default(),
        };

        Ok(Arc::new(Self {
            config,
            db_pool,
            fans: catalog.fans,
            authors: catalog.authors,
            books: catalog.books,
            pages: catalog.pages,
            faqs,
            search,
            store: RwLock::new(store),
            state_path,
        }))
    }

    pub fn persist_snapshot(&self, snapshot: &PersistedStore) {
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
