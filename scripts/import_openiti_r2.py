#!/usr/bin/env python3
"""
Importer kurasi 2.000+ kitab turats Arab klasik dari OpenITI Release 2025
ke Cloudflare R2 (gzipped JSON chunks) + Supabase PostgreSQL metadata.

Setiap kitab disimpan dalam bentuk ringkas & terkompresi gzip (hemat ~8x ruang R2),
sehingga 2.000 kitab lengkap hanya memakan sebagian kecil dari kuota gratis 10 GB R2.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import csv
import gzip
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

USER_AGENT = "PerpusIslamOpenITIR2/1.0"
OPENITI_META_URL = "https://raw.githubusercontent.com/OpenITI/RELEASE/master/metadata/OpenITI_metadata_2025-1-9.tsv"

RE_MARKDOWN_HEADING = re.compile(r"^###\s*\|+\s*(.+)$")
RE_PAGE_MARKER = re.compile(r"PageV(\d+)P(\d+)")
RE_STRIP_NOISE = re.compile(r"(?:ms\d+|PageV\d+P\d+|~~|#~#|%~%|###\s*\$+|@\w+)")
RE_SPACES = re.compile(r"[ \t]+")
RE_MULTI_NL = re.compile(r"\n{3,}")

QUOTAS: list[tuple[str, int]] = [
    ("Fiqih", 320),
    ("Hadits", 280),
    ("Nahwu dan Sharaf", 180),
    ("Kisah dan Biografi", 200),
    ("Tasawuf", 150),
    ("Akhlak dan Adab", 160),
    ("Tafsir", 150),
    ("Tauhid dan Aqidah", 140),
    ("Takhrij dan 'Ilal", 80),
    ("Ushul Fiqih", 90),
    ("Ilmu Hadits", 70),
    ("Rijal Hadits", 60),
    ("Balaghah", 50),
    ("Sirah dan Tarikh", 50),
    ("Tajwid", 10),
    ("Dakwah dan Pemikiran", 10),
]

PRINT_LOCK = threading.Lock()


def log(msg: str) -> None:
    with PRINT_LOCK:
        print(msg, flush=True)


def slugify(text: str) -> str:
    s = text.lower().strip()
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return s.strip("-")


def chunked(items: list[Any], size: int) -> list[list[Any]]:
    return [items[i : i + size] for i in range(0, len(items), size)]


def clean_field(raw: str | None) -> str:
    if not raw:
        return ""
    part = raw.split("::")[0].strip()
    return re.sub(r"\s+", " ", part)


def detect_fan(tags: str, title_ar: str, title_lat: str) -> str | None:
    t = tags.lower()
    ar = title_ar
    lat = title_lat.lower()

    if "_takhrij" in t or "التخريج والزوائد" in tags or "تخريج" in ar or "العلل والسؤالات" in tags or "العلل" in ar:
        return "Takhrij dan 'Ilal"
    if "تراجم الرواة" in tags or "_rijal" in t or "تهذيب" in ar or "الثقات" in ar or "الضعفاء" in ar or "الجرح والتعديل" in ar:
        return "Rijal Hadits"
    if "علوم الحديث" in tags or "_mustalah" in t or "مصطلح" in ar or "علوم الحديث" in ar:
        return "Ilmu Hadits"
    if "أصول الفقه" in tags or "_usul" in t or "أصول الفقه" in ar or "القواعد الفقهية" in ar:
        return "Ushul Fiqih"
    if "_nahw" in t or "_sarf" in t or "النحو والصرف" in tags or "نحو" in ar or "إعراب" in ar or "الأجرومية" in ar or "الألفية" in ar or "صرف" in ar:
        return "Nahwu dan Sharaf"
    if "_balagha" in t or "البلاغة" in tags or "بلاغة" in ar or "المعاني" in ar and "تفسير" not in ar:
        return "Balaghah"
    if "التجويد" in tags or "_tajwid" in t or "القراءات" in tags or "تجويد" in ar or "قراءات" in ar:
        return "Tajwid"
    if "_tafsir" in t or "التفاسير" in tags or "تفسير" in ar:
        return "Tafsir"
    if "_fiqh" in t or "gal@fiqh" in t or "فقه " in tags or "الفتاوى" in tags or "فقه" in ar or "المذهب" in ar or "فتاوى" in ar:
        return "Fiqih"
    if "_hadith" in t or "gal@hadith" in t or "متون الحديث" in tags or "شروح الحديث" in tags or "الأجزاء الحديثية" in tags or "_ajza" in t or "الحديث" in ar or "صحيح" in ar or "سنن" in ar or "مسند" in ar:
        return "Hadits"
    if "_caqaid" in t or "العقيدة" in tags or "توحيد" in ar or "عقيدة" in ar or "الإيمان" in ar:
        return "Tauhid dan Aqidah"
    if "_sira" in t or "السيرة والشمائل" in tags or "سيرة" in ar or "مغازي" in ar:
        return "Sirah dan Tarikh"
    if "_raqaiq" in t or "الرقاق والآداب" in tags or "تصوف" in ar or "الزهد" in ar or "قلوب" in ar or "الإحياء" in ar:
        return "Tasawuf"
    if "_akhlaq" in t or "_adab" in t or "_adhkar" in t or "أدب" in ar or "أخلاق" in ar or "أذكار" in ar:
        return "Akhlak dan Adab"
    if "_tarajim" in t or "_tabaqat" in t or "_tarikh" in t or "التراجم والطبقات" in tags or "التاريخ" in tags or "طبقات" in ar or "تاريخ" in ar:
        return "Kisah dan Biografi"
    if "_masail" in t or "_qura" in t or "_quran" in t or "علوم القرآن" in tags:
        return "Tafsir"
    if "دعوة" in ar or "فكر" in ar or "نصيحة" in ar:
        return "Dakwah dan Pemikiran"
    if "_sunni" in t or "gal@literature-islamic" in t or "gal@history" in t:
        return "Akhlak dan Adab"
    if "_macajim" in t or "_gharib" in t:
        return "Nahwu dan Sharaf"
    if lat:
        return None
    return None


def detect_mazhab(tags: str, title_ar: str) -> str:
    t = tags.lower()
    if "فقه شافعي" in tags or "gal@shafii" in t or "الشافعي" in title_ar:
        return "syafii"
    if "فقه مالكي" in tags or "gal@maliki" in t or "المالكي" in title_ar:
        return "maliki"
    if "فقه حنفي" in tags or "gal@hanafi" in t or "الحنفي" in title_ar:
        return "hanafi"
    if "فقه حنبلي" in tags or "gal@hanbali" in t or "الحنبلي" in title_ar or "ابن تيمية" in tags or "ابن القيم" in tags:
        return "hanbali"
    return "general"


def load_curated_openiti(tsv_path: Path, limit: int) -> list[dict[str, str]]:
    if not tsv_path.exists():
        log(f"Mengunduh metadata OpenITI 2025 -> {tsv_path}...")
        req = urllib.request.Request(OPENITI_META_URL, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=90) as resp:
            tsv_path.write_bytes(resp.read())

    candidates_by_fan: dict[str, list[dict[str, str]]] = {fan: [] for fan, _ in QUOTAS}
    overflow: list[dict[str, str]] = []
    seen_book_keys: set[str] = set()

    with tsv_path.open("r", encoding="utf-8") as f:
        for row in csv.DictReader(f, delimiter="\t"):
            if row.get("status") != "pri" or row.get("language") != "ara":
                continue
            if row.get("uncorrected_OCR") == "True":
                continue
            try:
                clen = int(row.get("char_length") or 0)
            except ValueError:
                continue
            if clen < 3_000 or clen > 2_500_000:
                continue
            title_ar = clean_field(row.get("title_ar"))
            local_path = (row.get("local_path") or "").strip()
            if not title_ar or not local_path:
                continue

            book_uri = (row.get("book") or row.get("version_uri") or local_path).strip()
            if book_uri in seen_book_keys:
                continue

            fan = detect_fan(row.get("tags") or "", title_ar, row.get("title_lat") or "")
            if not fan:
                continue

            seen_book_keys.add(book_uri)
            row["_fan"] = fan
            row["_clen"] = str(clen)
            candidates_by_fan[fan].append(row)

    # Prioritaskan kitab dengan ukuran menengah-lengkap & bertanda COMPLETED
    def priority_key(r: dict[str, str]) -> tuple[int, int, int]:
        tags = r.get("tags") or ""
        completed = 1 if "COMPLETED" in tags else 0
        no_issues = 1 if "NO_MAJOR_ISSUES" in tags else 0
        clen = int(r["_clen"])
        return (-completed, -no_issues, -clen)

    selected: list[dict[str, str]] = []
    selected_uris: set[str] = set()

    for fan, quota in QUOTAS:
        pool = sorted(candidates_by_fan.get(fan, []), key=priority_key)
        for row in pool[:quota]:
            uri = row.get("version_uri") or row["local_path"]
            if uri not in selected_uris:
                selected.append(row)
                selected_uris.add(uri)
        for row in pool[quota:]:
            overflow.append(row)

    if len(selected) < limit:
        overflow.sort(key=priority_key)
        for row in overflow:
            if len(selected) >= limit:
                break
            uri = row.get("version_uri") or row["local_path"]
            if uri not in selected_uris:
                selected.append(row)
                selected_uris.add(uri)

    return selected[:limit]


def download_openiti_text(row: dict[str, str], retries: int = 3) -> str:
    lp = row["local_path"].strip()
    urls = [f"https://raw.githubusercontent.com/OpenITI/RELEASE/master/{lp}"]
    try:
        date_val = int(row.get("date") or 0)
        if date_val > 0:
            cent = ((date_val - 1) // 25 + 1) * 25
            urls.append(f"https://raw.githubusercontent.com/OpenITI/{cent:04d}AH/master/{lp}")
    except ValueError:
        pass

    last_err: Exception | None = None
    for url in urls:
        for attempt in range(retries):
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            try:
                with urllib.request.urlopen(req, timeout=45) as resp:
                    return resp.read().decode("utf-8", errors="ignore")
            except urllib.error.HTTPError as exc:
                last_err = exc
                if exc.code == 404:
                    break
                time.sleep(0.8 * (attempt + 1))
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                last_err = exc
                time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"Gagal unduh {lp}: {last_err}")


def parse_openiti_to_sheets(raw_text: str, slug: str, title_ar: str, max_sheets: int = 1000) -> list[dict[str, Any]]:
    body = raw_text.split("#META#Header#End#", 1)[-1]
    sheets: list[dict[str, Any]] = []

    current_chapter = title_ar
    current_vol = 1
    current_page = 1
    buf: list[str] = []
    buf_len = 0
    sheet_num = 1

    def flush() -> None:
        nonlocal buf, buf_len, sheet_num
        text = "\n".join(buf).strip()
        text = RE_MULTI_NL.sub("\n\n", text)
        buf = []
        buf_len = 0
        if len(text) < 25:
            return
        sheets.append(
            {
                "id": f"r2-{slug}-s{sheet_num}",
                "book_id": f"r2-{slug}",
                "volume_number": current_vol,
                "page_number": current_page,
                "sheet_number": sheet_num,
                "chapter_title": current_chapter[:160],
                "content_arabic_raw": text,
                "has_harakat": False,
                "translation_id_cached": "",
            }
        )
        sheet_num += 1

    for line in body.splitlines():
        if sheet_num > max_sheets:
            break
        s = line.strip()
        if not s or s.startswith("#META#"):
            continue
        m_head = RE_MARKDOWN_HEADING.match(s)
        if m_head:
            heading = RE_STRIP_NOISE.sub("", m_head.group(1)).strip()
            if heading:
                if buf_len >= 1200:
                    flush()
                current_chapter = heading
                buf.append(heading)
                buf_len += len(heading) + 1
            continue

        m_pg = RE_PAGE_MARKER.search(s)
        if m_pg:
            current_vol = max(1, int(m_pg.group(1)))
            current_page = max(1, int(m_pg.group(2)))

        if s.startswith("### "):
            s = s[4:].strip()
        elif s.startswith("# "):
            s = s[2:].strip()

        cleaned = RE_STRIP_NOISE.sub(" ", s)
        cleaned = RE_SPACES.sub(" ", cleaned).strip()
        if not cleaned:
            continue

        buf.append(cleaned)
        buf_len += len(cleaned) + 1
        if buf_len >= 3000:
            flush()

    if sheet_num <= max_sheets and buf:
        flush()

    return sheets


def api_request_json(
    method: str,
    url: str,
    payload: dict[str, Any] | None = None,
    token: str | None = None,
    timeout: int = 90,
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


def r2_put_gzip_json(worker_base: str, r2_token: str, key: str, data: Any, retries: int = 5) -> int:
    url = f"{worker_base.rstrip('/')}/{key.lstrip('/')}"
    raw_json = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    gz_bytes = gzip.compress(raw_json, compresslevel=6)
    headers = {
        "User-Agent": USER_AGENT,
        "X-Upload-Token": r2_token,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Encoding": "gzip",
    }
    last_err: Exception | None = None
    for attempt in range(retries):
        req = urllib.request.Request(url, data=gz_bytes, headers=headers, method="PUT")
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                resp.read()
                return len(gz_bytes)
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, OSError) as exc:
            last_err = exc
            time.sleep(0.8 * (2**attempt))
    raise RuntimeError(f"Gagal unggah R2 {key}: {last_err}")


def make_book_metadata(row: dict[str, str], n_sheets: int) -> dict[str, Any]:
    title_ar = clean_field(row.get("title_ar")) or "كتاب تراثي"
    raw_lat = clean_field(row.get("title_lat"))
    if len(raw_lat) < 2:
        raw_lat = clean_field(row.get("book")).split(".")[-1] or "Kitab Turats"
    title_latin = raw_lat[:140]

    author_lat = clean_field(row.get("author_lat_shuhra")) or clean_field(row.get("author_lat")) or clean_field(row.get("author_from_uri")) or "Ulama Klasik"
    if len(author_lat) < 2:
        author_lat = "Ulama Klasik"
    author_ar = clean_field(row.get("author_ar")) or author_lat

    uri_key = row.get("version_uri") or row["local_path"]
    id_hash = hashlib.sha1(uri_key.encode("utf-8")).hexdigest()[:6]
    base_slug = slugify(f"{title_latin[:52]}-{id_hash}") or f"kitab-{id_hash}"

    date_str = (row.get("date") or "").strip()
    wafat_note = f"Wafat ~{date_str} H · " if date_str.isdigit() else ""
    fan_name = row["_fan"]
    mazhab = detect_mazhab(row.get("tags") or "", title_ar)

    return {
        "slug": base_slug,
        "title_latin": title_latin,
        "title_arabic": title_ar,
        "author_name": author_lat[:120],
        "author_name_arabic": author_ar[:120],
        "fan_name": fan_name,
        "mazhab": mazhab,
        "format_type": "teks",
        "total_volumes": max(1, (n_sheets + 59) // 60),
        "total_pages": n_sheets,
        "edition_info": f"{wafat_note}Edisi Digital R2 · {n_sheets} Lembar",
        "relation_note": "Korpus Turats OpenITI 2025 (R2 Gzip) — Gratis dibaca dan diunduh.",
        "source_info": f"r2:perpus-islam-corpus/books/{base_slug}",
        "license_note": "OpenITI / Domain Publik — Gratis dibaca dan diunduh di Perpus Islam.",
        "cover_palette": "emerald",
        "is_featured": False,
        "read_count": max(100, min(5500, n_sheets * 12)),
        "initial_pages": [],
    }


def process_one_book(
    row: dict[str, str],
    r2_worker_url: str,
    r2_token: str,
    chunk_size: int,
) -> tuple[dict[str, Any], int, int]:
    uri_key = row.get("version_uri") or row["local_path"]
    id_hash = hashlib.sha1(uri_key.encode("utf-8")).hexdigest()[:6]
    raw_lat = clean_field(row.get("title_lat")) or clean_field(row.get("book")).split(".")[-1] or "Kitab Turats"
    if len(raw_lat) < 2:
        raw_lat = "Kitab Turats"
    slug = slugify(f"{raw_lat[:52]}-{id_hash}") or f"kitab-{id_hash}"
    title_ar = clean_field(row.get("title_ar")) or "كتاب تراثي"

    raw_text = download_openiti_text(row)
    sheets = parse_openiti_to_sheets(raw_text, slug=slug, title_ar=title_ar)
    if not sheets:
        raise RuntimeError(f"Teks kosong setelah parsing: {slug}")

    chapters = [
        {"title": p["chapter_title"], "sheet": p["sheet_number"], "page": p["page_number"]}
        for p in sheets
    ]
    meta_obj = {"total_sheets": len(sheets), "chunk_size": chunk_size, "chapters": chapters}

    gz_bytes = r2_put_gzip_json(r2_worker_url, r2_token, f"books/{slug}/meta.json", meta_obj)
    for cidx, grp in enumerate(chunked(sheets, chunk_size), start=1):
        gz_bytes += r2_put_gzip_json(
            r2_worker_url,
            r2_token,
            f"books/{slug}/chunk-{cidx:04d}.json",
            grp,
        )

    book_meta = make_book_metadata(row, n_sheets=len(sheets))
    return book_meta, len(sheets), gz_bytes


def main() -> int:
    parser = argparse.ArgumentParser(description="Importer kurasi 2.000+ kitab OpenITI ke Cloudflare R2")
    parser.add_argument("--r2-worker-url", default=os.environ.get("R2_WORKER_URL", ""))
    parser.add_argument("--r2-token", default=os.environ.get("R2_INGEST_TOKEN", ""))
    parser.add_argument("--api-url", default=os.environ.get("PERPUS_API_URL", "https://perpus.moestech.my.id"))
    parser.add_argument("--email", default=os.environ.get("SUPER_ADMIN_EMAIL", ""))
    parser.add_argument("--password", default=os.environ.get("SUPER_ADMIN_PASSWORD", ""))
    parser.add_argument("--tsv-path", default="/tmp/openiti_meta.tsv")
    parser.add_argument("--limit", type=int, default=2000)
    parser.add_argument("--workers", type=int, default=12)
    parser.add_argument("--chunk-size", type=int, default=40)
    parser.add_argument("--batch-register", type=int, default=40)
    args = parser.parse_args()

    if not args.r2_worker_url or not args.r2_token:
        parser.error("--r2-worker-url dan --r2-token (atau env R2_WORKER_URL & R2_INGEST_TOKEN) wajib diisi.")
    if not args.email or not args.password:
        parser.error("--email dan --password (atau env SUPER_ADMIN_EMAIL & SUPER_ADMIN_PASSWORD) wajib diisi.")

    selected = load_curated_openiti(Path(args.tsv_path), limit=args.limit)
    log(f"Terpilih {len(selected)} kitab OpenITI untuk kurasi R2.")

    base = args.api_url.rstrip("/")
    log(f"Login Super Admin ke {base} sebagai {args.email}...")
    login_resp = api_request_json("POST", f"{base}/api/v1/auth/login", {"email": args.email, "password": args.password})
    api_token = login_resp.get("token") or login_resp.get("access_token")
    if not api_token:
        raise RuntimeError("Login gagal: token tidak ditemukan.")

    books_resp = api_request_json("GET", f"{base}/api/v1/admin/books", token=api_token)
    existing_slugs = {
        b["slug"] for b in books_resp.get("books", []) if isinstance(b, dict) and "slug" in b
    }

    pending_rows = []
    skipped = 0
    for row in selected:
        meta_preview = make_book_metadata(row, n_sheets=1)
        if meta_preview["slug"] in existing_slugs:
            skipped += 1
        else:
            pending_rows.append(row)

    log(f"Sudah ada: {skipped} kitab. Siap diproses & diunggah: {len(pending_rows)} kitab.")
    if not pending_rows:
        log("Semua kitab target sudah ada di katalog.")
        return 0

    total_uploaded_books = 0
    total_sheets = 0
    total_gz_bytes = 0
    failures = 0

    for b_idx, batch_rows in enumerate(chunked(pending_rows, args.batch_register), start=1):
        register_payloads: list[dict[str, Any]] = []
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
            futs = {
                pool.submit(
                    process_one_book,
                    row,
                    args.r2_worker_url,
                    args.r2_token,
                    args.chunk_size,
                ): row
                for row in batch_rows
            }
            for fut in concurrent.futures.as_completed(futs):
                try:
                    book_meta, n_sheets, gz_bytes = fut.result()
                    register_payloads.append(book_meta)
                    total_sheets += n_sheets
                    total_gz_bytes += gz_bytes
                except Exception as exc:
                    failures += 1
                    log(f"   ! Gagal 1 kitab: {exc}")

        if register_payloads:
            try:
                res = api_request_json(
                    "POST",
                    f"{base}/api/v1/admin/books/import-json",
                    {"books": register_payloads},
                    token=api_token,
                    timeout=120,
                )
                count_reg = int(res.get("imported_count", len(register_payloads)))
                total_uploaded_books += count_reg
            except Exception as exc:
                log(f"   ! Batch import-json gagal, fallback per-kitab: {exc}")
                for item in register_payloads:
                    try:
                        api_request_json("POST", f"{base}/api/v1/admin/books", item, token=api_token, timeout=60)
                        total_uploaded_books += 1
                    except Exception as inner:
                        failures += 1
                        log(f"     ! Gagal daftar {item['slug']}: {inner}")

        mb = total_gz_bytes / (1024 * 1024)
        log(
            f"[Batch {b_idx}] Terdaftar: {total_uploaded_books}/{len(pending_rows)} kitab "
            f"({total_sheets} lembar, {mb:.2f} MB gzip di R2, gagal: {failures})"
        )

    log(
        f"\nSELESAI: {total_uploaded_books} kitab baru ditambahkan ke Perpus Islam, "
        f"{total_sheets} lembar Arab, total unggahan gzip {total_gz_bytes / (1024 * 1024):.2f} MB."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
