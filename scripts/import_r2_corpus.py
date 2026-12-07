#!/usr/bin/env python3
"""
Importer korpus kitab klasik ukuran besar ke Cloudflare R2 + Supabase PostgreSQL metadata.
Mendukung pengunggahan chunk-XXXX.json & meta.json secara paralel ke Cloudflare R2 Worker
dan registrasi metadata kitab ke endpoint Super Admin Perpus Islam.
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

USER_AGENT = "PerpusIslamR2Importer/1.0"
CACHE_DIR: Path | None = Path("/tmp/perpus_r2_cache")
CACHE_LOCK = threading.Lock()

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


def chunked(items: list[Any], size: int) -> list[list[Any]]:
    return [items[i : i + size] for i in range(0, len(items), size)]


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
            time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"Gagal mengunduh {url}: {last_err}")


def api_request_json(
    method: str,
    url: str,
    payload: dict[str, Any] | None = None,
    token: str | None = None,
    timeout: int = 60,
    retries: int = 4,
) -> dict[str, Any]:
    headers = {"User-Agent": USER_AGENT, "Content-Type": "application/json"}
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
            err_body = exc.read().decode("utf-8", errors="ignore")
            if exc.code in (429, 502, 503, 504) and attempt + 1 < retries:
                last_err = RuntimeError(f"HTTP {exc.code} {url}: {err_body[:200]}")
                time.sleep(1.2 * (2**attempt))
                continue
            raise RuntimeError(f"HTTP {exc.code} {url}: {err_body[:300]}") from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_err = exc
            if attempt + 1 < retries:
                time.sleep(1.2 * (2**attempt))
                continue
            raise RuntimeError(f"Gagal terhubung ke {url}: {exc}") from exc
    raise RuntimeError(f"Gagal memanggil {url}: {last_err}")


def r2_put_json(worker_base: str, r2_token: str, key: str, data: Any, retries: int = 5) -> int:
    url = f"{worker_base.rstrip('/')}/{key.lstrip('/')}"
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    headers = {
        "User-Agent": USER_AGENT,
        "X-Upload-Token": r2_token,
        "Content-Type": "application/json; charset=utf-8",
    }
    last_err: Exception | None = None
    for attempt in range(retries):
        req = urllib.request.Request(url, data=payload, headers=headers, method="PUT")
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                resp.read()
                return len(payload)
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, OSError) as exc:
            last_err = exc
            time.sleep(0.8 * (2**attempt))
    raise RuntimeError(f"Gagal unggah R2 {key}: {last_err}")


def build_ahmedbaset_hadith_r2() -> list[tuple[dict[str, Any], list[dict[str, Any]]]]:
    specs = [
        (
            "musnad-imam-ahmad-lengkap",
            "Musnad Imam Ahmad (Lengkap)",
            "مسند الإمام أحمد بن حنبل",
            "Imam Ahmad bin Hanbal",
            "الإمام أحمد بن حنبل",
            "the_9_books/ahmed.json",
            "Hadits",
            "hanbali",
            25,
            9200,
            True,
        ),
        (
            "misykatul-mashabih-lengkap",
            "Misykatul Mashabih (Lengkap)",
            "مشكاة المصابيح",
            "Waliyuddin al-Khatib at-Tabrizi",
            "ولي الدين الخطيب التبريزي",
            "other_books/mishkat_almasabih.json",
            "Hadits",
            "general",
            20,
            7800,
            False,
        ),
        (
            "asy-syamail-al-muhammadiyah",
            "Asy-Syama'il al-Muhammadiyah",
            "الشمائل المحمدية",
            "Imam at-Tirmidzi",
            "الإمام الترمذي",
            "other_books/shamail_muhammadiyah.json",
            "Hadits",
            "general",
            15,
            7600,
            False,
        ),
    ]

    print("[1/2] Mengunduh kitab hadits besar (Musnad Ahmad, Misykat, Syama'il)...")
    out: list[tuple[dict[str, Any], list[dict[str, Any]]]] = []
    for slug, title_latin, title_ar, auth_latin, auth_ar, rel_path, fan_name, mazhab, per_sheet, read_count, featured in specs:
        url = f"https://raw.githubusercontent.com/AhmedBaset/hadith-json/main/db/by_book/{rel_path}"
        data = fetch_json(url, timeout=90)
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
                    "id": f"r2-{slug}-s{sheet}",
                    "book_id": f"r2-{slug}",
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

        meta_book = {
            "slug": slug,
            "title_latin": title_latin,
            "title_arabic": title_ar,
            "author_name": auth_latin,
            "author_name_arabic": auth_ar,
            "fan_name": fan_name,
            "mazhab": mazhab,
            "edition_info": f"{len(hadiths)} Hadits Lengkap · {len(pages)} Lembar (R2)",
            "source_info": f"r2:perpus-islam-corpus/books/{slug}",
            "read_count": read_count,
            "is_featured": featured,
        }
        out.append((meta_book, pages))
        print(f"   + {title_latin}: {len(hadiths)} hadits -> {len(pages)} lembar")
    return out


def build_tafsir_r2_books() -> list[tuple[dict[str, Any], list[dict[str, Any]]]]:
    specs = [
        ("ar-tafsir-ibn-kathir", "tafsir-ibnu-katsir-lengkap", "Tafsir Ibnu Katsir (Lengkap)", "تفسير القرآن العظيم لابن كثير", "Imam Ibnu Katsir", "الإمام ابن كثير", "Tafsir", "syafii", 9300, True),
        ("ar-tafsir-al-tabari", "tafsir-ath-thabari-lengkap", "Tafsir ath-Thabari (Jami'ul Bayan)", "جامع البيان في تفسير القرآن للطبري", "Imam ath-Thabari", "الإمام الطبري", "Tafsir", "general", 8900, True),
        ("ar-tafseer-al-qurtubi", "tafsir-al-qurthubi-lengkap", "Tafsir al-Qurthubi (Al-Jami' li Ahkamil Quran)", "الجامع لأحكام القرآن للقرطبي", "Imam al-Qurthubi", "الإمام القرطبي", "Tafsir", "maliki", 8700, True),
        ("tafsir-al-razi", "tafsir-ar-razi-mafatihul-ghaib", "Tafsir ar-Razi (Mafatihul Ghaib)", "مفاتيح الغيب للفخر الرازي", "Imam Fakhruddin ar-Razi", "الإمام فخر الدين الرازي", "Tafsir", "syafii", 8100, False),
        ("ar-tafsir-al-baghawi", "tafsir-al-baghawi-lengkap", "Tafsir al-Baghawi (Ma'alimut Tanzil)", "معالم التنزيل للبغوي", "Imam al-Baghawi", "الإمام البغوي", "Tafsir", "syafii", 7600, False),
        ("tafsir-al-baydawi", "tafsir-al-baydawi-lengkap", "Tafsir al-Baydawi (Anwarut Tanzil)", "أنوار التنزيل وأسرار التأويل للبيضاوي", "Imam al-Baydawi", "الإمام البيضاوي", "Tafsir", "syafii", 7500, False),
        ("al-durr-al-manthur", "tafsir-ad-durr-al-mantsur", "Tafsir ad-Durr al-Mantsur (As-Suyuthi)", "الدر المنثور في التفسير بالمأثور", "Imam Jalaluddin as-Suyuthi", "الإمام جلال الدين السيوطي", "Tafsir", "syafii", 7400, False),
        ("tafsir-al-alusi", "tafsir-al-alusi-ruhul-maani", "Tafsir al-Alusi (Ruhul Ma'ani)", "روح المعاني للآلوسي", "Syihabuddin al-Alusi", "شهاب الدين الآلوسي", "Tafsir", "hanafi", 7100, False),
        ("al-kashshaf-al-zamakhshari", "tafsir-al-kasysyaf", "Tafsir al-Kasysyaf (Az-Zamakhsyari)", "الكشاف عن حقائق غوامض التنزيل", "Az-Zamakhsyari", "الزمخشري", "Tafsir", "hanafi", 7200, False),
        ("tafsir-al-mawardi", "tafsir-al-mawardi-nukat", "Tafsir al-Mawardi (An-Nukat wal 'Uyun)", "النكت والعيون للماوردي", "Imam al-Mawardi", "الإمام الماوردي", "Tafsir", "syafii", 6700, False),
        ("tafsir-al-nasafi", "tafsir-an-nasafi-madarik", "Tafsir an-Nasafi (Madarikut Tanzil)", "مدارك التنزيل وحقائق التأويل للنسفي", "Imam an-Nasafi", "الإمام النسفي", "Tafsir", "hanafi", 6600, False),
        ("al-bahr-al-muhit", "tafsir-al-bahrul-muhith", "Tafsir al-Bahrul Muhith (Abu Hayyan)", "البحر المحيط لأبي حيان", "Abu Hayyan al-Andalusi", "أبو حيان الأندلسي", "Tafsir", "general", 6500, False),
        ("fath-al-qadir-al-shawkani", "tafsir-fathul-qadir-syaukani", "Tafsir Fathul Qadir (Asy-Syaukani)", "فتح القدير للشوكاني", "Imam asy-Syaukani", "الإمام الشوكاني", "Tafsir", "general", 6800, False),
        ("ar-tafseer-tahrir-al-tanwir", "tafsir-at-tahrir-wat-tanwir", "Tafsir at-Tahrir wat-Tanwir (Ibnu Asyur)", "التحرير والتنوير لابن عاشور", "Thahir bin Asyur", "الطاهر بن عاشور", "Tafsir", "maliki", 6900, False),
        ("ar-tafsir-as-saadi", "tafsir-as-sadi-arab", "Tafsir as-Sa'di (Arab)", "تيسير الكريم الرحمن للسعدي", "Syekh Abdurrahman as-Sa'di", "الشيخ عبد الرحمن السعدي", "Tafsir", "hanbali", 7000, False),
        ("id-tafsir-as-saadi", "tafsir-as-sadi-indonesia", "Tafsir as-Sa'di (Bahasa Indonesia)", "تفسير السعدي - إندونيسي", "Syekh Abdurrahman as-Sa'di", "الشيخ عبد الرحمن السعدي", "Tafsir", "hanbali", 7850, False),
        ("indonesian-mokhtasar", "tafsir-al-mukhtashar-indonesia", "Tafsir al-Mukhtashar (Bahasa Indonesia)", "المختصر في التفسير - إندونيسي", "Tim Ulama al-Mukhtashar", "لجنة المختصر في التفسير", "Tafsir", "general", 7700, False),
        ("in-tafsir-jalalayn", "tafsir-al-jalalain-indonesia", "Tafsir al-Jalalain (Bahasa Indonesia)", "تفسير الجلالين - إندونيسي", "Al-Mahalli & As-Suyuthi", "جلال الدين المحلي وجلال الدين السيوطي", "Tafsir", "syafii", 8500, False),
        ("ar-tafsir-muyassar", "tafsir-al-muyassar-lengkap", "Tafsir al-Muyassar", "التفسير الميسر", "Majma' Malik Fahd", "مجمع الملك فهد", "Tafsir", "general", 7300, False),
        ("tafsir-ibn-al-jawzi", "tafsir-zadul-masir-ibnul-jauzi", "Tafsir Ibnu al-Jauzi (Zadul Masir)", "زاد المسير في علم التفسير لابن الجوزي", "Imam Ibnu al-Jauzi", "الإمام ابن الجوزي", "Tafsir", "hanbali", 6400, False),
        ("al-jadwal-fi-i-rab-al-quran", "al-jadwal-fi-irabil-quran", "Al-Jadwal fi I'rabil Quran (Nahwu & I'rab)", "الجدول في إعراب القرآن", "Mahmud Shafi", "محمود صافي", "Nahwu dan Sharaf", "general", 7550, False),
        ("al-nashr-li-ibn-al-jazari", "an-nashr-fil-qiraat-al-asyr", "Al-Nashr fil Qira'at al-'Asyr (Ibnu al-Jazari)", "النشر في القراءات العشر لابن الجزري", "Imam Ibnul Jazari", "الإمام ابن الجزري", "Tafsir", "syafii", 6300, False),
    ]

    print(f"[2/2] Mengunduh {len(specs)} kitab Tafsir, I'rab & Ulumul Quran lengkap (114 Surat)...")
    out: list[tuple[dict[str, Any], list[dict[str, Any]]]] = []
    for tafsir_slug, slug, title_latin, title_ar, auth_latin, auth_ar, fan_name, mazhab, read_count, featured in specs:
        is_indonesian = tafsir_slug.startswith(("id-", "in-", "indonesian-"))

        def fetch_surah(sid: int, ed: str = tafsir_slug) -> tuple[int, list[dict[str, Any]]]:
            url = f"https://raw.githubusercontent.com/spa5k/tafsir_api/main/tafsir/{ed}/{sid}.json"
            try:
                data = fetch_json(url, timeout=30, retries=4)
                ayahs = data if isinstance(data, list) else data.get("ayahs", [])
                return sid, ayahs
            except Exception:
                return sid, []

        results: dict[int, list[dict[str, Any]]] = {}
        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
            for sid, ayahs in pool.map(fetch_surah, range(1, 115)):
                if ayahs:
                    results[sid] = ayahs

        pages: list[dict[str, Any]] = []
        sheet = 1
        for sid in range(1, 115):
            ayahs = sorted(results.get(sid, []), key=lambda a: int(a.get("ayah", 0)))
            if not ayahs:
                continue
            for part_idx, grp in enumerate(chunked(ayahs, 35), start=1):
                suffix = f" ({part_idx})" if len(ayahs) > 35 else ""
                lines = [
                    f"({a.get('ayah', '')}) {str(a.get('text', '')).strip()}"
                    for a in grp
                    if str(a.get("text", "")).strip()
                ]
                if not lines:
                    continue
                body_text = "\n\n".join(lines)
                chapter_title = (
                    f"Surat {sid}{suffix}" if is_indonesian else f"تفسير سورة {sid}{suffix}"
                )
                pages.append(
                    {
                        "id": f"r2-{slug}-s{sheet}",
                        "book_id": f"r2-{slug}",
                        "volume_number": 1 + (sid - 1) // 10,
                        "page_number": sheet,
                        "sheet_number": sheet,
                        "chapter_title": chapter_title,
                        "content_arabic_raw": body_text,
                        "content_arabic_normalized": normalize_arabic(body_text),
                        "has_harakat": not is_indonesian,
                        "content_with_harakat_cached": "",
                        "translation_id_cached": body_text if is_indonesian else f"{title_latin} · Surat ke-{sid}{suffix}.",
                    }
                )
                sheet += 1

        if not pages:
            print(f"   ! Dilewati (kosong): {title_latin}")
            continue

        meta_book = {
            "slug": slug,
            "title_latin": title_latin,
            "title_arabic": title_ar,
            "author_name": auth_latin,
            "author_name_arabic": auth_ar,
            "fan_name": fan_name,
            "mazhab": mazhab,
            "edition_info": f"Edisi R2 Lengkap 114 Surat · {len(pages)} Lembar",
            "source_info": f"r2:perpus-islam-corpus/books/{slug}",
            "read_count": read_count,
            "is_featured": featured,
        }
        out.append((meta_book, pages))
        print(f"   + {title_latin}: {len(pages)} lembar")
    return out


def upload_and_register_r2(
    books_with_pages: list[tuple[dict[str, Any], list[dict[str, Any]]]],
    r2_worker_url: str,
    r2_token: str,
    api_url: str,
    email: str,
    password: str,
    chunk_size: int = 20,
) -> None:
    base = api_url.rstrip("/")
    print(f"\nLogin Super Admin ke {base} sebagai {email}...")
    login_resp = api_request_json(
        "POST",
        f"{base}/api/v1/auth/login",
        {"email": email, "password": password},
    )
    api_token = login_resp.get("token") or login_resp.get("access_token")
    if not api_token:
        raise RuntimeError("Login Super Admin gagal: token tidak ditemukan.")

    books_resp = api_request_json("GET", f"{base}/api/v1/admin/books", token=api_token)
    existing_by_slug = {
        b["slug"]: b for b in books_resp.get("books", []) if isinstance(b, dict) and "slug" in b
    }

    uploaded_books = 0
    total_bytes = 0
    total_sheets = 0

    for meta_book, pages in books_with_pages:
        slug = meta_book["slug"]
        n_sheets = len(pages)
        existing = existing_by_slug.get(slug)
        if existing and int(existing.get("total_digital_sheets", 0)) >= n_sheets:
            print(f"  [SKIP] {meta_book['title_latin']} sudah terdaftar ({n_sheets} lembar).")
            continue

        chapters = [
            {
                "title": p["chapter_title"],
                "sheet": p["sheet_number"],
                "page": p["page_number"],
            }
            for p in pages
        ]
        meta_obj = {
            "total_sheets": n_sheets,
            "chunk_size": chunk_size,
            "chapters": chapters,
        }
        chunks = chunked(pages, chunk_size)

        upload_tasks: list[tuple[str, Any]] = [(f"books/{slug}/meta.json", meta_obj)]
        for cidx, grp in enumerate(chunks, start=1):
            upload_tasks.append((f"books/{slug}/chunk-{cidx:04d}.json", grp))

        book_bytes = 0
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            futs = [
                pool.submit(r2_put_json, r2_worker_url, r2_token, key, obj)
                for key, obj in upload_tasks
            ]
            for fut in concurrent.futures.as_completed(futs):
                book_bytes += fut.result()

        if existing:
            api_request_json("DELETE", f"{base}/api/v1/admin/books/{existing['id']}", token=api_token)

        create_payload = {
            "slug": slug,
            "title_latin": meta_book["title_latin"],
            "title_arabic": meta_book["title_arabic"],
            "author_name": meta_book["author_name"],
            "author_name_arabic": meta_book["author_name_arabic"],
            "fan_name": meta_book["fan_name"],
            "mazhab": meta_book["mazhab"],
            "format_type": "teks",
            "total_volumes": max(1, (n_sheets + 59) // 60),
            "total_pages": n_sheets,
            "edition_info": meta_book["edition_info"],
            "relation_note": "Korpus utuh tersimpan di Cloudflare R2 — Gratis dibaca dan diunduh.",
            "source_info": meta_book["source_info"],
            "license_note": "Domain Publik / Open-Source — Gratis dibaca dan diunduh di Perpus Islam.",
            "cover_palette": "emerald",
            "is_featured": bool(meta_book["is_featured"]),
            "read_count": int(meta_book["read_count"]),
            "initial_pages": [],
        }
        api_request_json("POST", f"{base}/api/v1/admin/books", create_payload, token=api_token)

        uploaded_books += 1
        total_bytes += book_bytes
        total_sheets += n_sheets
        mb = book_bytes / (1024 * 1024)
        print(f"  [R2 OK] {meta_book['title_latin']}: {n_sheets} lembar ({len(chunks)} chunk, {mb:.2f} MB)")

    print(
        f"\nSelesai R2 import: {uploaded_books} kitab baru, {total_sheets} lembar, "
        f"{total_bytes / (1024 * 1024):.2f} MB diunggah ke Cloudflare R2."
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Importer korpus besar ke Cloudflare R2 + metadata Perpus Islam")
    parser.add_argument("--r2-worker-url", default=os.environ.get("R2_WORKER_URL", ""))
    parser.add_argument("--r2-token", default=os.environ.get("R2_INGEST_TOKEN", ""))
    parser.add_argument("--api-url", default=os.environ.get("PERPUS_API_URL", "https://perpus.moestech.my.id"))
    parser.add_argument("--email", default=os.environ.get("SUPER_ADMIN_EMAIL", ""))
    parser.add_argument("--password", default=os.environ.get("SUPER_ADMIN_PASSWORD", ""))
    parser.add_argument("--chunk-size", type=int, default=20)
    parser.add_argument("--cache-dir", default="/tmp/perpus_r2_cache")
    args = parser.parse_args()

    if not args.r2_worker_url or not args.r2_token:
        parser.error("--r2-worker-url dan --r2-token (atau env R2_WORKER_URL & R2_INGEST_TOKEN) wajib diisi.")
    if not args.email or not args.password:
        parser.error("--email dan --password (atau env SUPER_ADMIN_EMAIL & SUPER_ADMIN_PASSWORD) wajib diisi.")

    global CACHE_DIR
    CACHE_DIR = Path(args.cache_dir) if args.cache_dir else None

    all_books: list[tuple[dict[str, Any], list[dict[str, Any]]]] = []
    all_books.extend(build_ahmedbaset_hadith_r2())
    all_books.extend(build_tafsir_r2_books())

    print(f"\nTotal korpus siap unggah ke R2: {len(all_books)} kitab, {sum(len(p) for _, p in all_books)} lembar.")
    upload_and_register_r2(
        all_books,
        r2_worker_url=args.r2_worker_url,
        r2_token=args.r2_token,
        api_url=args.api_url,
        email=args.email,
        password=args.password,
        chunk_size=args.chunk_size,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
