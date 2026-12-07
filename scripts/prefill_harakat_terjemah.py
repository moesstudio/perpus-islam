#!/usr/bin/env python3
"""
Skrip pengisian awal (batch pre-fill) Harakat & Terjemah Indonesia
ke tabel PostgreSQL `corpus_sheet_enrichments` agar tersedia instan
di Perpus Islam tanpa memanggil AI secara realtime.

Contoh penggunaan:
  # 1. Mode offline gratis (butuh `pip install mishkal`) untuk 20 lembar pertama:
  DATABASE_URL="postgres://..." python3 scripts/prefill_harakat_terjemah.py \
      --mode harakat-offline --books ianatuth-thalibin,fathul-muin --limit-sheets 20

  # 2. Mode batch Gemini Flash-Lite (mengisi Harakat + Terjemah Indonesia):
  DATABASE_URL="postgres://..." GEMINI_API_KEY="AIza..." python3 scripts/prefill_harakat_terjemah.py \
      --mode gemini --books ianatuth-thalibin --limit-sheets 50
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
import urllib.error
import urllib.request
from typing import Any

DEFAULT_BOOKS = [
    "ianatuth-thalibin",
    "fathul-muin",
    "al-majmu-syarh-muhadzdzab",
    "tafsir-ibnu-katsir",
    "shahih-bukhari",
    "riyadhus-shalihin",
    "syarah-ibnu-aqil",
]

DEFAULT_R2_BASE = "https://corpus.moestech.my.id"


def sanitize_arabic_html(raw: str) -> str:
    text = re.sub(r"<span[^>]*class=[\"']?matn-hr[\"']?[^>]*>.*?</span>", "\n\n", raw, flags=re.I | re.S)
    text = re.sub(r"<hr\s*/?>", "\n\n", text, flags=re.I)
    text = re.sub(r"<br\s*/?>|</p>|</div>|<div[^>]*>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    text = (
        text.replace("&nbsp;", " ")
        .replace("\u00a0", " ")
        .replace("&amp;", "&")
        .replace("&quot;", '"')
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
    )
    lines = [ln.strip() for ln in text.splitlines() if ln.strip() == "" or not re.match(r"^[.\s·•\-_=]+$", ln.strip())]
    return "\n".join(lines).strip()


def fetch_json(url: str) -> Any:
    req = urllib.request.Request(url, headers={"User-Agent": "PerpusIslamPrefill/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def gemini_enrich_sheet(api_key: str, model: str, title: str, arabic_text: str) -> tuple[str, str]:
    prompt = (
        f"Anda adalah ahli bahasa Arab klasik (turats) dan pesantren Indonesia.\n"
        f"Kitab: {title}\n\n"
        f"Berikan dua hasil dalam format JSON valid persis dengan kunci:\n"
        f'{{"harakat": "<teks Arab di atas lengkap dengan syakal/harakat sesuai kaidah nahwu-sharaf>", '
        f'"translation_id": "<terjemahan bahasa Indonesia yang fasih, akurat, dan mudah dipahami santri>"}}\n\n'
        f"Teks Arab:\n{arabic_text[:5000]}"
    )
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    txt = data["candidates"][0]["content"]["parts"][0]["text"]
    parsed = json.loads(txt)
    return str(parsed.get("harakat", "")).strip(), str(parsed.get("translation_id", "")).strip()


def main() -> int:
    parser = argparse.ArgumentParser(description="Pre-fill Harakat & Terjemah ke database Perpus Islam")
    parser.add_argument("--books", default=",".join(DEFAULT_BOOKS), help="Daftar slug kitab dipisah koma")
    parser.add_argument("--mode", choices=["harakat-offline", "gemini"], default="harakat-offline")
    parser.add_argument("--limit-sheets", type=int, default=20, help="Maksimal lembar per kitab")
    parser.add_argument("--r2-base", default=os.environ.get("R2_PUBLIC_BASE_URL", DEFAULT_R2_BASE))
    parser.add_argument("--db-url", default=os.environ.get("DATABASE_URL", ""))
    parser.add_argument("--gemini-model", default=os.environ.get("GEMINI_MODEL", "gemini-2.5-flash-lite"))
    parser.add_argument("--dry-run", action="store_true", help="Uji tanpa menulis ke database")
    args = parser.parse_args()

    vocalizer = None
    if args.mode == "harakat-offline":
        try:
            import mishkal.tashkeel  # type: ignore
            vocalizer = mishkal.tashkeel.TashkeelClass()
        except ImportError:
            print("Paket 'mishkal' belum terpasang. Jalankan: pip install mishkal", file=sys.stderr)
            return 1
    else:
        api_key = os.environ.get("GEMINI_API_KEY", "").strip()
        if not api_key:
            print("GEMINI_API_KEY wajib diisi untuk --mode gemini.", file=sys.stderr)
            return 1

    conn = None
    if not args.dry_run:
        if not args.db_url:
            print("DATABASE_URL / --db-url wajib diisi (kecuali --dry-run).", file=sys.stderr)
            return 1
        try:
            import psycopg  # type: ignore
            conn = psycopg.connect(args.db_url, autocommit=True)
        except ImportError:
            print("Paket 'psycopg[binary]' belum terpasang. Jalankan: pip install 'psycopg[binary]'", file=sys.stderr)
            return 1

    slugs = [s.strip() for s in args.books.split(",") if s.strip()]
    r2_base = args.r2_base.rstrip("/")
    total_saved = 0

    for slug in slugs:
        try:
            meta = fetch_json(f"{r2_base}/books/{slug}/meta.json")
        except urllib.error.URLError as exc:
            print(f"[SKIP] {slug}: gagal unduh meta.json ({exc})")
            continue

        total_sheets = int(meta.get("total_sheets", 0))
        chunk_size = max(1, int(meta.get("chunk_size", 50)))
        target_count = min(total_sheets, max(1, args.limit_sheets))
        needed_chunks = max(1, math.ceil(target_count / chunk_size))
        book_id = None

        if conn is not None:
            with conn.cursor() as cur:
                cur.execute("SELECT id, title_latin FROM corpus_books WHERE slug = %s", (slug,))
                row = cur.fetchone()
                if not row:
                    print(f"[SKIP] {slug}: tidak ditemukan di corpus_books")
                    continue
                book_id, title_latin = row
        else:
            title_latin = slug

        print(f"==> Memproses {slug} ({target_count} lembar, mode={args.mode})...")
        processed = 0
        for cidx in range(1, needed_chunks + 1):
            pages = fetch_json(f"{r2_base}/books/{slug}/chunk-{cidx:04d}.json")
            for p in pages:
                if processed >= target_count:
                    break
                sn = int(p["sheet_number"])
                clean_text = sanitize_arabic_html(p.get("content_arabic_raw", ""))
                if not clean_text:
                    continue

                if args.mode == "harakat-offline":
                    harakat = vocalizer.tashkeel(clean_text)  # type: ignore[union-attr]
                    trans = ""
                    src = "prefill_mishkal"
                else:
                    harakat, trans = gemini_enrich_sheet(
                        os.environ["GEMINI_API_KEY"], args.gemini_model, title_latin, clean_text
                    )
                    src = f"prefill_{args.gemini_model}"

                if args.dry_run:
                    print(f"  [DRY-RUN] {slug} lembar {sn}: harakat={len(harakat)} chars, trans={len(trans)} chars")
                elif conn is not None and book_id:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            INSERT INTO corpus_sheet_enrichments
                              (book_id, sheet_number, content_with_harakat, translation_id, source, updated_at)
                            VALUES (%s, %s, %s, %s, %s, now())
                            ON CONFLICT (book_id, sheet_number) DO UPDATE SET
                              content_with_harakat = CASE WHEN EXCLUDED.content_with_harakat <> '' THEN EXCLUDED.content_with_harakat ELSE corpus_sheet_enrichments.content_with_harakat END,
                              translation_id = CASE WHEN EXCLUDED.translation_id <> '' THEN EXCLUDED.translation_id ELSE corpus_sheet_enrichments.translation_id END,
                              source = EXCLUDED.source,
                              updated_at = now()
                            """,
                            (book_id, sn, harakat, trans, src),
                        )
                processed += 1
                total_saved += 1

    if conn is not None:
        conn.close()
    print(f"Selesai. Total lembar diproses: {total_saved}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
