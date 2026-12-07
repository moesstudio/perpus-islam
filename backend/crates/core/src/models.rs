use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

fn default_user_role() -> String {
    "user".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct User {
    pub id: Uuid,
    pub name: String,
    pub email: String,
    pub password_hash: String,
    #[serde(default)]
    pub google_id: Option<String>,
    pub locale: String,
    #[serde(default = "default_user_role")]
    pub role: String, // "user" | "super_admin"
    pub tier: String, // "free" | "pro"
    pub pro_activated_at: Option<DateTime<Utc>>,
    pub ai_daily_used: i32,
    pub ai_daily_reset_date: NaiveDate,
    pub ai_balance_credits: i32,
    pub translate_quota_used: i32,
    pub download_quota_used: i32,
    pub promoter_code: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PublicUser {
    pub id: Uuid,
    pub name: String,
    pub email: String,
    pub locale: String,
    pub role: String,
    pub tier: String,
    pub ai_daily_used: i32,
    pub ai_daily_limit: i32,
    pub ai_balance_credits: i32,
    pub translate_quota_used: i32,
    pub translate_quota_limit: i32,
    pub download_quota_used: i32,
    pub download_quota_limit: i32,
}

impl From<&User> for PublicUser {
    fn from(u: &User) -> Self {
        let is_super_admin = u.role == "super_admin";
        let is_pro = u.tier == "pro" || is_super_admin;
        Self {
            id: u.id,
            name: u.name.clone(),
            email: u.email.clone(),
            locale: u.locale.clone(),
            role: u.role.clone(),
            tier: if is_super_admin {
                "pro".to_string()
            } else {
                u.tier.clone()
            },
            ai_daily_used: u.ai_daily_used,
            ai_daily_limit: if is_super_admin {
                500
            } else if is_pro {
                20
            } else {
                0
            },
            ai_balance_credits: u.ai_balance_credits,
            translate_quota_used: u.translate_quota_used,
            translate_quota_limit: if is_super_admin {
                5000
            } else if is_pro {
                200
            } else {
                0
            },
            download_quota_used: u.download_quota_used,
            download_quota_limit: 9999,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserReadingPreference {
    pub user_id: Uuid,
    pub pdf_night_mode: bool,
    pub catalog_columns: i16,
    pub arabic_font_family: String, // "uthmanic" | "naskh" | "amiri" | "scheherazade"
    pub arabic_font_scale_pct: i16,
    pub prefer_harakat: bool,
    pub updated_at: DateTime<Utc>,
}

impl UserReadingPreference {
    pub fn default_for(user_id: Uuid) -> Self {
        Self {
            user_id,
            pdf_night_mode: false,
            catalog_columns: 2,
            arabic_font_family: "uthmanic".to_string(),
            arabic_font_scale_pct: 100,
            prefer_harakat: true,
            updated_at: Utc::now(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Fan {
    pub id: String,
    pub slug: String,
    pub name: String,
    pub sort_order: i32,
    pub color_token: String,
    pub book_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Author {
    pub id: String,
    pub slug: String,
    pub name_latin: String,
    pub name_arabic: String,
    pub bio: String,
    pub book_count: usize,
    pub fan_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Book {
    pub id: String,
    pub slug: String,
    pub title_latin: String,
    pub title_arabic: String,
    pub author_id: String,
    pub author_slug: String,
    pub author_name: String,
    pub fan_id: String,
    pub fan_slug: String,
    pub fan_name: String,
    pub mazhab: String,       // "syafii" | "maliki" | "hanafi" | "hanbali" | "general"
    pub format_type: String,  // "teks" | "makna" | "terjemah"
    pub has_digital_text: bool,
    pub has_makna: bool,
    pub access_tier: String,  // "free" | "pro"
    pub total_volumes: i32,
    pub total_pages: i32,
    pub total_digital_sheets: i32,
    pub edition_info: String,
    pub relation_note: String,
    pub source_info: String,
    pub license_note: String,
    pub file_size_bytes: u64,
    pub cover_palette: String,
    pub read_count: u64,
    pub is_featured: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BookPage {
    pub id: String,
    pub book_id: String,
    pub volume_number: i32,
    pub page_number: i32,
    pub sheet_number: i32,
    pub chapter_title: String,
    pub content_arabic_raw: String,
    #[serde(default)]
    pub content_arabic_normalized: String,
    #[serde(default)]
    pub has_harakat: bool,
    #[serde(default)]
    pub content_with_harakat_cached: String,
    #[serde(default)]
    pub translation_id_cached: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BookHighlight {
    pub id: Uuid,
    pub user_id: Uuid,
    pub book_id: String,
    pub reader_mode: String, // "text" | "pdf_makna"
    pub page_or_sheet_number: i32,
    pub color: String, // "yellow" | "green" | "pink" | "blue" | "orange"
    pub selection_payload: serde_json::Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BookmarkItem {
    pub id: Uuid,
    pub user_id: Uuid,
    pub book_id: String,
    pub last_volume: i32,
    pub last_page: i32,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReadingActivity {
    pub id: Uuid,
    pub user_id: Uuid,
    pub book_id: String,
    pub activity_date: NaiveDate,
    pub duration_seconds: i32,
    pub last_volume: i32,
    pub last_page: i32,
    pub last_sheet: i32,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiCitation {
    pub book_id: String,
    pub slug: String,
    pub title_latin: String,
    pub title_arabic: String,
    pub volume: i32,
    pub page: i32,
    pub sheet: i32,
    pub excerpt: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiConversation {
    pub id: Uuid,
    pub user_id: Uuid,
    pub scope_type: String,
    pub scope_book_id: Option<String>,
    pub title: String,
    pub last_active_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiMessage {
    pub id: Uuid,
    pub conversation_id: Uuid,
    pub user_id: Uuid,
    pub role: String, // "user" | "assistant"
    pub content: String,
    pub citations: Vec<AiCitation>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrderPayment {
    pub id: Uuid,
    pub user_id: Uuid,
    pub order_type: String,
    pub amount_minor: i64,
    pub currency: String,
    pub customer_name: String,
    pub customer_email: String,
    pub customer_phone_country: String,
    pub customer_phone: String,
    pub payment_method: String,
    pub idempotency_key: String,
    pub status: String, // "pending" | "paid"
    pub paid_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BookRequest {
    pub id: Uuid,
    pub user_id: Option<Uuid>,
    pub requested_title: String,
    pub requested_author: Option<String>,
    pub notes: Option<String>,
    pub status: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FaqItem {
    pub id: String,
    pub question: String,
    pub answer: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FaqCategory {
    pub id: String,
    pub title: String,
    pub items: Vec<FaqItem>,
}
