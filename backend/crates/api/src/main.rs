mod admin;
mod config;
mod db;
mod handlers;
mod integrations;
mod jobs;
mod pdf;
mod r2;
mod state;

use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;

use axum::extract::DefaultBodyLimit;
use axum::http::header::{AUTHORIZATION, CONTENT_TYPE};
use axum::http::Method;
use axum::routing::{delete, get, patch, post};
use axum::Router;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::services::{ServeDir, ServeFile};
use tracing_subscriber::EnvFilter;

use crate::config::AppConfig;
use crate::state::AppState;

pub fn build_router(state: Arc<AppState>) -> Router {
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::mirror_request())
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([AUTHORIZATION, CONTENT_TYPE])
        .allow_credentials(true);

    let static_dir = state.config.static_dir.clone();
    let router = Router::new()
        .route("/healthz", get(handlers::healthz))
        .route("/api/v1/home", get(handlers::get_home))
        .route("/api/v1/books", get(handlers::list_books))
        .route("/api/v1/books/{slug}", get(handlers::get_book_detail))
        .route("/api/v1/book-requests", post(handlers::create_book_request))
        .route("/api/v1/authors", get(handlers::list_authors))
        .route("/api/v1/authors/{slug}", get(handlers::get_author_detail))
        .route("/api/v1/fans", get(handlers::list_fans))
        .route("/api/v1/search/ibarat", get(handlers::search_ibarat))
        .route("/api/v1/ai/quota", get(handlers::get_ai_quota))
        .route(
            "/api/v1/ai/conversations",
            get(handlers::list_ai_conversations).post(handlers::create_ai_conversation),
        )
        .route(
            "/api/v1/ai/conversations/{id}/messages",
            get(handlers::get_ai_messages).post(handlers::post_ai_message),
        )
        .route("/api/v1/books/{slug}/sheets", get(handlers::get_book_sheets))
        .route(
            "/api/v1/books/{slug}/sheets/{sheet}/translate",
            post(handlers::translate_sheet),
        )
        .route(
            "/api/v1/books/{slug}/sheets/{sheet}/harakat",
            post(handlers::vocalize_sheet_harakat),
        )
        .route(
            "/api/v1/books/{slug}/chapters/map",
            post(handlers::map_book_chapters),
        )
        .route("/api/v1/books/{slug}/pdf-url", get(handlers::get_book_pdf_info))
        .route("/api/v1/books/{slug}/pdf", get(handlers::stream_book_pdf))
        .route(
            "/api/v1/books/{slug}/highlights",
            get(handlers::list_highlights).post(handlers::create_highlight),
        )
        .route("/api/v1/highlights/{id}", delete(handlers::delete_highlight))
        .route("/api/v1/collections", get(handlers::list_collections))
        .route(
            "/api/v1/collections/{book_id}",
            post(handlers::save_to_collection).delete(handlers::remove_from_collection),
        )
        .route(
            "/api/v1/reading-activity/heartbeat",
            post(handlers::reading_heartbeat),
        )
        .route("/api/v1/auth/register", post(handlers::register))
        .route("/api/v1/auth/login", post(handlers::login))
        .route("/api/v1/auth/logout", post(handlers::logout))
        .route("/api/v1/auth/logout-all", post(handlers::logout_all))
        .route("/api/v1/auth/forgot-password", post(handlers::forgot_password))
        .route("/api/v1/auth/reset-password", post(handlers::reset_password))
        .route("/api/v1/auth/google", get(handlers::google_oauth_start))
        .route(
            "/api/v1/auth/google/callback",
            get(handlers::google_oauth_callback),
        )
        .route(
            "/api/v1/me",
            get(handlers::get_me)
                .patch(handlers::patch_me)
                .delete(handlers::delete_me),
        )
        .route(
            "/api/v1/me/preferences",
            get(handlers::get_preferences).put(handlers::put_preferences),
        )
        .route("/api/v1/me/activity", get(handlers::get_my_activity))
        .route(
            "/api/v1/me/reading-history",
            delete(handlers::clear_reading_history),
        )
        .route("/api/v1/payments/checkout", post(handlers::checkout_pro))
        .route(
            "/api/v1/payments/{id}/status",
            get(handlers::get_payment_status),
        )
        .route("/api/v1/webhooks/payment", post(handlers::payment_webhook))
        .route("/api/v1/help/faq", get(handlers::list_help_faq))
        .route("/api/v1/help/ask", post(handlers::ask_help_assistant))
        .route("/api/v1/admin/overview", get(admin::admin_overview))
        .route("/api/v1/admin/users", get(admin::admin_list_users))
        .route(
            "/api/v1/admin/users/{id}",
            patch(admin::admin_update_user).delete(admin::admin_delete_user),
        )
        .route(
            "/api/v1/admin/users/{id}/revoke-sessions",
            post(admin::admin_revoke_user_sessions),
        )
        .route(
            "/api/v1/admin/books",
            get(admin::admin_list_books).post(admin::admin_create_book),
        )
        .route(
            "/api/v1/admin/books/import-json",
            post(admin::admin_import_books_json).layer(DefaultBodyLimit::max(8 * 1024 * 1024)),
        )
        .route(
            "/api/v1/admin/books/{id}",
            patch(admin::admin_update_book).delete(admin::admin_delete_book),
        )
        .route(
            "/api/v1/admin/books/{id}/pages",
            get(admin::admin_list_book_pages).post(admin::admin_create_book_page),
        )
        .route(
            "/api/v1/admin/books/{id}/pages/bulk",
            post(admin::admin_create_book_pages_bulk).layer(DefaultBodyLimit::max(8 * 1024 * 1024)),
        )
        .route(
            "/api/v1/admin/books/{book_id}/pages/{page_id}",
            delete(admin::admin_delete_book_page),
        )
        .route("/api/v1/admin/orders", get(admin::admin_list_orders))
        .route(
            "/api/v1/admin/orders/{id}/mark-paid",
            post(admin::admin_mark_order_paid),
        )
        .route(
            "/api/v1/admin/book-requests",
            get(admin::admin_list_book_requests),
        )
        .route(
            "/api/v1/admin/book-requests/{id}",
            patch(admin::admin_update_book_request),
        )
        .route(
            "/api/v1/admin/settings",
            get(admin::admin_get_settings).put(admin::admin_update_settings),
        )
        .layer(cors)
        .with_state(state);

    if let Some(dir) = static_dir {
        let index_file = dir.join("index.html");
        router.fallback_service(ServeDir::new(dir).fallback(ServeFile::new(index_file)))
    } else {
        router
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env().add_directive("info".parse()?))
        .init();

    let cfg = AppConfig::from_env();
    let db_pool = match &cfg.database_url {
        Some(url) => {
            tracing::info!("Connecting to PostgreSQL and running migrations...");
            Some(db::connect_and_migrate(url).await?)
        }
        None => {
            tracing::info!("DATABASE_URL not set; running with local snapshot store");
            None
        }
    };

    let host_ip: IpAddr = cfg.bind_host.parse().unwrap_or([127, 0, 0, 1].into());
    let port = cfg.port;
    let state = AppState::initialize(cfg, db_pool).await?;
    jobs::spawn_background_jobs(state.clone());

    let addr = SocketAddr::new(host_ip, port);
    tracing::info!("turats-api listening on http://{addr}");

    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, build_router(state)).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::{to_bytes, Body};
    use axum::http::{header::AUTHORIZATION, header::CONTENT_TYPE, Request, StatusCode};
    use sha2::{Digest, Sha512};
    use tower::ServiceExt;

    async fn json_call(
        app: &Router,
        method: &str,
        uri: &str,
        body: Option<serde_json::Value>,
        token: Option<&str>,
    ) -> (StatusCode, serde_json::Value) {
        let mut builder = Request::builder().method(method).uri(uri);
        if let Some(t) = token {
            builder = builder.header(AUTHORIZATION, format!("Bearer {t}"));
        }
        let req = if let Some(b) = body {
            builder
                .header(CONTENT_TYPE, "application/json")
                .body(Body::from(b.to_string()))
                .expect("req")
        } else {
            builder.body(Body::empty()).expect("req")
        };
        let resp = app.clone().oneshot(req).await.expect("resp");
        let status = resp.status();
        let bytes = to_bytes(resp.into_body(), 1024 * 1024).await.expect("bytes");
        let parsed = serde_json::from_slice(&bytes).unwrap_or(serde_json::Value::Null);
        (status, parsed)
    }

    #[tokio::test]
    async fn health_and_home_smoke() {
        let state = AppState::initialize(AppConfig::for_tests(), None).await.expect("init state");
        let app = build_router(state);
        let (st, body) = json_call(&app, "GET", "/healthz", None, None).await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(body["ok"], true);
        assert_eq!(body["database"], "local_snapshot");
    }

    #[tokio::test]
    async fn cross_user_isolation_blocks_second_user() {
        let state = AppState::initialize(AppConfig::for_tests(), None).await.expect("init state");
        let app = build_router(state);

        let (_, u1) = json_call(
            &app,
            "POST",
            "/api/v1/auth/register",
            Some(serde_json::json!({"name":"User Satu","email":"u1@test.id","password":"secret123"})),
            None,
        )
        .await;
        let t1 = u1["token"].as_str().expect("t1").to_string();

        let (_, u2) = json_call(
            &app,
            "POST",
            "/api/v1/auth/register",
            Some(serde_json::json!({"name":"User Dua","email":"u2@test.id","password":"secret123"})),
            None,
        )
        .await;
        let t2 = u2["token"].as_str().expect("t2").to_string();

        let (st, conv) = json_call(
            &app,
            "POST",
            "/api/v1/ai/conversations",
            Some(serde_json::json!({"title":"Rahasia U1"})),
            Some(&t1),
        )
        .await;
        assert_eq!(st, StatusCode::CREATED);
        let cid = conv["conversation"]["id"].as_str().expect("cid");

        let (st, hl) = json_call(
            &app,
            "POST",
            "/api/v1/books/fathul-qarib/highlights",
            Some(serde_json::json!({
                "reader_mode":"text",
                "page_or_sheet_number":1,
                "color":"yellow",
                "selection_payload":{"sentenceIdx":0}
            })),
            Some(&t1),
        )
        .await;
        assert_eq!(st, StatusCode::CREATED);
        let hid = hl["highlight"]["id"].as_str().expect("hid");

        let (st, ord) = json_call(
            &app,
            "POST",
            "/api/v1/payments/checkout",
            Some(serde_json::json!({
                "customer_name":"User Satu",
                "customer_email":"u1@test.id",
                "phone":"+62812345678",
                "payment_method":"qris"
            })),
            Some(&t1),
        )
        .await;
        assert_eq!(st, StatusCode::OK);
        let oid = ord["order"]["id"].as_str().expect("oid");

        // User 2 tidak boleh melihat atau menghapus data milik User 1
        let (st, _) = json_call(
            &app,
            "GET",
            &format!("/api/v1/ai/conversations/{cid}/messages"),
            None,
            Some(&t2),
        )
        .await;
        assert_eq!(st, StatusCode::NOT_FOUND);

        let (st, _) = json_call(
            &app,
            "POST",
            &format!("/api/v1/ai/conversations/{cid}/messages"),
            Some(serde_json::json!({"question":"test"})),
            Some(&t2),
        )
        .await;
        assert_eq!(st, StatusCode::NOT_FOUND);

        let (st, _) = json_call(
            &app,
            "DELETE",
            &format!("/api/v1/highlights/{hid}"),
            None,
            Some(&t2),
        )
        .await;
        assert_eq!(st, StatusCode::NOT_FOUND);

        let (st, _) = json_call(
            &app,
            "GET",
            &format!("/api/v1/payments/{oid}/status"),
            None,
            Some(&t2),
        )
        .await;
        assert_eq!(st, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn webhook_signature_verification_and_idempotency() {
        let mut cfg = AppConfig::for_tests();
        cfg.payment_provider = "midtrans".to_string();
        let server_key = cfg.midtrans_server_key.clone().expect("key");
        let state = AppState::initialize(cfg, None).await.expect("init state");
        let app = build_router(state);

        let (_, reg) = json_call(
            &app,
            "POST",
            "/api/v1/auth/register",
            Some(serde_json::json!({"name":"Buyer","email":"buyer@test.id","password":"secret123"})),
            None,
        )
        .await;
        let token = reg["token"].as_str().expect("token");

        let (st, ord) = json_call(
            &app,
            "POST",
            "/api/v1/payments/checkout",
            Some(serde_json::json!({
                "customer_name":"Buyer",
                "customer_email":"buyer@test.id",
                "phone":"0812345678",
                "payment_method":"qris"
            })),
            Some(token),
        )
        .await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(ord["order"]["status"], "pending");
        assert_eq!(ord["user"]["tier"], "free");
        let oid = ord["order"]["id"].as_str().expect("oid");

        // Signature salah -> 401
        let (st, _) = json_call(
            &app,
            "POST",
            "/api/v1/webhooks/payment",
            Some(serde_json::json!({
                "provider":"midtrans",
                "order_id": oid,
                "status_code": "200",
                "gross_amount": "29000.00",
                "transaction_status": "settlement",
                "signature_key": "deadbeef"
            })),
            None,
        )
        .await;
        assert_eq!(st, StatusCode::UNAUTHORIZED);

        // Signature valid -> aktivasi Pro + idempotent pada replay kedua
        let mut hasher = Sha512::new();
        hasher.update(format!("{oid}20029000.00{server_key}").as_bytes());
        let valid_sig = hex::encode(hasher.finalize());

        let payload = serde_json::json!({
            "provider":"midtrans",
            "event_id": "evt-midtrans-1",
            "order_id": oid,
            "status_code": "200",
            "gross_amount": "29000.00",
            "transaction_status": "settlement",
            "signature_key": valid_sig
        });
        let (st, wh1) = json_call(&app, "POST", "/api/v1/webhooks/payment", Some(payload.clone()), None).await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(wh1["idempotent"], false);

        let (st, me) = json_call(&app, "GET", "/api/v1/me", None, Some(token)).await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(me["user"]["tier"], "pro");

        let (st, wh2) = json_call(&app, "POST", "/api/v1/webhooks/payment", Some(payload), None).await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(wh2["idempotent"], true);
    }

    #[tokio::test]
    async fn auth_rate_limit_enforced_on_register() {
        let state = AppState::initialize(AppConfig::for_tests(), None).await.expect("init state");
        let app = build_router(state);

        for idx in 0..5 {
            let (st, _) = json_call(
                &app,
                "POST",
                "/api/v1/auth/register",
                Some(serde_json::json!({
                    "name": format!("User {idx}"),
                    "email": format!("rl{idx}@test.id"),
                    "password": "password123"
                })),
                None,
            )
            .await;
            assert_eq!(st, StatusCode::CREATED);
        }

        let (st, _) = json_call(
            &app,
            "POST",
            "/api/v1/auth/register",
            Some(serde_json::json!({
                "name": "User 5",
                "email": "rl5@test.id",
                "password": "password123"
            })),
            None,
        )
        .await;
        assert_eq!(st, StatusCode::TOO_MANY_REQUESTS);
    }

    #[tokio::test]
    async fn logout_all_and_account_deletion_work() {
        let state = AppState::initialize(AppConfig::for_tests(), None).await.expect("init state");
        let app = build_router(state);

        let (_, reg) = json_call(
            &app,
            "POST",
            "/api/v1/auth/register",
            Some(serde_json::json!({"name":"Del User","email":"del@test.id","password":"password123"})),
            None,
        )
        .await;
        let t1 = reg["token"].as_str().expect("t1").to_string();

        let (_, log2) = json_call(
            &app,
            "POST",
            "/api/v1/auth/login",
            Some(serde_json::json!({"email":"del@test.id","password":"password123"})),
            None,
        )
        .await;
        let t2 = log2["token"].as_str().expect("t2").to_string();

        // Keluar dari semua perangkat -> kedua token mati
        let (st, _) = json_call(&app, "POST", "/api/v1/auth/logout-all", None, Some(&t1)).await;
        assert_eq!(st, StatusCode::OK);
        let (st, _) = json_call(&app, "GET", "/api/v1/me", None, Some(&t2)).await;
        assert_eq!(st, StatusCode::UNAUTHORIZED);

        // Login lagi lalu hapus akun permanen -> user terhapus total
        let (_, log3) = json_call(
            &app,
            "POST",
            "/api/v1/auth/login",
            Some(serde_json::json!({"email":"del@test.id","password":"password123"})),
            None,
        )
        .await;
        let t3 = log3["token"].as_str().expect("t3").to_string();
        let (st, del_body) = json_call(&app, "DELETE", "/api/v1/me", None, Some(&t3)).await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(del_body["deleted"], true);

        let (st, _) = json_call(&app, "GET", "/api/v1/me", None, Some(&t3)).await;
        assert_eq!(st, StatusCode::UNAUTHORIZED);
        let (st, _) = json_call(
            &app,
            "POST",
            "/api/v1/auth/login",
            Some(serde_json::json!({"email":"del@test.id","password":"password123"})),
            None,
        )
        .await;
        assert_eq!(st, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn pdf_stream_returns_valid_pdf_bytes_unlimited_for_free_users() {
        let state = AppState::initialize(AppConfig::for_tests(), None).await.expect("init state");
        let app = build_router(state);

        let (_, reg) = json_call(
            &app,
            "POST",
            "/api/v1/auth/register",
            Some(serde_json::json!({"name":"Pdf User","email":"pdf@test.id","password":"password123"})),
            None,
        )
        .await;
        let token = reg["token"].as_str().expect("token");

        let (st, info) = json_call(&app, "GET", "/api/v1/books/fathul-qarib/pdf-url", None, Some(token)).await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(info["pdf_url"], "/api/v1/books/fathul-qarib/pdf");
        assert_eq!(info["pdf_source"], "local_generated");

        let req = Request::builder()
            .method("GET")
            .uri("/api/v1/books/fathul-qarib/pdf")
            .header("Authorization", format!("Bearer {token}"))
            .body(Body::empty())
            .expect("req");
        let resp = app.clone().oneshot(req).await.expect("resp");
        assert_eq!(resp.status(), StatusCode::OK);
        let bytes = to_bytes(resp.into_body(), usize::MAX).await.expect("bytes");
        assert!(bytes.starts_with(b"%PDF-1.4"));

        // Unduhan PDF gratis penuh tanpa batas kuota
        for _ in 0..4 {
            let dl_req = Request::builder()
                .method("GET")
                .uri("/api/v1/books/fathul-qarib/pdf?download=true")
                .header("Authorization", format!("Bearer {token}"))
                .body(Body::empty())
                .expect("dl req");
            let dl_resp = app.clone().oneshot(dl_req).await.expect("dl resp");
            assert_eq!(dl_resp.status(), StatusCode::OK);
        }
    }

    #[tokio::test]
    async fn ai_endpoints_require_pro_tier_while_books_and_ibarat_are_free() {
        let state = AppState::initialize(AppConfig::for_tests(), None).await.expect("init state");
        let app = build_router(state);

        let (_, reg) = json_call(
            &app,
            "POST",
            "/api/v1/auth/register",
            Some(serde_json::json!({"name":"Free Reader","email":"reader@test.id","password":"password123"})),
            None,
        )
        .await;
        let token = reg["token"].as_str().expect("token");

        // Seluruh kitab (termasuk Al-Asybah) & pencarian Ibarat terbuka gratis penuh
        let (st, _) = json_call(&app, "GET", "/api/v1/books/al-asybah-wan-nazhair/sheets", None, Some(token)).await;
        assert_eq!(st, StatusCode::OK);

        let (st, ib) = json_call(&app, "GET", "/api/v1/search/ibarat?q=%D8%A7%D9%84%D9%88%D8%B6%D9%88%D8%A1", None, Some(token)).await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(ib["pro_locked_count"], 0);

        // Fitur AI butuh paket Pro AI (403 untuk akun Gratis)
        let (st, _) = json_call(&app, "POST", "/api/v1/books/fathul-qarib/sheets/1/translate", None, Some(token)).await;
        assert_eq!(st, StatusCode::FORBIDDEN);
        let (st, _) = json_call(&app, "POST", "/api/v1/books/fathul-qarib/sheets/1/harakat", None, Some(token)).await;
        assert_eq!(st, StatusCode::FORBIDDEN);
        let (st, _) = json_call(&app, "POST", "/api/v1/books/fathul-qarib/chapters/map", None, Some(token)).await;
        assert_eq!(st, StatusCode::FORBIDDEN);

        let (st, conv) = json_call(&app, "POST", "/api/v1/ai/conversations", Some(serde_json::json!({"title":"Test AI"})), Some(token)).await;
        assert_eq!(st, StatusCode::CREATED);
        let cid = conv["conversation"]["id"].as_str().expect("cid");
        let (st, _) = json_call(
            &app,
            "POST",
            &format!("/api/v1/ai/conversations/{cid}/messages"),
            Some(serde_json::json!({"question":"Apa syarat wudhu?"})),
            Some(token),
        )
        .await;
        assert_eq!(st, StatusCode::FORBIDDEN);

        // Setelah checkout Pro AI -> semua endpoint AI aktif
        let (st, _) = json_call(
            &app,
            "POST",
            "/api/v1/payments/checkout",
            Some(serde_json::json!({
                "customer_name":"Free Reader",
                "customer_email":"reader@test.id",
                "phone_country":"+62",
                "phone":"81234567890",
                "payment_method":"qris",
                "plan":"monthly",
                "idempotency_key":"idem-ai-pro-test"
            })),
            Some(token),
        )
        .await;
        assert_eq!(st, StatusCode::OK);

        let (st, _) = json_call(&app, "POST", "/api/v1/books/fathul-qarib/sheets/1/translate", None, Some(token)).await;
        assert_eq!(st, StatusCode::OK);
        let (st, _) = json_call(&app, "POST", "/api/v1/books/fathul-qarib/sheets/1/harakat", None, Some(token)).await;
        assert_eq!(st, StatusCode::OK);
        let (st, body) = json_call(&app, "POST", "/api/v1/books/fathul-qarib/chapters/map", None, Some(token)).await;
        assert_eq!(st, StatusCode::OK);
        assert!(body["chapters"].as_array().map(|a| a.len()).unwrap_or(0) >= 3);
        let (st, _) = json_call(
            &app,
            "POST",
            &format!("/api/v1/ai/conversations/{cid}/messages"),
            Some(serde_json::json!({"question":"Apa syarat wudhu di Fathul Qarib?"})),
            Some(token),
        )
        .await;
        assert_eq!(st, StatusCode::OK);
    }

    #[tokio::test]
    async fn super_admin_bootstrap_rbac_and_catalog_reindex_work() {
        let mut cfg = AppConfig::for_tests();
        cfg.super_admin_email = "boss@moestech.my.id".to_string();
        cfg.super_admin_password = Some("SuperStrongPass123!".to_string());
        let state = AppState::initialize(cfg, None).await.expect("state init");
        let app = build_router(state);

        // 1. Guest & regular user blocked from admin endpoints (401 / 403)
        let (st, _) = json_call(&app, "GET", "/api/v1/admin/overview", None, None).await;
        assert_eq!(st, StatusCode::UNAUTHORIZED);

        let (st, reg) = json_call(
            &app,
            "POST",
            "/api/v1/auth/register",
            Some(serde_json::json!({"name":"Normal User","email":"normal@test.id","password":"password123"})),
            None,
        )
        .await;
        assert_eq!(st, StatusCode::CREATED);
        assert_eq!(reg["user"]["role"], "user");
        let user_token = reg["token"].as_str().expect("user token");
        let normal_user_id = reg["user"]["id"].as_str().expect("uid");

        let (st, _) = json_call(&app, "GET", "/api/v1/admin/overview", None, Some(user_token)).await;
        assert_eq!(st, StatusCode::FORBIDDEN);
        let (st, _) = json_call(&app, "GET", "/api/v1/admin/users", None, Some(user_token)).await;
        assert_eq!(st, StatusCode::FORBIDDEN);

        // 2. Super Admin login succeeds with role == super_admin and tier == pro
        let (st, admin_login) = json_call(
            &app,
            "POST",
            "/api/v1/auth/login",
            Some(serde_json::json!({"email":"boss@moestech.my.id","password":"SuperStrongPass123!"})),
            None,
        )
        .await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(admin_login["user"]["role"], "super_admin");
        assert_eq!(admin_login["user"]["tier"], "pro");
        let admin_token = admin_login["token"].as_str().expect("admin token");
        let admin_id = admin_login["user"]["id"].as_str().expect("admin id");

        // 3. Super Admin cannot delete or demote self
        let (st, _) = json_call(&app, "DELETE", &format!("/api/v1/admin/users/{admin_id}"), None, Some(admin_token)).await;
        assert_eq!(st, StatusCode::BAD_REQUEST);
        let (st, _) = json_call(
            &app,
            "PATCH",
            &format!("/api/v1/admin/users/{admin_id}"),
            Some(serde_json::json!({"role":"user"})),
            Some(admin_token),
        )
        .await;
        assert_eq!(st, StatusCode::BAD_REQUEST);

        // 4. Upgrade normal user to Pro AI and verify
        let (st, patched) = json_call(
            &app,
            "PATCH",
            &format!("/api/v1/admin/users/{normal_user_id}"),
            Some(serde_json::json!({"tier":"pro"})),
            Some(admin_token),
        )
        .await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(patched["user"]["tier"], "pro");

        // 5. Create new book + Arabic page and verify Tantivy search finds it immediately
        let (st, created_book) = json_call(
            &app,
            "POST",
            "/api/v1/admin/books",
            Some(serde_json::json!({
                "title_latin": "Safinatun Najah",
                "title_arabic": "سفينة النجاة",
                "author_name": "Syekh Salim bin Sumair",
                "fan_name": "Fiqih",
                "mazhab": "syafii",
                "initial_pages": [{
                    "sheet_number": 1,
                    "chapter_title": "أركان الإسلام",
                    "content_arabic_raw": "أركان الإسلام خمسة شهادة أن لا إله إلا الله وأن محمدا رسول الله وإقام الصلاة وإيتاء الزكاة",
                    "translation_id_cached": "Rukun Islam ada lima..."
                }]
            })),
            Some(admin_token),
        )
        .await;
        assert_eq!(st, StatusCode::CREATED);
        let new_book_id = created_book["book"]["id"].as_str().expect("book id");
        let new_book_slug = created_book["book"]["slug"].as_str().expect("book slug");

        let (st, search_res) = json_call(
            &app,
            "GET",
            &format!("/api/v1/search/ibarat?q={}&book_id={new_book_id}", "%D8%A3%D8%B1%D9%83%D8%A7%D9%86%20%D8%A7%D9%84%D8%A5%D8%B3%D9%84%D8%A7%D9%85"),
            None,
            Some(admin_token),
        )
        .await;
        assert_eq!(st, StatusCode::OK);
        assert!(search_res["total_matches"].as_u64().unwrap_or(0) >= 1);

        // 6. Runtime settings mask secrets and never expose raw API key
        let (st, settings_res) = json_call(
            &app,
            "PUT",
            "/api/v1/admin/settings",
            Some(serde_json::json!({
                "gemini_api_key": "AIzaSyTestSecretKey9876",
                "announcement_banner": "Korpus Safinatun Najah baru saja ditambahkan!"
            })),
            Some(admin_token),
        )
        .await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(settings_res["gemini_api_key_configured"], true);
        assert_eq!(settings_res["gemini_api_key_masked"], "AIza...9876");
        assert!(!serde_json::to_string(&settings_res).unwrap().contains("AIzaSyTestSecretKey9876"));

        // 7. Bulk pages upload requires Super Admin (403 for normal user, 201 for Super Admin)
        let bulk_payload = serde_json::json!({
            "recompute": true,
            "pages": [
                {
                    "sheet_number": 2,
                    "chapter_title": "فصل في الطهارة",
                    "content_arabic_raw": "الماء الطهور هو الطاهر في نفسه المطهر لغيره",
                    "translation_id_cached": "Air suci menyucikan..."
                },
                {
                    "sheet_number": 3,
                    "chapter_title": "فصل في النجاسة",
                    "content_arabic_raw": "النجاسة كل مستقذر يمنع صحة الصلاة",
                    "translation_id_cached": "Najis adalah setiap benda kotor..."
                }
            ]
        });
        let (st, _) = json_call(
            &app,
            "POST",
            &format!("/api/v1/admin/books/{new_book_id}/pages/bulk"),
            Some(bulk_payload.clone()),
            Some(user_token),
        )
        .await;
        assert_eq!(st, StatusCode::FORBIDDEN);

        let (st, bulk_res) = json_call(
            &app,
            "POST",
            &format!("/api/v1/admin/books/{new_book_id}/pages/bulk"),
            Some(bulk_payload),
            Some(admin_token),
        )
        .await;
        assert_eq!(st, StatusCode::CREATED);
        assert_eq!(bulk_res["inserted"], 2);

        let (st, updated_book_detail) = json_call(
            &app,
            "GET",
            &format!("/api/v1/books/{new_book_slug}"),
            None,
            None,
        )
        .await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(updated_book_detail["book"]["total_digital_sheets"], 3);

        // 8. Delete created test book cleanly
        let (st, del_book) = json_call(&app, "DELETE", &format!("/api/v1/admin/books/{new_book_id}"), None, Some(admin_token)).await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(del_book["deleted"], true);
    }
}
