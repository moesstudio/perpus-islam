use anyhow::Result;
use serde::Serialize;
use tantivy::collector::TopDocs;
use tantivy::query::{BooleanQuery, Occur, Query, QueryParser, TermQuery};
use tantivy::schema::{Field, IndexRecordOption, Schema, Value, STORED, STRING, TEXT};
use tantivy::{doc, Index, IndexReader, ReloadPolicy, Term};
use turats_core::arabic::normalize_arabic;
use turats_core::models::{Book, BookPage};

#[derive(Debug, Clone, Serialize)]
pub struct SearchHit {
    pub book_id: String,
    pub slug: String,
    pub title_latin: String,
    pub title_arabic: String,
    pub fan_slug: String,
    pub access_tier: String,
    pub volume_number: i32,
    pub page_number: i32,
    pub sheet_number: i32,
    pub excerpt: String,
    pub score: f32,
}

pub struct TuratsSearchIndex {
    index: Index,
    reader: IndexReader,
    f_book_id: Field,
    f_slug: Field,
    f_title_latin: Field,
    f_title_arabic: Field,
    f_fan_slug: Field,
    f_access_tier: Field,
    f_volume: Field,
    f_page: Field,
    f_sheet: Field,
    f_raw: Field,
    f_norm: Field,
}

impl TuratsSearchIndex {
    pub fn build_in_ram(books: &[Book], pages: &[BookPage]) -> Result<Self> {
        let mut builder = Schema::builder();
        let f_book_id = builder.add_text_field("book_id", STRING | STORED);
        let f_slug = builder.add_text_field("slug", STRING | STORED);
        let f_title_latin = builder.add_text_field("title_latin", STORED);
        let f_title_arabic = builder.add_text_field("title_arabic", STORED);
        let f_fan_slug = builder.add_text_field("fan_slug", STRING | STORED);
        let f_access_tier = builder.add_text_field("access_tier", STRING | STORED);
        let f_volume = builder.add_u64_field("volume_number", STORED);
        let f_page = builder.add_u64_field("page_number", STORED);
        let f_sheet = builder.add_u64_field("sheet_number", STORED);
        let f_raw = builder.add_text_field("content_arabic_raw", STORED);
        let f_norm = builder.add_text_field("content_arabic_normalized", TEXT);
        let schema = builder.build();

        let index = Index::create_in_ram(schema);
        let mut writer = index.writer(25_000_000)?;

        for page in pages {
            let Some(book) = books.iter().find(|b| b.id == page.book_id) else {
                continue;
            };
            let base_norm = if page.content_arabic_normalized.is_empty() {
                normalize_arabic(&page.content_arabic_raw)
            } else {
                page.content_arabic_normalized.clone()
            };
            let norm = expand_arabic_conjunctions(&base_norm);
            writer.add_document(doc!(
                f_book_id => book.id.as_str(),
                f_slug => book.slug.as_str(),
                f_title_latin => book.title_latin.as_str(),
                f_title_arabic => book.title_arabic.as_str(),
                f_fan_slug => book.fan_slug.as_str(),
                f_access_tier => book.access_tier.as_str(),
                f_volume => page.volume_number as u64,
                f_page => page.page_number as u64,
                f_sheet => page.sheet_number as u64,
                f_raw => page.content_arabic_raw.as_str(),
                f_norm => norm,
            ))?;
        }

        writer.commit()?;
        let reader = index
            .reader_builder()
            .reload_policy(ReloadPolicy::Manual)
            .try_into()?;

        Ok(Self {
            index,
            reader,
            f_book_id,
            f_slug,
            f_title_latin,
            f_title_arabic,
            f_fan_slug,
            f_access_tier,
            f_volume,
            f_page,
            f_sheet,
            f_raw,
            f_norm,
        })
    }

    pub fn search_ibarat(
        &self,
        query_raw: &str,
        fan_slug: Option<&str>,
        book_id: Option<&str>,
        limit: usize,
    ) -> Result<Vec<SearchHit>> {
        let normalized = normalize_arabic(query_raw);
        let tokens: Vec<&str> = normalized
            .split_whitespace()
            .filter(|w| !w.is_empty())
            .collect();
        if tokens.is_empty() {
            return Ok(Vec::new());
        }

        let searcher = self.reader.searcher();
        let mut parser = QueryParser::for_index(&self.index, vec![self.f_norm]);
        if tokens.len() >= 2 {
            parser.set_conjunction_by_default();
        }
        let text_query = parser.parse_query(&tokens.join(" "))?;

        let mut clauses: Vec<(Occur, Box<dyn Query>)> = vec![(Occur::Must, text_query)];
        if let Some(fan) = fan_slug.filter(|s| !s.is_empty() && *s != "all") {
            clauses.push((
                Occur::Must,
                Box::new(TermQuery::new(
                    Term::from_field_text(self.f_fan_slug, fan),
                    IndexRecordOption::Basic,
                )),
            ));
        }
        if let Some(bid) = book_id.filter(|s| !s.is_empty()) {
            clauses.push((
                Occur::Must,
                Box::new(TermQuery::new(
                    Term::from_field_text(self.f_book_id, bid),
                    IndexRecordOption::Basic,
                )),
            ));
        }

        let full_query = BooleanQuery::new(clauses);
        let top_docs = searcher.search(&full_query, &TopDocs::with_limit(limit.max(1)))?;
        let mut hits = Vec::with_capacity(top_docs.len());

        for (score, doc_addr) in top_docs {
            let doc: tantivy::TantivyDocument = searcher.doc(doc_addr)?;
            let raw_text = doc
                .get_first(self.f_raw)
                .and_then(|v| v.as_str())
                .unwrap_or("");
            hits.push(SearchHit {
                book_id: doc_str(&doc, self.f_book_id),
                slug: doc_str(&doc, self.f_slug),
                title_latin: doc_str(&doc, self.f_title_latin),
                title_arabic: doc_str(&doc, self.f_title_arabic),
                fan_slug: doc_str(&doc, self.f_fan_slug),
                access_tier: doc_str(&doc, self.f_access_tier),
                volume_number: doc_u64(&doc, self.f_volume) as i32,
                page_number: doc_u64(&doc, self.f_page) as i32,
                sheet_number: doc_u64(&doc, self.f_sheet) as i32,
                excerpt: make_excerpt(raw_text, 210),
                score,
            });
        }

        Ok(hits)
    }

    /// Mendukung pertanyaan berbahasa Indonesia maupun Arab untuk RAG Tanya AI.
    pub fn search_rag(
        &self,
        question: &str,
        scope_book_id: Option<&str>,
        limit: usize,
    ) -> Result<Vec<SearchHit>> {
        let lower = question.to_lowercase();
        let mut arabic_terms: Vec<&str> = Vec::new();

        let mappings: &[(&str, &str)] = &[
            ("wudhu", "الوضوء"),
            ("wudu", "الوضوء"),
            ("batal", "ينقض نواقض"),
            ("shalat", "الصلاة"),
            ("sholat", "الصلاة"),
            ("salat", "الصلاة"),
            ("niat", "النية النيات"),
            ("fail", "الفاعل"),
            ("fa'il", "الفاعل"),
            ("i'rab", "الإعراب"),
            ("irab", "الإعراب"),
            ("kursi", "الكرسي"),
            ("fatihah", "الفاتحة"),
            ("ikhlas", "الإخلاص"),
            ("taubat", "التوبة"),
            ("ilmu", "العلم"),
            ("sabar", "الصبر"),
            ("air", "الماء"),
            ("zakat", "الزكاة"),
            ("puasa", "الصوم"),
            ("adab", "الأدب"),
            ("masjid", "المسجد"),
            ("ikhlas", "الإخلاص"),
            ("syubhat", "الشبهات"),
            ("mubtada", "المبتدأ"),
            ("khabar", "الخبر"),
            ("qawaid", "القاعدة"),
            ("kaidah", "القاعدة"),
        ];

        for (id_kw, ar_kw) in mappings {
            if lower.contains(id_kw) {
                arabic_terms.push(*ar_kw);
            }
        }

        let direct_arabic = normalize_arabic(question);
        let combined = if arabic_terms.is_empty() && direct_arabic.is_empty() {
            "الوضوء الصلاة العلم النية".to_string()
        } else {
            format!("{} {}", direct_arabic, arabic_terms.join(" "))
        };

        let normalized = normalize_arabic(&combined);
        let searcher = self.reader.searcher();
        let parser = QueryParser::for_index(&self.index, vec![self.f_norm]);
        let text_query = parser.parse_query(&normalized)?;

        let mut clauses: Vec<(Occur, Box<dyn Query>)> = vec![(Occur::Must, text_query)];
        if let Some(bid) = scope_book_id {
            clauses.push((
                Occur::Must,
                Box::new(TermQuery::new(
                    Term::from_field_text(self.f_book_id, bid),
                    IndexRecordOption::Basic,
                )),
            ));
        }

        let full_query = BooleanQuery::new(clauses);
        let top_docs = searcher.search(&full_query, &TopDocs::with_limit(limit.max(1)))?;
        let mut hits = Vec::with_capacity(top_docs.len());

        for (score, doc_addr) in top_docs {
            let doc: tantivy::TantivyDocument = searcher.doc(doc_addr)?;
            let raw_text = doc
                .get_first(self.f_raw)
                .and_then(|v| v.as_str())
                .unwrap_or("");
            hits.push(SearchHit {
                book_id: doc_str(&doc, self.f_book_id),
                slug: doc_str(&doc, self.f_slug),
                title_latin: doc_str(&doc, self.f_title_latin),
                title_arabic: doc_str(&doc, self.f_title_arabic),
                fan_slug: doc_str(&doc, self.f_fan_slug),
                access_tier: doc_str(&doc, self.f_access_tier),
                volume_number: doc_u64(&doc, self.f_volume) as i32,
                page_number: doc_u64(&doc, self.f_page) as i32,
                sheet_number: doc_u64(&doc, self.f_sheet) as i32,
                excerpt: make_excerpt(raw_text, 220),
                score,
            });
        }

        Ok(hits)
    }
}

fn doc_str(doc: &tantivy::TantivyDocument, field: Field) -> String {
    doc.get_first(field)
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string()
}

fn doc_u64(doc: &tantivy::TantivyDocument, field: Field) -> u64 {
    doc.get_first(field).and_then(|v| v.as_u64()).unwrap_or(0)
}

fn make_excerpt(text: &str, max_chars: usize) -> String {
    let mut out = String::new();
    for (idx, ch) in text.chars().enumerate() {
        if idx >= max_chars {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}

/// Menambah varian tanpa huruf sambung 'و' di awal kata panjang (>= 4 huruf)
/// agar pencarian seperti "فروض الوضوء" tetap cocok dengan "وفروض الوضوء".
fn expand_arabic_conjunctions(normalized: &str) -> String {
    let mut tokens: Vec<String> = Vec::new();
    for word in normalized.split_whitespace() {
        tokens.push(word.to_string());
        if word.chars().count() >= 4 {
            if let Some(stripped) = word.strip_prefix('و') {
                tokens.push(stripped.to_string());
            }
        }
    }
    tokens.join(" ")
}

#[cfg(test)]
mod tests {
    use super::TuratsSearchIndex;
    use turats_core::seed::build_seed_catalog;

    #[test]
    fn tantivy_finds_unvocalized_arabic_ibarat() {
        let catalog = build_seed_catalog();
        let idx = TuratsSearchIndex::build_in_ram(&catalog.books, &catalog.pages)
            .expect("build index");
        let hits = idx
            .search_ibarat("فروض الوضوء", None, None, 8)
            .expect("search");
        assert!(!hits.is_empty(), "expected matches for فروض الوضوء");
        assert!(hits.iter().any(|h| h.slug == "fathul-qarib"));
    }

    #[test]
    fn tantivy_rag_scopes_to_single_book() {
        let catalog = build_seed_catalog();
        let idx = TuratsSearchIndex::build_in_ram(&catalog.books, &catalog.pages)
            .expect("build index");
        let hits = idx
            .search_rag("Apa yang membatalkan wudhu", Some("book-fathul-qarib"), 4)
            .expect("rag search");
        assert!(!hits.is_empty());
        assert!(hits.iter().all(|h| h.book_id == "book-fathul-qarib"));
    }
}
