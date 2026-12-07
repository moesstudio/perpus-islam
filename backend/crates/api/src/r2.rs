use anyhow::Result;
use serde::{Deserialize, Serialize};
use turats_core::models::{Book, BookPage};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct R2Chapter {
    pub title: String,
    pub sheet: i32,
    pub page: i32,
    #[serde(default)]
    pub volume: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct R2BookMeta {
    pub total_sheets: i32,
    pub chunk_size: i32,
    #[serde(default)]
    pub chapters: Vec<R2Chapter>,
}

pub fn is_r2_book(book: &Book) -> bool {
    book.source_info.starts_with("r2:")
}

fn r2_client() -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()?)
}

pub async fn fetch_r2_meta(base_url: &str, slug: &str) -> Result<R2BookMeta> {
    let url = format!("{}/books/{}/meta.json", base_url.trim_end_matches('/'), slug);
    let resp = r2_client()?.get(&url).send().await?.error_for_status()?;
    Ok(resp.json::<R2BookMeta>().await?)
}

pub async fn fetch_r2_chunk(base_url: &str, slug: &str, chunk_idx: i32) -> Result<Vec<BookPage>> {
    let url = format!(
        "{}/books/{}/chunk-{:04}.json",
        base_url.trim_end_matches('/'),
        slug,
        chunk_idx.max(1)
    );
    let resp = r2_client()?.get(&url).send().await?.error_for_status()?;
    Ok(resp.json::<Vec<BookPage>>().await?)
}

pub async fn fetch_r2_pages_window(
    base_url: &str,
    slug: &str,
    req_sheet: i32,
) -> Result<(Vec<BookPage>, i32, Vec<R2Chapter>)> {
    let meta = fetch_r2_meta(base_url, slug).await?;
    let total = meta.total_sheets.max(1);
    let clamped = req_sheet.clamp(1, total);
    let chunk_size = meta.chunk_size.max(1);
    let chunk_idx = ((clamped - 1) / chunk_size) + 1;
    let pages = fetch_r2_chunk(base_url, slug, chunk_idx).await?;
    Ok((pages, total, meta.chapters))
}

pub async fn fetch_r2_sheet(base_url: &str, slug: &str, sheet: i32) -> Result<Option<BookPage>> {
    let meta = fetch_r2_meta(base_url, slug).await?;
    let chunk_size = meta.chunk_size.max(1);
    let target_sheet = sheet.max(1);
    let chunk_idx = ((target_sheet - 1) / chunk_size) + 1;
    let pages = fetch_r2_chunk(base_url, slug, chunk_idx).await?;
    Ok(pages.into_iter().find(|p| p.sheet_number == target_sheet))
}
