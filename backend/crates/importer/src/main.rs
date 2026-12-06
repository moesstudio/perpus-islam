use std::env;
use std::fs;
use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use turats_core::arabic::normalize_arabic;

#[derive(Debug, Serialize, Deserialize)]
struct CorpusBookInput {
    slug: String,
    title_latin: String,
    title_arabic: String,
    pages: Vec<CorpusPageInput>,
}

#[derive(Debug, Serialize, Deserialize)]
struct CorpusPageInput {
    volume: i32,
    page: i32,
    chapter_title: Option<String>,
    text_arabic: String,
}

fn main() -> Result<()> {
    let args: Vec<String> = env::args().collect();
    if args.iter().any(|a| a == "--sample") {
        let sample = CorpusBookInput {
            slug: "contoh-kitab".to_string(),
            title_latin: "Contoh Kitab Turats".to_string(),
            title_arabic: "مثال كتاب التراث".to_string(),
            pages: vec![CorpusPageInput {
                volume: 1,
                page: 1,
                chapter_title: Some("المقدمة".to_string()),
                text_arabic: "بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ".to_string(),
            }],
        };
        println!("{}", serde_json::to_string_pretty(&sample)?);
        return Ok(());
    }

    let input_path = args
        .windows(2)
        .find(|w| w[0] == "--input")
        .map(|w| w[1].as_str());

    let Some(path) = input_path else {
        println!("Pemakaian: turats-importer --input <korpus.json> | --sample");
        return Ok(());
    };

    let raw = fs::read_to_string(path).with_context(|| format!("gagal membaca {path}"))?;
    let books: Vec<CorpusBookInput> =
        serde_json::from_str(&raw).context("format JSON korpus tidak valid")?;

    let mut total_pages = 0usize;
    for book in &books {
        if book.slug.trim().is_empty() {
            bail!("slug kitab tidak boleh kosong");
        }
        for page in &book.pages {
            if page.volume < 1 || page.page < 1 {
                bail!("nomor jilid/halaman tidak valid pada {}", book.slug);
            }
            let _normalized = normalize_arabic(&page.text_arabic);
            total_pages += 1;
        }
    }

    println!(
        "Impor terverifikasi: {} kitab, {} halaman siap diindeks ke PostgreSQL & Tantivy.",
        books.len(),
        total_pages
    );
    Ok(())
}
