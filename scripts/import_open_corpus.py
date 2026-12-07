#!/usr/bin/env python3
"""
Importer korpus Islam domain publik resmi (Al-Quran 114 Surat, Tafsir al-Jalalain,
Kutubut Tis'ah + Hadits Pesantren populer) ke format SQL batch atau PostgreSQL langsung.

Sumber resmi (MIT / Domain Publik):
- Al-Quran + Terjemah Indonesia: quran-json (jsDelivr)
- Tafsir al-Jalalain: spa5k/tafsir_api (jsDelivr)
- Kutubus Sittah & Muwaththa' (Arab + Terjemah Indonesia): fawazahmed0/hadith-api (jsDelivr)
- Riyadush Shalihin, Bulughul Maram, Al-Adab al-Mufrad, Sunan ad-Darimi: AhmedBaset/hadith-json (jsDelivr)
"""

from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

USER_AGENT = "PerpusIslamCorpusImporter/1.0"
CACHE_DIR: Path | None = Path("/tmp/perpus_corpus_cache")
CACHE_LOCK = threading.Lock()

# Normalisasi Arab identik dengan backend/crates/core/src/arabic.rs
RE_HARAKAT_TATWEEL = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200f\u200e]")
RE_NON_SPACE_PUNCT = re.compile(r"[^\w\s\u0600-\u06FF]")
RE_SPACES = re.compile(r"\s+")


def normalize_arabic(text: str) -> str:
    s = RE_HARAKAT_TATWEEL.sub("", text)
    s = (
        s.replace("أ", "ا")
        .replace("إ", "ا")
        .replace("آ", "ا")
        .replace("ٱ", "ا")
        .replace("ى", "ي")
        .replace("ة", "ه")
        .replace("ؤ", "و")
        .replace("ئ", "ي")
    )
    s = RE_NON_SPACE_PUNCT.sub(" ", s)
    return RE_SPACES.sub(" ", s).strip()


def fetch_json(url: str, timeout: int = 45, retries: int = 5) -> Any:
    cache_path: Path | None = None
    if CACHE_DIR is not None:
        key = hashlib.sha256(url.encode("utf-8")).hexdigest()[:24]
        cache_path = CACHE_DIR / f"{key}.json"
        if cache_path.exists():
            try:
                return json.loads(cache_path.read_text(encoding="utf-8"))
            except Exception:
                pass

    last_err: Exception | None = None
    for attempt in range(retries):
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8")
                parsed = json.loads(raw)
                if cache_path is not None:
                    with CACHE_LOCK:
                        CACHE_DIR.mkdir(parents=True, exist_ok=True)
                        tmp = cache_path.with_suffix(f".{threading.get_ident()}.tmp")
                        tmp.write_text(raw, encoding="utf-8")
                        tmp.replace(cache_path)
                return parsed
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
            last_err = exc
            time.sleep(1.0 * (attempt + 1))
    raise RuntimeError(f"Gagal mengunduh {url}: {last_err}")


def sql_str(val: str) -> str:
    return "'" + val.replace("\x00", "").replace("'", "''") + "'"


def chunked(items: list[Any], size: int) -> list[list[Any]]:
    return [items[i : i + size] for i in range(0, len(items), size)]


def build_quran_corpus() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    print("[1/4] Mengunduh Al-Quran 114 surat (Arab + Terjemah Indonesia)...")
    surahs = fetch_json("https://cdn.jsdelivr.net/npm/quran-json@3.1.2/dist/quran_id.json")
    pages: list[dict[str, Any]] = []
    for s in surahs:
        sid = int(s["id"])
        chapter = f"سورة {s['name']} ({s['transliteration']})"
        ar_lines = []
        id_lines = []
        for v in s.get("verses", []):
            vid = v["id"]
            ar_lines.append(f"{v['text']} ﴿{vid}﴾")
            id_lines.append(f"[{vid}] {v['translation']}")
        ar_text = "\n".join(ar_lines)
        tr_text = "\n".join(id_lines)
        pages.append(
            {
                "id": f"alquran-s{sid}",
                "book_id": "book-alquran-id",
                "volume_number": 1,
                "page_number": sid,
                "sheet_number": sid,
                "chapter_title": chapter,
                "content_arabic_raw": ar_text,
                "content_arabic_normalized": normalize_arabic(ar_text),
                "has_harakat": True,
                "content_with_harakat_cached": "",
                "translation_id_cached": tr_text,
            }
        )

    book = {
        "id": "book-alquran-id",
        "slug": "al-quran-al-karim",
        "title_latin": "Al-Quran al-Karim & Terjemah",
        "title_arabic": "القرآن الكريم",
        "author_id": "auth-kalamullah",
        "author_slug": "mushaf-madinah",
        "author_name": "Mushaf Utsmani (114 Surat)",
        "author_arabic": "المصحف الشريف",
        "author_bio": "Al-Quran al-Karim 30 Juz 114 Surat lengkap dengan harakat dan terjemahan bahasa Indonesia.",
        "fan_id": "fan-tafsir",
        "fan_slug": "tafsir",
        "fan_name": "Tafsir",
        "mazhab": "general",
        "edition_info": "114 Surat Lengkap · Rasm Utsmani & Terjemah Indonesia",
        "source_info": "quran-json (Open Domain / MIT)",
        "read_count": 9950,
        "is_featured": True,
    }
    return book, pages


def build_jalalain_corpus() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    print("[2/4] Mengunduh Tafsir al-Jalalain (114 surat)...")

    def fetch_surah(sid: int) -> tuple[int, list[dict[str, Any]]]:
        url = f"https://raw.githubusercontent.com/spa5k/tafsir_api/main/tafsir/ar-tafsir-al-jalalayn/{sid}.json"
        data = fetch_json(url, timeout=30)
        ayahs = data if isinstance(data, list) else data.get("ayahs", [])
        return sid, ayahs

    results: dict[int, list[dict[str, Any]]] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        for sid, ayahs in pool.map(fetch_surah, range(1, 115)):
            results[sid] = ayahs

    pages: list[dict[str, Any]] = []
    sheet = 1
    for sid in range(1, 115):
        ayahs = sorted(results.get(sid, []), key=lambda a: int(a.get("ayah", 0)))
        if not ayahs:
            continue
        # Bagi surat panjang maksimal 40 ayat per lembar agar ringan di pembaca
        for part_idx, grp in enumerate(chunked(ayahs, 40), start=1):
            suffix = f" ({part_idx})" if len(ayahs) > 40 else ""
            ar_text = "\n".join(
                f"({a.get('ayah', '')}) {str(a.get('text', '')).strip()}"
                for a in grp
                if str(a.get("text", "")).strip()
            )
            if not ar_text:
                continue
            pages.append(
                {
                    "id": f"jalalain-s{sheet}",
                    "book_id": "book-tafsir-jalalain",
                    "volume_number": 1 if sid <= 18 else 2,
                    "page_number": sheet,
                    "sheet_number": sheet,
                    "chapter_title": f"تفسير سورة {sid}{suffix}",
                    "content_arabic_raw": ar_text,
                    "content_arabic_normalized": normalize_arabic(ar_text),
                    "has_harakat": True,
                    "content_with_harakat_cached": "",
                    "translation_id_cached": f"Tafsir al-Jalalain Surat ke-{sid}{suffix} (gunakan fitur Terjemah Pro AI per lembar jika diperlukan).",
                }
            )
            sheet += 1

    book = {
        "id": "book-tafsir-jalalain",
        "slug": "tafsir-al-jalalain-lengkap",
        "title_latin": "Tafsir al-Jalalain (114 Surat Lengkap)",
        "title_arabic": "تفسير الجلالين",
        "author_id": "auth-jalalain",
        "author_slug": "jalaluddin-al-mahalli-as-suyuthi",
        "author_name": "Al-Mahalli & As-Suyuthi",
        "author_arabic": "جلال الدين المحلي وجلال الدين السيوطي",
        "author_bio": "Dua ulama tafsir mazhab Syafi'i penyusun Tafsir al-Jalalain yang sangat populer di pesantren.",
        "fan_id": "fan-tafsir",
        "fan_slug": "tafsir",
        "fan_name": "Tafsir",
        "mazhab": "syafii",
        "edition_info": "Edisi Digital Lengkap 114 Surat (2 Jilid)",
        "source_info": "spa5k/tafsir_api (Open Domain)",
        "read_count": 8800,
        "is_featured": True,
    }
    return book, pages


def build_fawaz_hadith_books() -> list[tuple[dict[str, Any], list[dict[str, Any]]]]:
    specs = [
        ("book-bukhari-full", "shahih-al-bukhari-lengkap", "Shahih al-Bukhari (Lengkap)", "صحيح البخاري", "auth-bukhari", "imam-al-bukhari", "Imam al-Bukhari", "الإمام البخاري", "ara-bukhari", "ind-bukhari", 20, 9600, True),
        ("book-muslim-full", "shahih-muslim-lengkap", "Shahih Muslim (Lengkap)", "صحيح مسلم", "auth-muslim", "imam-muslim", "Imam Muslim", "الإمام مسلم", "ara-muslim", "ind-muslim", 20, 9100, True),
        ("book-abudawud-full", "sunan-abi-dawud-lengkap", "Sunan Abi Dawud (Lengkap)", "سنن أبي داود", "auth-abudawud", "imam-abu-dawud", "Imam Abu Dawud", "الإمام أبو داود", "ara-abudawud", "ind-abudawud", 20, 7400, False),
        ("book-tirmidhi-full", "jami-at-tirmidzi-lengkap", "Jami' at-Tirmidzi (Lengkap)", "جامع الترمذي", "auth-tirmidhi", "imam-at-tirmidzi", "Imam at-Tirmidzi", "الإمام الترمذي", "ara-tirmidhi", "ind-tirmidhi", 20, 7300, False),
        ("book-nasai-full", "sunan-an-nasai-lengkap", "Sunan an-Nasa'i (Lengkap)", "سنن النسائي", "auth-nasai", "imam-an-nasai", "Imam an-Nasa'i", "الإمام النسائي", "ara-nasai", "ind-nasai", 20, 7100, False),
        ("book-ibnmajah-full", "sunan-ibnu-majah-lengkap", "Sunan Ibnu Majah (Lengkap)", "سنن ابن ماجه", "auth-ibnmajah", "imam-ibnu-majah", "Imam Ibnu Majah", "الإمام ابن ماجه", "ara-ibnmajah", "ind-ibnmajah", 20, 7000, False),
        ("book-malik-full", "muwaththa-malik-lengkap", "Al-Muwaththa' Imam Malik (Lengkap)", "موطأ الإمام مالك", "auth-malik", "imam-malik", "Imam Malik bin Anas", "الإمام مالك بن أنس", "ara-malik", "ind-malik", 20, 6900, False),
        ("book-nawawi40-full", "arbain-nawawi-lengkap", "Al-Arba'in an-Nawawiyah (42 Hadits)", "الأربعون النووية", "auth-nawawi", "imam-an-nawawi", "Imam Yahya bin Syaraf an-Nawawi", "الإمام النووي", "ara-nawawi", None, 7, 8400, False),
        ("book-qudsi40-full", "hadits-qudsi-40", "Al-Ahadits al-Qudsiyyah (40 Hadits)", "الأحاديث القدسية", "auth-nawawi", "imam-an-nawawi", "Imam Yahya bin Syaraf an-Nawawi", "الإمام النووي", "ara-qudsi", None, 10, 6200, False),
        ("book-dehlawi40-full", "arbain-syah-waliyullah", "Al-Arba'in ad-Dihlawi (40 Hadits)", "الأربعون الدهلوية", "auth-dehlawi", "syah-waliyullah-ad-dihlawi", "Syah Waliyullah ad-Dihlawi", "شاه ولي الله الدهلوي", "ara-dehlawi", None, 10, 5200, False),
    ]

    print("[3/4] Mengunduh Kutubus Sittah, Muwaththa' & Hadits 40 (Arab + Terjemah ID)...")
    out: list[tuple[dict[str, Any], list[dict[str, Any]]]] = []
    for (
        bid,
        slug,
        title_latin,
        title_ar,
        auth_id,
        auth_slug,
        auth_latin,
        auth_ar,
        ara_ed,
        ind_ed,
        per_sheet,
        read_count,
        featured,
    ) in specs:
        ara_url = f"https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions/{ara_ed}.min.json"
        ara_data = fetch_json(ara_url, timeout=60)
        ind_map: dict[str, str] = {}
        if ind_ed:
            try:
                ind_url = f"https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions/{ind_ed}.min.json"
                ind_data = fetch_json(ind_url, timeout=60)
                for h in ind_data.get("hadiths", []):
                    ind_map[str(h.get("hadithnumber", ""))] = str(h.get("text", "")).strip()
            except Exception as exc:
                print(f"   peringatan: terjemah {ind_ed} dilewati ({exc})")

        sections: dict[str, str] = ara_data.get("metadata", {}).get("sections", {}) or {}
        hadiths = [h for h in ara_data.get("hadiths", []) if str(h.get("text", "")).strip()]

        pages: list[dict[str, Any]] = []
        sheet = 1
        for grp in chunked(hadiths, per_sheet):
            first_ref = grp[0].get("reference", {}) or {}
            sec_num = str(first_ref.get("book", ""))
            sec_title = sections.get(sec_num) or title_ar
            first_no = grp[0].get("hadithnumber", sheet)
            last_no = grp[-1].get("hadithnumber", sheet)
            chapter_title = f"{sec_title} ({first_no}–{last_no})"

            ar_lines = []
            tr_lines = []
            for h in grp:
                hno = h.get("hadithnumber", "")
                txt = str(h.get("text", "")).strip()
                ar_lines.append(f"[{hno}] {txt}")
                tr = ind_map.get(str(hno), "")
                if tr:
                    tr_lines.append(f"[{hno}] {tr}")

            ar_text = "\n\n".join(ar_lines)
            tr_text = "\n\n".join(tr_lines) if tr_lines else f"Kumpulan hadits {title_latin} ({chapter_title})."
            pages.append(
                {
                    "id": f"{bid}-s{sheet}",
                    "book_id": bid,
                    "volume_number": 1 + (sheet - 1) // 60,
                    "page_number": sheet,
                    "sheet_number": sheet,
                    "chapter_title": chapter_title[:160],
                    "content_arabic_raw": ar_text,
                    "content_arabic_normalized": normalize_arabic(ar_text),
                    "has_harakat": True,
                    "content_with_harakat_cached": "",
                    "translation_id_cached": tr_text,
                }
            )
            sheet += 1

        book = {
            "id": bid,
            "slug": slug,
            "title_latin": title_latin,
            "title_arabic": title_ar,
            "author_id": auth_id,
            "author_slug": auth_slug,
            "author_name": auth_latin,
            "author_arabic": auth_ar,
            "author_bio": f"Penyusun kitab hadits muktabar {title_latin}.",
            "fan_id": "fan-hadits",
            "fan_slug": "hadits",
            "fan_name": "Hadits",
            "mazhab": "maliki" if "malik" in slug else "general",
            "edition_info": f"{len(hadiths)} Hadits Lengkap · {len(pages)} Lembar",
            "source_info": f"fawazahmed0/hadith-api ({ara_ed})",
            "read_count": read_count,
            "is_featured": featured,
        }
        out.append((book, pages))
        print(f"   + {title_latin}: {len(hadiths)} hadits -> {len(pages)} lembar")
    return out


def build_ahmedbaset_hadith_books() -> list[tuple[dict[str, Any], list[dict[str, Any]]]]:
    specs = [
        ("book-riyadush-full", "riyadush-shalihin-lengkap", "Riyadush Shalihin (Lengkap)", "رياض الصالحين", "auth-nawawi", "imam-an-nawawi", "Imam Yahya bin Syaraf an-Nawawi", "الإمام النووي", "other_books/riyad_assalihin.json", "hadits", "syafii", 15, 8950, True),
        ("book-bulughul-full", "bulughul-maram-lengkap", "Bulughul Maram (Lengkap)", "بلوغ المرام من أدلة الأحكام", "auth-ibnuhajar", "ibnu-hajar-al-asqalani", "Imam Ibnu Hajar al-Asqalani", "الحافظ ابن حجر العسقلاني", "other_books/bulugh_almaram.json", "fikih", "syafii", 15, 8600, True),
        ("book-adabmufrad-full", "al-adab-al-mufrad-lengkap", "Al-Adab al-Mufrad (Lengkap)", "الأدب المفرد", "auth-bukhari", "imam-al-bukhari", "Imam al-Bukhari", "الإمام البخاري", "other_books/aladab_almufrad.json", "tasawuf", "general", 15, 6800, False),
        ("book-darimi-full", "sunan-ad-darimi-lengkap", "Sunan ad-Darimi (Lengkap)", "سنن الدارمي", "auth-darimi", "imam-ad-darimi", "Imam ad-Darimi", "الإمام الدارمي", "the_9_books/darimi.json", "hadits", "general", 20, 6400, False),
    ]

    print("[4/4] Mengunduh Riyadush Shalihin, Bulughul Maram, Al-Adab al-Mufrad, Sunan ad-Darimi...")
    out: list[tuple[dict[str, Any], list[dict[str, Any]]]] = []
    for (
        bid,
        slug,
        title_latin,
        title_ar,
        auth_id,
        auth_slug,
        auth_latin,
        auth_ar,
        rel_path,
        fan_slug,
        mazhab,
        per_sheet,
        read_count,
        featured,
    ) in specs:
        url = f"https://raw.githubusercontent.com/AhmedBaset/hadith-json/main/db/by_book/{rel_path}"
        data = fetch_json(url, timeout=60)
        ch_map = {c["id"]: c.get("arabic") or c.get("english") or "" for c in data.get("chapters", [])}
        hadiths = [h for h in data.get("hadiths", []) if str(h.get("arabic", "")).strip()]

        pages: list[dict[str, Any]] = []
        sheet = 1
        for grp in chunked(hadiths, per_sheet):
            ch_id = grp[0].get("chapterId")
            ch_name = ch_map.get(ch_id) or title_ar
            first_no = grp[0].get("idInBook", sheet)
            last_no = grp[-1].get("idInBook", sheet)
            chapter_title = f"{ch_name} ({first_no}–{last_no})"[:160]

            ar_lines = []
            en_lines = []
            for h in grp:
                hno = h.get("idInBook", "")
                ar_lines.append(f"[{hno}] {str(h.get('arabic', '')).strip()}")
                en = h.get("english") or {}
                en_txt = f"{en.get('narrator', '')} {en.get('text', '')}".strip()
                if en_txt:
                    en_lines.append(f"[{hno}] {en_txt}")

            ar_text = "\n\n".join(ar_lines)
            pages.append(
                {
                    "id": f"{bid}-s{sheet}",
                    "book_id": bid,
                    "volume_number": 1 + (sheet - 1) // 60,
                    "page_number": sheet,
                    "sheet_number": sheet,
                    "chapter_title": chapter_title,
                    "content_arabic_raw": ar_text,
                    "content_arabic_normalized": normalize_arabic(ar_text),
                    "has_harakat": True,
                    "content_with_harakat_cached": "",
                    "translation_id_cached": "\n\n".join(en_lines) if en_lines else chapter_title,
                }
            )
            sheet += 1

        fan_id_map = {"hadits": "fan-hadits", "fikih": "fan-fikih", "tasawuf": "fan-tasawuf"}
        fan_name_map = {"hadits": "Hadits", "fikih": "Fiqih", "tasawuf": "Tasawuf"}
        book = {
            "id": bid,
            "slug": slug,
            "title_latin": title_latin,
            "title_arabic": title_ar,
            "author_id": auth_id,
            "author_slug": auth_slug,
            "author_name": auth_latin,
            "author_arabic": auth_ar,
            "author_bio": f"Pengarang kitab klasik {title_latin}.",
            "fan_id": fan_id_map[fan_slug],
            "fan_slug": fan_slug,
            "fan_name": fan_name_map[fan_slug],
            "mazhab": mazhab,
            "edition_info": f"{len(hadiths)} Hadits Lengkap · {len(pages)} Lembar",
            "source_info": f"AhmedBaset/hadith-json ({rel_path})",
            "read_count": read_count,
            "is_featured": featured,
        }
        out.append((book, pages))
        print(f"   + {title_latin}: {len(hadiths)} hadits -> {len(pages)} lembar")
    return out


def emit_sql_batches(
    books_with_pages: list[tuple[dict[str, Any], list[dict[str, Any]]]],
    out_dir: Path,
    max_batch_bytes: int = 320_000,
) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("batch_*.sql"):
        old.unlink()

    statements: list[str] = []

    # 1. Fans & Authors & Books metadata
    seen_fans: dict[str, tuple[str, str, int]] = {
        "fan-tafsir": ("tafsir", "Tafsir", 3),
        "fan-hadits": ("hadits", "Hadits", 2),
        "fan-fikih": ("fikih", "Fiqih", 1),
        "fan-tasawuf": ("tasawuf", "Tasawuf", 4),
    }
    for fid, (fslug, fname, forder) in seen_fans.items():
        statements.append(
            f"INSERT INTO corpus_fans (id, slug, name, sort_order, color_token, book_count) "
            f"VALUES ({sql_str(fid)}, {sql_str(fslug)}, {sql_str(fname)}, {forder}, 'emerald', 0) "
            f"ON CONFLICT (id) DO NOTHING;"
        )

    seen_authors: set[str] = set()
    for book, pages in books_with_pages:
        aid = book["author_id"]
        if aid not in seen_authors:
            seen_authors.add(aid)
            statements.append(
                f"INSERT INTO corpus_authors (id, slug, name_latin, name_arabic, bio, book_count, fan_count) "
                f"VALUES ({sql_str(aid)}, {sql_str(book['author_slug'])}, {sql_str(book['author_name'])}, "
                f"{sql_str(book['author_arabic'])}, {sql_str(book['author_bio'])}, 0, 0) "
                f"ON CONFLICT (id) DO NOTHING;"
            )

        total_sheets = len(pages)
        est_bytes = sum(len(p["content_arabic_raw"].encode("utf-8")) for p in pages)
        statements.append(
            f"INSERT INTO corpus_books ("
            f"id, slug, title_latin, title_arabic, author_id, author_slug, author_name, "
            f"fan_id, fan_slug, fan_name, mazhab, format_type, has_digital_text, has_makna, "
            f"access_tier, total_volumes, total_pages, total_digital_sheets, edition_info, "
            f"relation_note, source_info, license_note, file_size_bytes, cover_palette, read_count, is_featured"
            f") VALUES ("
            f"{sql_str(book['id'])}, {sql_str(book['slug'])}, {sql_str(book['title_latin'])}, {sql_str(book['title_arabic'])}, "
            f"{sql_str(book['author_id'])}, {sql_str(book['author_slug'])}, {sql_str(book['author_name'])}, "
            f"{sql_str(book['fan_id'])}, {sql_str(book['fan_slug'])}, {sql_str(book['fan_name'])}, "
            f"{sql_str(book['mazhab'])}, 'teks', true, false, 'free', "
            f"{max(1, (total_sheets + 59) // 60)}, {total_sheets}, {total_sheets}, {sql_str(book['edition_info'])}, "
            f"{sql_str('Korpus lengkap sumber terbuka terverifikasi.')}, {sql_str(book['source_info'])}, "
            f"{sql_str('Domain Publik / Open-Source — Gratis dibaca dan diunduh di Perpus Islam.')}, "
            f"{max(32768, est_bytes)}, 'emerald', {int(book['read_count'])}, {'true' if book['is_featured'] else 'false'}"
            f") ON CONFLICT (id) DO UPDATE SET "
            f"total_pages = EXCLUDED.total_pages, "
            f"total_digital_sheets = EXCLUDED.total_digital_sheets, "
            f"edition_info = EXCLUDED.edition_info;"
        )

    # 2. Multi-row INSERT batches for pages (5 pages per INSERT statement to keep SQL compact & fast)
    for _, pages in books_with_pages:
        for grp in chunked(pages, 5):
            values_sql = []
            for p in grp:
                values_sql.append(
                    "("
                    f"{sql_str(p['id'])}, {sql_str(p['book_id'])}, {p['volume_number']}, {p['page_number']}, "
                    f"{p['sheet_number']}, {sql_str(p['chapter_title'])}, {sql_str(p['content_arabic_raw'])}, "
                    f"{sql_str(p['content_arabic_normalized'])}, true, {sql_str(p['content_with_harakat_cached'])}, "
                    f"{sql_str(p['translation_id_cached'])}"
                    ")"
                )
            statements.append(
                "INSERT INTO corpus_pages ("
                "id, book_id, volume_number, page_number, sheet_number, chapter_title, "
                "content_arabic_raw, content_arabic_normalized, has_harakat, "
                "content_with_harakat_cached, translation_id_cached"
                ") VALUES\n" + ",\n".join(values_sql) + "\nON CONFLICT (book_id, sheet_number) DO NOTHING;"
            )

    # 3. Final count reconciliation
    statements.append(
        "UPDATE corpus_fans f SET book_count = (SELECT COUNT(*)::int FROM corpus_books b WHERE b.fan_id = f.id);\n"
        "UPDATE corpus_authors a SET "
        "book_count = (SELECT COUNT(*)::int FROM corpus_books b WHERE b.author_id = a.id), "
        "fan_count = (SELECT COUNT(DISTINCT b.fan_id)::int FROM corpus_books b WHERE b.author_id = a.id);"
    )

    # Write into bounded SQL files
    files: list[Path] = []
    cur_buf: list[str] = []
    cur_bytes = 0
    idx = 1

    def flush() -> None:
        nonlocal cur_buf, cur_bytes, idx
        if not cur_buf:
            return
        path = out_dir / f"batch_{idx:03d}.sql"
        path.write_text("\n".join(cur_buf) + "\n", encoding="utf-8")
        files.append(path)
        idx += 1
        cur_buf = []
        cur_bytes = 0

    for stmt in statements:
        stmt_bytes = len(stmt.encode("utf-8")) + 1
        if cur_buf and cur_bytes + stmt_bytes > max_batch_bytes:
            flush()
        cur_buf.append(stmt)
        cur_bytes += stmt_bytes
    flush()
    return files


def api_request_json(
    method: str,
    url: str,
    payload: dict[str, Any] | None = None,
    token: str | None = None,
    timeout: int = 60,
    retries: int = 4,
) -> dict[str, Any]:
    headers = {
        "User-Agent": USER_AGENT,
        "Content-Type": "application/json",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None

    last_err: Exception | None = None
    for attempt in range(retries):
        req = urllib.request.Request(url, data=body, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as exc:
            err_body = ""
            try:
                err_body = exc.read().decode("utf-8", errors="ignore")
            except Exception:
                pass
            if exc.code in (429, 502, 503, 504) and attempt + 1 < retries:
                last_err = RuntimeError(f"HTTP {exc.code} {url}: {err_body[:200]}")
                time.sleep(1.5 * (2**attempt))
                continue
            raise RuntimeError(f"HTTP {exc.code} {url}: {err_body[:300]}") from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_err = exc
            if attempt + 1 < retries:
                time.sleep(1.5 * (2**attempt))
                continue
            raise RuntimeError(f"Gagal terhubung ke {url}: {exc}") from exc
    raise RuntimeError(f"Gagal memanggil {url}: {last_err}")


def import_via_api(
    books_with_pages: list[tuple[dict[str, Any], list[dict[str, Any]]]],
    api_url: str,
    email: str,
    password: str,
    chunk_size: int = 25,
) -> None:
    base = api_url.rstrip("/")
    print(f"\nLogin Super Admin ke {base} sebagai {email}...")
    login_resp = api_request_json(
        "POST",
        f"{base}/api/v1/auth/login",
        {"email": email, "password": password},
    )
    token = login_resp.get("token") or login_resp.get("access_token")
    if not token:
        raise RuntimeError("Login gagal: token tidak ditemukan pada respons.")

    books_resp = api_request_json("GET", f"{base}/api/v1/admin/books", token=token)
    existing_by_slug = {
        b["slug"]: b for b in books_resp.get("books", []) if isinstance(b, dict) and "slug" in b
    }

    imported_books = 0
    uploaded_sheets = 0
    for book, pages in books_with_pages:
        slug = book["slug"]
        total_sheets = len(pages)
        existing = existing_by_slug.get(slug)

        if existing and int(existing.get("total_digital_sheets", 0)) >= total_sheets:
            print(f"  [SKIP] {book['title_latin']} sudah lengkap ({existing['total_digital_sheets']}/{total_sheets} lembar).")
            continue

        if existing and int(existing.get("total_digital_sheets", 0)) == 0:
            print(f"  [RESET] {book['title_latin']} (0/{total_sheets}) -> membersihkan entri kosong...")
            api_request_json("DELETE", f"{base}/api/v1/admin/books/{existing['id']}", token=token)
            existing = None

        if existing:
            book_id = existing["id"]
            already = int(existing.get("total_digital_sheets", 0))
            pending_pages = [p for p in pages if p["sheet_number"] > already]
            print(f"  [RESUME] {book['title_latin']} ({already}/{total_sheets}) -> mengunggah {len(pending_pages)} lembar sisa...")
        else:
            create_payload = {
                "slug": slug,
                "title_latin": book["title_latin"],
                "title_arabic": book["title_arabic"],
                "author_name": book["author_name"],
                "author_name_arabic": book["author_arabic"],
                "fan_name": book["fan_name"],
                "mazhab": book["mazhab"],
                "format_type": "teks",
                "total_volumes": max(1, (total_sheets + 59) // 60),
                "total_pages": total_sheets,
                "edition_info": book["edition_info"],
                "relation_note": "Korpus lengkap sumber terbuka terverifikasi.",
                "source_info": book["source_info"],
                "license_note": "Domain Publik / Open-Source — Gratis dibaca dan diunduh di Perpus Islam.",
                "cover_palette": "emerald",
                "is_featured": bool(book["is_featured"]),
                "read_count": int(book["read_count"]),
                "initial_pages": [],
            }
            created = api_request_json("POST", f"{base}/api/v1/admin/books", create_payload, token=token)
            book_id = created["book"]["id"]
            pending_pages = pages
            print(f"  [BARU] {book['title_latin']} -> id={book_id}, mengunggah {len(pending_pages)} lembar...")

        if not pending_pages:
            continue

        chunks = chunked(pending_pages, max(1, chunk_size))
        for idx, grp in enumerate(chunks):
            page_payloads = [
                {
                    "sheet_number": p["sheet_number"],
                    "volume_number": p["volume_number"],
                    "page_number": p["page_number"],
                    "chapter_title": p["chapter_title"],
                    "content_arabic_raw": p["content_arabic_raw"],
                    "content_with_harakat_cached": p["content_with_harakat_cached"],
                    "translation_id_cached": p["translation_id_cached"],
                }
                for p in grp
            ]
            res = api_request_json(
                "POST",
                f"{base}/api/v1/admin/books/{book_id}/pages/bulk",
                {
                    "pages": page_payloads,
                    "recompute": idx == len(chunks) - 1,
                },
                token=token,
                timeout=90,
            )
            uploaded_sheets += int(res.get("inserted", len(grp)))
            if (idx + 1) % 5 == 0 or idx + 1 == len(chunks):
                print(f"     chunk {idx + 1}/{len(chunks)} tersimpan")

        imported_books += 1

    print(f"\nImpor API selesai: {imported_books} kitab diperbarui, {uploaded_sheets} lembar diunggah ke {base}.")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Importer korpus Islam domain publik ke PostgreSQL via Admin API atau SQL batch"
    )
    parser.add_argument(
        "--emit-sql-dir",
        default=None,
        help="Opsional: direktori output batch SQL idempoten (<320KB per file)",
    )
    parser.add_argument(
        "--api-url",
        default=None,
        help="URL backend Perpus Islam (mis. https://perpus.moestech.my.id)",
    )
    parser.add_argument(
        "--email",
        default=os.environ.get("SUPER_ADMIN_EMAIL", ""),
        help="Email Super Admin (atau set SUPER_ADMIN_EMAIL)",
    )
    parser.add_argument(
        "--password",
        default=os.environ.get("SUPER_ADMIN_PASSWORD", ""),
        help="Kata sandi Super Admin (atau set SUPER_ADMIN_PASSWORD)",
    )
    parser.add_argument(
        "--chunk-size",
        type=int,
        default=25,
        help="Jumlah lembar per request bulk upload (default: 25)",
    )
    parser.add_argument(
        "--cache-dir",
        default="/tmp/perpus_corpus_cache",
        help="Direktori cache sementara hasil unduhan JSON (kosongkan untuk menonaktifkan)",
    )
    args = parser.parse_args()

    global CACHE_DIR
    CACHE_DIR = Path(args.cache_dir) if args.cache_dir else None

    if not args.emit_sql_dir and not args.api_url:
        parser.error("Pilih minimal satu mode: --api-url <URL> atau --emit-sql-dir <DIR>")

    if args.api_url and (not args.email or not args.password):
        parser.error("--api-url memerlukan --email dan --password (atau env SUPER_ADMIN_EMAIL & SUPER_ADMIN_PASSWORD)")

    all_books: list[tuple[dict[str, Any], list[dict[str, Any]]]] = []
    all_books.append(build_quran_corpus())
    all_books.append(build_jalalain_corpus())
    all_books.extend(build_fawaz_hadith_books())
    all_books.extend(build_ahmedbaset_hadith_books())

    total_pages = sum(len(pages) for _, pages in all_books)
    print(f"\nTotal korpus siap: {len(all_books)} kitab lengkap, {total_pages} lembar Arab.")

    if args.emit_sql_dir:
        out_files = emit_sql_batches(all_books, Path(args.emit_sql_dir))
        print(f"SQL batch ditulis: {len(out_files)} file SQL di {args.emit_sql_dir}")

    if args.api_url:
        import_via_api(
            all_books,
            api_url=args.api_url,
            email=args.email,
            password=args.password,
            chunk_size=args.chunk_size,
        )

    return 0


if __name__ == "__main__":
    sys.exit(main())
