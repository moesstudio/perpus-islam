use anyhow::{bail, Context, Result};
use serde::Deserialize;
use sha2::{Digest, Sha512};

use crate::config::AppConfig;

#[derive(Debug, Clone)]
pub struct RagSnippet {
    pub book_title: String,
    pub volume: i32,
    pub page: i32,
    pub chapter: String,
    pub arabic_excerpt: String,
    pub indonesian_hint: String,
}

#[derive(Debug, Deserialize)]
pub struct GoogleUserInfo {
    pub sub: String,
    pub email: String,
    pub name: Option<String>,
}

/// Membuat URL persetujuan resmi Google OAuth 2.0 dengan scope minimal (`openid email profile`).
pub fn build_google_auth_url(cfg: &AppConfig, oauth_state: &str) -> Result<String> {
    let client_id = cfg
        .google_client_id
        .as_deref()
        .context("GOOGLE_CLIENT_ID belum dikonfigurasi")?;
    let mut url = reqwest::Url::parse("https://accounts.google.com/o/oauth2/v2/auth")?;
    url.query_pairs_mut()
        .append_pair("client_id", client_id)
        .append_pair("redirect_uri", &cfg.google_redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", "openid email profile")
        .append_pair("state", oauth_state)
        .append_pair("prompt", "select_account");
    Ok(url.to_string())
}

#[derive(Debug, Deserialize)]
struct GoogleTokenResp {
    access_token: String,
}

/// Menukar kode otorisasi Google dengan access_token dan profil pengguna via endpoint resmi Google.
pub async fn exchange_google_code(cfg: &AppConfig, code: &str) -> Result<GoogleUserInfo> {
    let client_id = cfg
        .google_client_id
        .as_deref()
        .context("GOOGLE_CLIENT_ID belum dikonfigurasi")?;
    let client_secret = cfg
        .google_client_secret
        .as_deref()
        .context("GOOGLE_CLIENT_SECRET belum dikonfigurasi")?;

    let client = reqwest::Client::new();
    let token_resp: GoogleTokenResp = client
        .post("https://oauth2.googleapis.com/token")
        .form(&[
            ("code", code),
            ("client_id", client_id),
            ("client_secret", client_secret),
            ("redirect_uri", &cfg.google_redirect_uri),
            ("grant_type", "authorization_code"),
        ])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let user_info: GoogleUserInfo = client
        .get("https://openidconnect.googleapis.com/v1/userinfo")
        .bearer_auth(&token_resp.access_token)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    Ok(user_info)
}

/// Memanggil API resmi Gemini atau OpenAI untuk menyusun jawaban berbasis nash kitab yang ditemukan.
pub async fn generate_rag_answer(
    cfg: &AppConfig,
    question: &str,
    snippets: &[RagSnippet],
) -> Result<Option<String>> {
    if !cfg.llm_configured() {
        return Ok(None);
    }

    if snippets.is_empty() {
        let system = "Anda adalah asisten Perpus Islam, ruang baca kitab turats. Jawab ramah, ringkas, dan jujur. Gunakan HANYA bahasa Indonesia yang baku dan istilah Arab/fikih yang lazim (dilarang keras mencampur kata bahasa Inggris, Mandarin, atau karakter asing lainnya). Untuk sapaan atau pertanyaan umum, jawab biasa. Untuk pertanyaan hukum/fikih, jelaskan secara hati-hati, sebutkan pendapat ulama mazhab yang masyhur bila tahu, dan tegaskan bahwa jawaban ini belum dirujuk langsung dari korpus kitab Perpus Islam sehingga perlu dicek ke kitab atau guru. Jangan mengarang nomor juz/halaman.";
        return call_llm_prompt(cfg, system, question).await;
    }

    let mut context_block = String::new();
    for (idx, s) in snippets.iter().enumerate() {
        context_block.push_str(&format!(
            "[Sumber {}] Kitab: {} | Juz {} | Hlm {} | Pasal: {}\nTeks Arab: {}\nRingkasan: {}\n\n",
            idx + 1,
            s.book_title,
            s.volume,
            s.page,
            s.chapter,
            s.arabic_excerpt,
            s.indonesian_hint
        ));
    }

    let system = "Anda adalah asisten kajian kitab turats yang ketat pada sumber. Jawab hanya dari sumber kitab yang diberikan beserta sitasi kitab, juz, dan halaman. Gunakan HANYA bahasa Indonesia yang baku dan istilah Arab/fikih yang lazim (dilarang mencampur bahasa Inggris atau Mandarin).";
    let prompt = format!(
        "Jawab pertanyaan pengguna dalam bahasa Indonesia yang jernih HANYA berdasarkan sumber berikut, dan sebutkan nama kitab, juz, serta halamannya. Jangan mengarang rujukan di luar sumber.\n\n{}\nPertanyaan: {}",
        context_block, question
    );
    call_llm_prompt(cfg, system, &prompt).await
}

/// Menerjemahkan satu lembar naskah Arab turats ke bahasa Indonesia saat kunci LLM dikonfigurasi.
pub async fn translate_arabic_page(
    cfg: &AppConfig,
    book_title: &str,
    arabic_text: &str,
) -> Result<Option<String>> {
    if !cfg.llm_configured() || arabic_text.trim().is_empty() {
        return Ok(None);
    }
    let system = "Anda adalah penerjemah kitab kuning turats klasik ke bahasa Indonesia baku pesantren yang akurat, ringkas, dan setia pada teks Arab.";
    let prompt = format!(
        "Terjemahkan petikan kitab \"{}\" berikut ke bahasa Indonesia yang jelas tanpa menambah penjelasan di luar naskah:\n\n{}",
        book_title, arabic_text
    );
    call_llm_prompt(cfg, system, &prompt).await
}

/// Memberi harakat lengkap (tasykil) pada teks Arab gundul saat kunci LLM dikonfigurasi.
pub async fn vocalize_arabic_page(cfg: &AppConfig, arabic_text: &str) -> Result<Option<String>> {
    if !cfg.llm_configured() || arabic_text.trim().is_empty() {
        return Ok(None);
    }
    let system = "Anda adalah pakar nahwu dan sharaf yang memberi harakat lengkap (syakal/tasykil) pada teks Arab klasik tanpa mengubah huruf atau menambah komentar apa pun.";
    let prompt = format!(
        "Kembalikan teks Arab berikut saja dengan harakat lengkap yang tepat sesuai kaidah nahwu dan sharaf:\n\n{}",
        arabic_text
    );
    call_llm_prompt(cfg, system, &prompt).await
}

/// Membuang blok penalaran `<think>...</think>` yang sering dikeluarkan model Qwen/DeepSeek.
fn strip_think_blocks(text: &str) -> String {
    let mut out = text.to_string();
    while let Some(start) = out.find("<think>") {
        match out[start..].find("</think>") {
            Some(rel_end) => {
                out.replace_range(start..start + rel_end + "</think>".len(), "");
            }
            None => {
                out.truncate(start);
                break;
            }
        }
    }
    out.trim().to_string()
}

async fn call_llm_prompt(cfg: &AppConfig, system: &str, prompt: &str) -> Result<Option<String>> {
    if !cfg.llm_configured() {
        return Ok(None);
    }

    let client = reqwest::Client::new();
    if cfg.llm_provider == "gemini" {
        if let Some(key) = &cfg.gemini_api_key {
            let endpoint = format!(
                "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent",
                cfg.gemini_model
            );
            let resp = client
                .post(endpoint)
                .header("x-goog-api-key", key)
                .json(&serde_json::json!({
                    "systemInstruction": { "parts": [{ "text": system }] },
                    "contents": [{ "parts": [{ "text": prompt }] }]
                }))
                .send()
                .await?;
            if !resp.status().is_success() {
                bail!("Gemini API mengembalikan status {}", resp.status());
            }
            let body: serde_json::Value = resp.json().await?;
            if let Some(text) = body["candidates"][0]["content"]["parts"][0]["text"].as_str() {
                return Ok(Some(text.trim().to_string()));
            }
        }
    } else if cfg.llm_provider == "openai" {
        if let Some(key) = &cfg.openai_api_key {
            let base = cfg.openai_base_url.trim_end_matches('/');
            let endpoint = if base.ends_with("/chat/completions") {
                base.to_string()
            } else {
                format!("{base}/chat/completions")
            };
            let resp = client
                .post(endpoint)
                .bearer_auth(key)
                .json(&serde_json::json!({
                    "model": cfg.openai_model,
                    "messages": [
                        { "role": "system", "content": system },
                        { "role": "user", "content": prompt }
                    ]
                }))
                .send()
                .await?;
            if !resp.status().is_success() {
                bail!("OpenAI / LM Studio API mengembalikan status {}", resp.status());
            }
            let body: serde_json::Value = resp.json().await?;
            if let Some(text) = body["choices"][0]["message"]["content"].as_str() {
                let cleaned = strip_think_blocks(text);
                if !cleaned.is_empty() {
                    return Ok(Some(cleaned));
                }
            }
        }
    }

    Ok(None)
}

/// Mengirim email transaksional melalui API resmi Resend jika RESEND_API_KEY diisi.
pub async fn send_transactional_email(
    cfg: &AppConfig,
    to: &str,
    subject: &str,
    html_body: &str,
) -> Result<bool> {
    let Some(api_key) = &cfg.resend_api_key else {
        return Ok(false);
    };

    let client = reqwest::Client::new();
    let resp = client
        .post("https://api.resend.com/emails")
        .bearer_auth(api_key)
        .json(&serde_json::json!({
            "from": cfg.email_from,
            "to": [to],
            "subject": subject,
            "html": html_body,
        }))
        .send()
        .await?;

    if !resp.status().is_success() {
        bail!("Resend API error: {}", resp.status());
    }
    Ok(true)
}

/// Verifikasi signature webhook resmi Midtrans (SHA512(order_id + status_code + gross_amount + server_key)).
pub fn verify_midtrans_signature(
    order_id: &str,
    status_code: &str,
    gross_amount: &str,
    server_key: &str,
    provided_signature: &str,
) -> bool {
    let payload = format!("{order_id}{status_code}{gross_amount}{server_key}");
    let mut hasher = Sha512::new();
    hasher.update(payload.as_bytes());
    let expected = hex::encode(hasher.finalize());
    constant_time_eq(expected.as_bytes(), provided_signature.trim().to_lowercase().as_bytes())
}

/// Verifikasi header `x-callback-token` webhook Xendit dengan perbandingan waktu konstan.
pub fn verify_xendit_token(expected_token: &str, provided_token: &str) -> bool {
    constant_time_eq(expected_token.as_bytes(), provided_token.trim().as_bytes())
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}
