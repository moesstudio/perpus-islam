/// Menormalkan teks Arab agar pencarian ibarat lintas kitab akurat meski pengguna
/// tidak mengetik harakat atau memakai variasi huruf hamzah/alif/ta marbutah.
pub fn normalize_arabic(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut last_was_space = true;

    for ch in input.chars() {
        // Hapus harakat, tasykil, tanda waqaf Al-Quran, dan tatwil (kashida)
        if matches!(
            ch,
            '\u{064B}'..='\u{065F}' | '\u{0670}' | '\u{06D6}'..='\u{06ED}' | '\u{0640}'
        ) {
            continue;
        }

        let mapped = match ch {
            'أ' | 'إ' | 'آ' | 'ٱ' => 'ا',
            'ة' => 'ه',
            'ى' => 'ي',
            'ؤ' => 'و',
            'ئ' => 'ي',
            // Ganti tanda baca Arab & Latin dengan spasi agar batas kata tetap bersih
            '،' | '؛' | '؟' | '«' | '»' | 'ـ' | '.' | ',' | ':' | ';' | '!' | '?' | '('
            | ')' | '[' | ']' | '{' | '}' | '"' | '\'' | '/' | '\\' | '-' | '‑' => ' ',
            other if other.is_whitespace() => ' ',
            other => other,
        };

        if mapped == ' ' {
            if !last_was_space {
                out.push(' ');
                last_was_space = true;
            }
        } else {
            out.push(mapped);
            last_was_space = false;
        }
    }

    if out.ends_with(' ') {
        out.pop();
    }
    out
}

#[cfg(test)]
mod tests {
    use super::normalize_arabic;

    #[test]
    fn strips_harakat_and_tatweel() {
        let vocalized = "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ";
        assert_eq!(normalize_arabic(vocalized), "الحمد لله رب العالمين");

        let kashida = "الــصَّــلَاةُ";
        assert_eq!(normalize_arabic(kashida), "الصلاه");
    }

    #[test]
    fn normalizes_alef_hamzah_and_ta_marbutah() {
        let text = "أَحْكَامُ الطَّهَارَةِ وَالصَّلَاةِ إِلَى الْمَصْلَحَةِ";
        let expected = "احكام الطهاره والصلاه الي المصلحه";
        assert_eq!(normalize_arabic(text), expected);
    }

    #[test]
    fn matches_multi_word_ibarat_across_variants() {
        let book_text = normalize_arabic("فَصْلٌ: شُرُوطُ الصَّلَاةِ خَمْسَةُ أَشْيَاءَ");
        let query = normalize_arabic("شروط الصلاة");
        assert!(book_text.contains(&query));
    }
}
