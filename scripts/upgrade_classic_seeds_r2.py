#!/usr/bin/env python3
"""
Meng-upgrade 13 kitab klasik pesantren (yang semula hanya 3 lembar sampel seed)
ke edisi utuh tidak terpotong di Cloudflare R2 (gzipped JSON chunks).
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import import_openiti_r2 as openiti  # noqa: E402

CLASSIC_TARGETS: list[tuple[str, str, str]] = [
    ("al-majmu-syarh-muhadzdzab", "المجموع شرح المهذب (مع تكملة السبكي والمطيعي)", "data/0676Nawawi/0676Nawawi.Majmuc/0676Nawawi.Majmuc.Shamela0002186-ara1"),
    ("ihya-ulumiddin", "إحياء علوم الدين", "data/0505Ghazali/0505Ghazali.IhyaCulumDin/0505Ghazali.IhyaCulumDin.JK000001-ara1"),
    ("ianatuth-thalibin", "إعانة الطالبين", "data/1310BakriDimyati/1310BakriDimyati.HashiyaIcanaTalibin/1310BakriDimyati.HashiyaIcanaTalibin.Shamela0000963-ara1"),
    ("al-hawi-lil-fatawi", "الحاوي للفتاوي", "data/0911Suyuti/0911Suyuti.HawiLiFatawi/0911Suyuti.HawiLiFatawi.Shamela0021723-ara1"),
    ("al-iqna-abi-syuja", "الإقناع في حل ألفاظ أبي شجاع", "data/0977KhatibShirbini/0977KhatibShirbini.Iqnac/0977KhatibShirbini.Iqnac.Shamela0006121-ara1"),
    ("al-asybah-wan-nazhair", "الأشباه والنظائر", "data/0911Suyuti/0911Suyuti.Ashbah/0911Suyuti.Ashbah.Shamela0021719-ara1.completed"),
    ("alfiyah-ibnu-malik", "ألفية ابن مالك وشرحها", "data/0686IbnNazim/0686IbnNazim.SharhAlfiyya/0686IbnNazim.SharhAlfiyya.Sham19Y0018115-ara1"),
    ("risalah-qusyairiyyah", "الرسالة القشيرية", "data/0465IbnHawazinQushayri/0465IbnHawazinQushayri.RisalaQushayriyya/0465IbnHawazinQushayri.RisalaQushayriyya.Shamela0009953-ara1"),
    ("syarah-ibnu-aqil", "شرح ابن عقيل على ألفية ابن مالك", "data/0769IbnCaqilBahaDinMisri/0769IbnCaqilBahaDinMisri.SharhCalaAlfiyya/0769IbnCaqilBahaDinMisri.SharhCalaAlfiyya.ShamAY0034699-ara1"),
    ("fathul-muin", "فتح المعين بشرح قرة العين", "data/0987ZaynDinMalibari/0987ZaynDinMalibari.FathMucin/0987ZaynDinMalibari.FathMucin.Shamela0011327-ara1"),
    ("fathul-qarib", "فتح القريب المجيب", "data/0918IbnQasimShamsDinGhazzi/0918IbnQasimShamsDinGhazzi.FathQarib/0918IbnQasimShamsDinGhazzi.FathQarib.Shamela0035120-ara1"),
    ("bidayatul-hidayah", "بداية الهداية", "data/0505Ghazali/0505Ghazali.BidayatHidaya/0505Ghazali.BidayatHidaya.Shamela0012718-ara1"),
    ("al-ajurrumiyyah", "متن الآجرومية", "data/0723IbnAjrum/0723IbnAjrum.Ajrumiyya/0723IbnAjrum.Ajrumiyya.Shamela0011371-ara1"),
]


def upgrade_one(
    slug: str,
    title_ar: str,
    local_path: str,
    r2_worker_url: str,
    r2_token: str,
    chunk_size: int,
) -> tuple[str, int, int, int]:
    raw_text = openiti.download_openiti_text({"local_path": local_path, "date": local_path.split("/")[1][:4]})
    sheets = openiti.parse_openiti_to_sheets(raw_text, slug=slug, title_ar=title_ar, max_sheets=10000)
    if not sheets:
        raise RuntimeError(f"Hasil parsing kosong untuk {slug}")

    max_vol = max((int(p.get("volume_number", 1)) for p in sheets), default=1)
    chapters = [
        {
            "title": p["chapter_title"],
            "volume": p["volume_number"],
            "sheet": p["sheet_number"],
            "page": p["page_number"],
        }
        for p in sheets
    ]
    meta_obj = {"total_sheets": len(sheets), "chunk_size": chunk_size, "chapters": chapters}

    gz_bytes = openiti.r2_put_gzip_json(r2_worker_url, r2_token, f"books/{slug}/meta.json", meta_obj)
    for cidx, grp in enumerate(openiti.chunked(sheets, chunk_size), start=1):
        gz_bytes += openiti.r2_put_gzip_json(
            r2_worker_url,
            r2_token,
            f"books/{slug}/chunk-{cidx:04d}.json",
            grp,
        )
    return slug, len(sheets), max_vol, gz_bytes


def main() -> int:
    parser = argparse.ArgumentParser(description="Upgrade 13 kitab klasik seed ke edisi lengkap di R2")
    parser.add_argument("--r2-worker-url", default=os.environ.get("R2_WORKER_URL", ""))
    parser.add_argument("--r2-token", default=os.environ.get("R2_INGEST_TOKEN", ""))
    parser.add_argument("--chunk-size", type=int, default=40)
    parser.add_argument("--only", default="", help="Filter daftar slug dipisah koma")
    args = parser.parse_args()

    if not args.r2_worker_url or not args.r2_token:
        parser.error("--r2-worker-url dan --r2-token wajib diisi.")

    only_set = {s.strip() for s in args.only.split(",") if s.strip()}
    targets = [t for t in CLASSIC_TARGETS if not only_set or t[0] in only_set]

    summary: dict[str, dict[str, int]] = {}
    total_bytes = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futs = [
            pool.submit(upgrade_one, slug, title_ar, lp, args.r2_worker_url, args.r2_token, args.chunk_size)
            for slug, title_ar, lp in targets
        ]
        for fut in concurrent.futures.as_completed(futs):
            slug, n_sheets, max_vol, gz_bytes = fut.result()
            summary[slug] = {"sheets": n_sheets, "volumes": max_vol}
            total_bytes += gz_bytes
            print(f"  [OK] {slug}: {n_sheets} lembar, {max_vol} jilid ({gz_bytes / 1024:.1f} KB gzip)", flush=True)

    print("\nSUMMARY_JSON:" + json.dumps(summary, sort_keys=True))
    total_sheets = sum(v["sheets"] for v in summary.values())
    print(f"Total: {len(summary)} kitab, {total_sheets} lembar, {total_bytes / (1024 * 1024):.2f} MB gzip.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
