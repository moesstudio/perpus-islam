use std::sync::Arc;
use std::time::Duration;

use chrono::Utc;

use crate::state::{AppState, DeadLetterRecord};

pub fn spawn_background_jobs(state: Arc<AppState>) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(6 * 3600));
        loop {
            interval.tick().await;
            if let Err(err) = run_cleanup_cycle(&state).await {
                tracing::error!("cleanup job failed: {err}");
                let mut store = state.store.write().await;
                store.dead_letters.push(DeadLetterRecord {
                    job_name: "periodic_cleanup".to_string(),
                    error_message: err.to_string(),
                    failed_at: Utc::now(),
                });
                state.persist_snapshot(&store);
            }
        }
    });
}

pub async fn run_cleanup_cycle(state: &AppState) -> anyhow::Result<()> {
    let now = Utc::now();
    let cutoff = now - chrono::Duration::days(7);

    let mut store = state.store.write().await;
    store.sessions.retain(|s| s.expires_at > now);
    store
        .password_reset_tokens
        .retain(|t| t.used_at.is_none() && t.expires_at > now);
    store.oauth_states.retain(|o| o.expires_at > now);

    let active_conv_ids: std::collections::HashSet<_> = store
        .ai_conversations
        .iter()
        .filter(|c| c.expires_at > now)
        .map(|c| c.id)
        .collect();
    store
        .ai_conversations
        .retain(|c| active_conv_ids.contains(&c.id));
    store
        .ai_messages
        .retain(|m| active_conv_ids.contains(&m.conversation_id));

    for entries in store.rate_limits.values_mut() {
        entries.retain(|ts| *ts > cutoff);
    }
    store.rate_limits.retain(|_, v| !v.is_empty());

    state.persist_snapshot(&store);
    drop(store);

    if let Some(pool) = &state.db_pool {
        sqlx::query("DELETE FROM ai_conversations WHERE expires_at < now()")
            .execute(pool)
            .await?;
        sqlx::query("DELETE FROM user_sessions WHERE expires_at < now() - interval '7 days'")
            .execute(pool)
            .await?;
    }

    Ok(())
}
