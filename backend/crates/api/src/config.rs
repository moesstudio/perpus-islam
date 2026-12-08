use std::env;
use std::path::PathBuf;

#[derive(Debug, Clone)]
pub struct AppConfig {
    pub bind_host: String,
    pub port: u16,
    pub static_dir: Option<PathBuf>,
    pub app_base_url: String,
    pub api_base_url: String,
    pub session_cookie_secure: bool,
    pub database_url: Option<String>,
    pub state_path: Option<PathBuf>,
    pub google_client_id: Option<String>,
    pub google_client_secret: Option<String>,
    pub google_redirect_uri: String,
    pub llm_provider: String,
    pub gemini_api_key: Option<String>,
    pub gemini_model: String,
    pub openai_api_key: Option<String>,
    pub openai_model: String,
    pub openai_base_url: String,
    pub payment_provider: String,
    pub midtrans_server_key: Option<String>,
    pub midtrans_is_production: bool,
    pub xendit_webhook_token: Option<String>,
    pub resend_api_key: Option<String>,
    pub email_from: String,
    pub r2_public_base_url: Option<String>,
    pub super_admin_email: String,
    pub super_admin_name: String,
    pub super_admin_password: Option<String>,
}

impl AppConfig {
    pub fn from_env() -> Self {
        let _ = dotenvy::from_filename(".env.local");
        let _ = dotenvy::from_filename("../.env.local");
        let _ = dotenvy::dotenv();

        let bind_host = env_non_empty("HOST").unwrap_or_else(|| "127.0.0.1".to_string());
        let port = env_non_empty("PORT")
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(3001);
        let static_dir = env_non_empty("STATIC_DIR").map(PathBuf::from);
        let api_base_url = env_non_empty("API_BASE_URL")
            .unwrap_or_else(|| format!("http://127.0.0.1:{port}"));
        let google_redirect_uri = env_non_empty("GOOGLE_REDIRECT_URI")
            .unwrap_or_else(|| format!("{api_base_url}/api/v1/auth/google/callback"));

        let state_path = env_non_empty("TURATS_STATE_PATH")
            .map(PathBuf::from)
            .or_else(|| Some(PathBuf::from("data/state.json")));

        Self {
            bind_host,
            port,
            static_dir,
            app_base_url: env_non_empty("APP_BASE_URL")
                .unwrap_or_else(|| "http://localhost:5173".to_string()),
            api_base_url,
            session_cookie_secure: env_non_empty("SESSION_COOKIE_SECURE")
                .map(|v| v == "true" || v == "1")
                .unwrap_or(false),
            database_url: env_non_empty("DATABASE_URL"),
            state_path,
            google_client_id: env_non_empty("GOOGLE_CLIENT_ID"),
            google_client_secret: env_non_empty("GOOGLE_CLIENT_SECRET"),
            google_redirect_uri,
            llm_provider: env_non_empty("LLM_PROVIDER")
                .unwrap_or_else(|| "gemini".to_string())
                .to_lowercase(),
            gemini_api_key: env_non_empty("GEMINI_API_KEY"),
            gemini_model: env_non_empty("GEMINI_MODEL")
                .unwrap_or_else(|| "gemini-2.5-flash".to_string()),
            openai_api_key: env_non_empty("OPENAI_API_KEY"),
            openai_model: env_non_empty("OPENAI_MODEL")
                .unwrap_or_else(|| "gpt-4o-mini".to_string()),
            openai_base_url: env_non_empty("OPENAI_BASE_URL")
                .unwrap_or_else(|| "https://api.openai.com/v1".to_string())
                .trim_end_matches('/')
                .to_string(),
            payment_provider: env_non_empty("PAYMENT_PROVIDER")
                .unwrap_or_else(|| "sandbox".to_string())
                .to_lowercase(),
            midtrans_server_key: env_non_empty("MIDTRANS_SERVER_KEY"),
            midtrans_is_production: env_non_empty("MIDTRANS_IS_PRODUCTION")
                .map(|v| v == "true" || v == "1")
                .unwrap_or(false),
            xendit_webhook_token: env_non_empty("XENDIT_WEBHOOK_TOKEN"),
            resend_api_key: env_non_empty("RESEND_API_KEY"),
            email_from: env_non_empty("EMAIL_FROM")
                .unwrap_or_else(|| "Perpus Islam <noreply@moestech.my.id>".to_string()),
            r2_public_base_url: env_non_empty("R2_PUBLIC_BASE_URL"),
            super_admin_email: env_non_empty("SUPER_ADMIN_EMAIL")
                .unwrap_or_else(|| "hello@moestech.my.id".to_string())
                .to_lowercase(),
            super_admin_name: env_non_empty("SUPER_ADMIN_NAME")
                .unwrap_or_else(|| "Super Admin Perpus Islam".to_string()),
            super_admin_password: env_non_empty("SUPER_ADMIN_PASSWORD"),
        }
    }

    pub fn for_tests() -> Self {
        Self {
            bind_host: "127.0.0.1".to_string(),
            port: 3001,
            static_dir: None,
            app_base_url: "http://localhost:5173".to_string(),
            api_base_url: "http://127.0.0.1:3001".to_string(),
            session_cookie_secure: false,
            database_url: None,
            state_path: None,
            google_client_id: None,
            google_client_secret: None,
            google_redirect_uri: "http://127.0.0.1:3001/api/v1/auth/google/callback".to_string(),
            llm_provider: "gemini".to_string(),
            gemini_api_key: None,
            gemini_model: "gemini-2.5-flash".to_string(),
            openai_api_key: None,
            openai_model: "gpt-4o-mini".to_string(),
            openai_base_url: "https://api.openai.com/v1".to_string(),
            payment_provider: "sandbox".to_string(),
            midtrans_server_key: Some("test-midtrans-server-key".to_string()),
            midtrans_is_production: false,
            xendit_webhook_token: Some("test-xendit-token".to_string()),
            resend_api_key: None,
            email_from: "Perpus Islam <noreply@moestech.my.id>".to_string(),
            r2_public_base_url: None,
            super_admin_email: "admin@moestech.my.id".to_string(),
            super_admin_name: "Super Admin Test".to_string(),
            super_admin_password: None,
        }
    }

    pub fn llm_configured(&self) -> bool {
        (self.llm_provider == "gemini" && self.gemini_api_key.is_some())
            || (self.llm_provider == "openai" && self.openai_api_key.is_some())
    }

    pub fn google_oauth_configured(&self) -> bool {
        self.google_client_id.is_some() && self.google_client_secret.is_some()
    }
}

fn env_non_empty(key: &str) -> Option<String> {
    env::var(key)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}
