use turats_core::models::{Book, BookPage};

/// Menghasilkan dokumen PDF 1.4 valid secara deterministik tanpa dependensi eksternal,
/// sehingga mode Pembaca PDF.js dan unduhan .pdf berfungsi offline maupun sebelum
/// berkas pindaian R2 disambungkan.
pub fn generate_book_pdf(book: &Book, pages: &[&BookPage]) -> Vec<u8> {
    let page_list: Vec<Option<&BookPage>> = if pages.is_empty() {
        vec![None]
    } else {
        pages.iter().copied().map(Some).collect()
    };
    let page_count = page_list.len();

    // Objek PDF:
    // 1: Catalog
    // 2: Pages
    // 3: Font Regular (/F1 Helvetica)
    // 4: Font Bold (/F2 Helvetica-Bold)
    // Setiap halaman k (0..N) punya: Page object (5 + 2*k), Content stream (6 + 2*k)
    let first_page_id = 5usize;
    let total_objects = 4 + page_count * 2;
    let mut offsets: Vec<usize> = vec![0; total_objects + 1];
    let mut buf: Vec<u8> = Vec::with_capacity(4096 + page_count * 1024);

    buf.extend_from_slice(b"%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

    // 1: Catalog
    offsets[1] = buf.len();
    buf.extend_from_slice(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

    // 2: Pages
    offsets[2] = buf.len();
    let kids: String = (0..page_count)
        .map(|k| format!("{} 0 R", first_page_id + k * 2))
        .collect::<Vec<_>>()
        .join(" ");
    buf.extend_from_slice(
        format!("2 0 obj\n<< /Type /Pages /Kids [{kids}] /Count {page_count} >>\nendobj\n")
            .as_bytes(),
    );

    // 3: Font Regular
    offsets[3] = buf.len();
    buf.extend_from_slice(
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
    );

    // 4: Font Bold
    offsets[4] = buf.len();
    buf.extend_from_slice(
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
    );

    for (k, maybe_page) in page_list.iter().enumerate() {
        let page_obj_id = first_page_id + k * 2;
        let content_obj_id = page_obj_id + 1;

        offsets[page_obj_id] = buf.len();
        buf.extend_from_slice(
            format!(
                "{page_obj_id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {content_obj_id} 0 R >>\nendobj\n"
            )
            .as_bytes(),
        );

        let stream = build_page_stream(book, *maybe_page, k + 1, page_count);
        offsets[content_obj_id] = buf.len();
        buf.extend_from_slice(
            format!(
                "{content_obj_id} 0 obj\n<< /Length {} >>\nstream\n{}\nendstream\nendobj\n",
                stream.len(),
                stream
            )
            .as_bytes(),
        );
    }

    let xref_offset = buf.len();
    buf.extend_from_slice(format!("xref\n0 {}\n", total_objects + 1).as_bytes());
    buf.extend_from_slice(b"0000000000 65535 f \n");
    for off in offsets.iter().skip(1) {
        buf.extend_from_slice(format!("{off:010} 00000 n \n").as_bytes());
    }
    buf.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n",
            total_objects + 1,
            xref_offset
        )
        .as_bytes(),
    );

    buf
}

fn build_page_stream(book: &Book, page: Option<&BookPage>, index: usize, total: usize) -> String {
    let mut ops = String::new();
    // Latar kertas hangat lembut + bingkai tipis halaman
    ops.push_str("0.985 0.976 0.949 rg\n0 0 595 842 re f\n");
    ops.push_str("0.84 0.80 0.72 RG\n1 w\n36 42 523 758 re S\n");
    ops.push_str("0.08 0.14 0.22 rg\n");

    // Judul kitab
    let title = pdf_escape(&book.title_latin);
    ops.push_str(&format!("BT\n/F2 16 Tf\n56 764 Td\n({title}) Tj\nET\n"));

    // Subjudul pengarang & fan
    let meta = pdf_escape(&format!(
        "{} | {} | Mazhab {} | {}",
        book.author_name, book.fan_name, book.mazhab, book.edition_info
    ));
    ops.push_str(&format!("BT\n/F1 10 Tf\n56 742 Td\n({meta}) Tj\nET\n"));

    // Garis pemisah header
    ops.push_str("0.75 0.72 0.66 RG\n0.75 w\n56 728 m 539 728 l S\n");

    match page {
        Some(p) => {
            let loc = pdf_escape(&format!(
                "Juz {} - Halaman {} (Lembar digital {} / {})",
                p.volume_number, p.page_number, p.sheet_number, total
            ));
            ops.push_str(&format!("BT\n/F2 11 Tf\n56 704 Td\n({loc}) Tj\nET\n"));

            let mut body_lines = Vec::new();
            body_lines.push("Ringkasan Makna & Terjemah Halaman:".to_string());
            body_lines.extend(wrap_ascii_lines(&p.translation_id_cached, 76));
            body_lines.push(String::new());
            body_lines.push(format!("Sumber: {}", book.source_info));
            body_lines.push(format!("Catatan Edisi: {}", book.relation_note));
            body_lines.push(format!("Lisensi: {}", book.license_note));

            let mut y = 672i32;
            for line in body_lines {
                if y < 90 {
                    break;
                }
                let esc = pdf_escape(&line);
                ops.push_str(&format!("BT\n/F1 11 Tf\n56 {y} Td\n({esc}) Tj\nET\n"));
                y -= 18;
            }
        }
        None => {
            let empty_msg = pdf_escape("Edisi metadata kitab. Hubungkan korpus atau berkas R2 untuk konten lengkap.");
            ops.push_str(&format!("BT\n/F1 11 Tf\n56 690 Td\n({empty_msg}) Tj\nET\n"));
        }
    }

    // Footer
    let footer = pdf_escape(&format!(
        "Perpus Islam - Edisi Makna & Ringkasan | Hal. {index} / {total}"
    ));
    ops.push_str(&format!("BT\n/F1 9 Tf\n56 58 Td\n({footer}) Tj\nET"));
    ops
}

fn sanitize_winansi(input: &str) -> String {
    input
        .chars()
        .map(|c| match c {
            ' '..='~' => c,
            '\n' | '\r' | '\t' => ' ',
            '’' | '‘' => '\'',
            '“' | '”' => '"',
            '–' | '—' => '-',
            _ => ' ',
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn pdf_escape(input: &str) -> String {
    let clean = sanitize_winansi(input);
    let mut out = String::with_capacity(clean.len());
    for c in clean.chars() {
        match c {
            '(' => out.push_str("\\("),
            ')' => out.push_str("\\)"),
            '\\' => out.push_str("\\\\"),
            _ => out.push(c),
        }
    }
    out
}

fn wrap_ascii_lines(input: &str, max_chars: usize) -> Vec<String> {
    let clean = sanitize_winansi(input);
    let mut lines = Vec::new();
    let mut current = String::new();
    for word in clean.split_whitespace() {
        if current.is_empty() {
            current.push_str(word);
        } else if current.len() + 1 + word.len() <= max_chars {
            current.push(' ');
            current.push_str(word);
        } else {
            lines.push(current);
            current = word.to_string();
        }
    }
    if !current.is_empty() {
        lines.push(current);
    }
    lines
}

#[cfg(test)]
mod tests {
    use super::*;
    use turats_core::seed::build_seed_catalog;

    #[test]
    fn generated_pdf_has_valid_header_xref_and_page_count() {
        let seed = build_seed_catalog();
        let book = &seed.books[0];
        let pages: Vec<&BookPage> = seed.pages.iter().filter(|p| p.book_id == book.id).collect();
        let bytes = generate_book_pdf(book, &pages);
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.starts_with("%PDF-1.4\n"));
        assert!(text.ends_with("%%EOF\n"));
        assert!(text.contains(&format!("/Count {}", pages.len())));
        assert!(text.contains(&format!("/Size {}", 4 + pages.len() * 2 + 1)));
    }
}
