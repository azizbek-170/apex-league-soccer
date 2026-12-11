"""Rasmlar hisobotini tuzadi: data/photos/rasmlar_royxati.csv

Har bir futbolchi uchun kutilayotgan fayl nomi va rasm bor-yo'qligi yoziladi.
Ishga tushirish (backend papkasida):  .venv\\Scripts\\python tools\\photo_report.py
Rasmlarni data/photos/ ga shu nomlar bilan qo'ying (.jpg, .jpeg, .png yoki .webp).
Faqat foydalanish huquqi bor (litsenziyali) rasmlarni qo'ying.
"""

import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import db  # noqa: E402


def main() -> None:
    conn = db.connect()
    db.init_db(conn)
    stats = db.link_photos(conn)
    rows = conn.execute("SELECT id, name, club, position, is_legend, photo FROM players ORDER BY is_legend, name").fetchall()
    out = db.PHOTOS_DIR / "rasmlar_royxati.csv"
    db.PHOTOS_DIR.mkdir(parents=True, exist_ok=True)
    with open(out, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["id", "name", "club", "position", "legend", "expected_file", "status"])
        for r in rows:
            w.writerow([r["id"], r["name"], r["club"], r["position"], "ha" if r["is_legend"] else "",
                        f"{db.photo_slug(r['name'])}.jpg", r["photo"] or "YO'Q"])
    print(f"futbolchilar: {stats['players']}, rasmi bor: {stats['with_photo']}, rasmi yo'q: {stats['without_photo']}, "
          f"rasm fayllari: {stats['files']}")
    print(f"ro'yxat: {out}")


if __name__ == "__main__":
    main()
