"""SQLite ulanishi, sxema va CSV'dan seed.

Ma'lumotlar to'plami `ALS_DATASET` muhit o'zgaruvchisi bilan tanlanadi:
  real      -> data/real/*.csv  (standart; haqiqiy ismlar, taxminiy reytinglar, faqat lokal demo)
  fictional -> data/fictional/*.csv (do'konga chiqarish uchun xavfsiz to'qima baza)
"""

from __future__ import annotations

import csv
import json
import os
import sqlite3
from pathlib import Path

from . import rules

ROOT = Path(__file__).resolve().parents[1]
DATASET = os.environ.get("ALS_DATASET", "real")
DATA_DIR = ROOT / "data" / DATASET
DB_PATH = Path(os.environ.get("ALS_DB_PATH", ROOT / f"als3_{DATASET}.sqlite3"))  # v3 sxema: yangi fayl
PHOTOS_DIR = ROOT / "data" / "photos"

SCHEMA = """
CREATE TABLE IF NOT EXISTS players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    position TEXT NOT NULL,
    nation TEXT NOT NULL,
    club TEXT NOT NULL,
    source_rating INTEGER NOT NULL,
    base_rating INTEGER NOT NULL,
    stats TEXT NOT NULL,
    is_legend INTEGER NOT NULL DEFAULT 0,
    fame TEXT,
    photo TEXT
);
CREATE TABLE IF NOT EXISTS profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id TEXT NOT NULL UNIQUE,
    team_name TEXT NOT NULL,
    dollars INTEGER NOT NULL,
    diamonds INTEGER NOT NULL DEFAULT 0,
    ap INTEGER NOT NULL DEFAULT 0,
    ap_period INTEGER NOT NULL DEFAULT 0,
    market_seq INTEGER NOT NULL DEFAULT 0,
    formation TEXT NOT NULL DEFAULT '4-3-3',
    lineup TEXT NOT NULL DEFAULT '[]',
    league_round INTEGER NOT NULL DEFAULT 0,
    league_season INTEGER NOT NULL DEFAULT 1,
    league_id TEXT NOT NULL DEFAULT 'premier_league',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS owned_players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL REFERENCES profiles(id),
    player_id INTEGER NOT NULL REFERENCES players(id),
    level INTEGER NOT NULL DEFAULT 0,
    acquired_price INTEGER NOT NULL DEFAULT 0,
    acquired_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(profile_id, player_id)
);
CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL REFERENCES profiles(id),
    mode TEXT NOT NULL DEFAULT 'quick',
    opponent TEXT,
    goals_for INTEGER NOT NULL,
    goals_against INTEGER NOT NULL,
    reward INTEGER NOT NULL,
    diamonds INTEGER NOT NULL DEFAULT 0,
    ap INTEGER NOT NULL DEFAULT 0,
    match_key TEXT,
    response TEXT,
    played_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS league_rows (
    profile_id INTEGER NOT NULL REFERENCES profiles(id),
    team TEXT NOT NULL,
    strength INTEGER NOT NULL,
    is_user INTEGER NOT NULL DEFAULT 0,
    played INTEGER NOT NULL DEFAULT 0,
    won INTEGER NOT NULL DEFAULT 0,
    drawn INTEGER NOT NULL DEFAULT 0,
    lost INTEGER NOT NULL DEFAULT 0,
    gf INTEGER NOT NULL DEFAULT 0,
    ga INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (profile_id, team)
);
CREATE TABLE IF NOT EXISTS fixtures (
    profile_id INTEGER NOT NULL REFERENCES profiles(id),
    round INTEGER NOT NULL,
    home TEXT NOT NULL,
    away TEXT NOT NULL,
    hg INTEGER NOT NULL,
    ag INTEGER NOT NULL,
    PRIMARY KEY (profile_id, round, home)
);
CREATE TABLE IF NOT EXISTS cups (
    profile_id INTEGER PRIMARY KEY REFERENCES profiles(id),
    season INTEGER NOT NULL,
    state TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS backup_codes (
    profile_id INTEGER PRIMARY KEY REFERENCES profiles(id),
    code_hash TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS ap_claims (
    profile_id INTEGER NOT NULL REFERENCES profiles(id),
    period INTEGER NOT NULL,
    tier INTEGER NOT NULL,
    PRIMARY KEY (profile_id, period, tier)
);
CREATE TABLE IF NOT EXISTS market (
    profile_id INTEGER NOT NULL REFERENCES profiles(id),
    slot INTEGER NOT NULL,
    player_id INTEGER NOT NULL REFERENCES players(id),
    sold INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (profile_id, slot)
);
"""


def connect(path: Path | str | None = None) -> sqlite3.Connection:
    conn = sqlite3.connect(str(path or DB_PATH), check_same_thread=False, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _load_csv(conn: sqlite3.Connection, file: Path, is_legend: bool) -> None:
    with open(file, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            source = int(row["source_rating"])
            stats = {k: int(row[k]) for k in rules.STAT_KEYS}
            conn.execute(
                "INSERT INTO players(name, position, nation, club, source_rating, base_rating, stats, is_legend, fame, photo)"
                " VALUES (?,?,?,?,?,?,?,?,?,?)",
                (
                    row["name"], row["position"], row["nation"], row["club"], source,
                    rules.als_base_rating(source), json.dumps(stats), int(is_legend),
                    row.get("fame") or None, row.get("photo") or None,
                ),
            )


PHOTO_EXTS = (".jpg", ".jpeg", ".png", ".webp")


def photo_slug(name: str) -> str:
    """Rasm fayli nomi uchun: 'Kylian Mbappé' -> 'kylian-mbappe'."""
    import re
    import unicodedata

    base = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", base.lower()).strip("-")


def _photo_files() -> dict[str, str]:
    """data/photos dagi rasmlar: kalit (fayl nomi kengaytmasiz, kichik harf) -> fayl nomi."""
    if not PHOTOS_DIR.is_dir():
        return {}
    out: dict[str, str] = {}
    for f in sorted(PHOTOS_DIR.iterdir()):
        if f.is_file() and f.suffix.lower() in PHOTO_EXTS and f.stat().st_size > 0:
            out[f.stem.lower()] = f.name
            out[photo_slug(f.stem)] = f.name
    return out


def link_photos(conn: sqlite3.Connection) -> dict:
    """Har bir futbolchiga rasmni bog'laydi. Ustuvorlik:
    1) CSV `photo` ustunidagi https manzil yoki mavjud fayl;
    2) `data/photos/<slug>.jpg|png|webp` (masalan `erling-haaland.jpg`);
    3) `data/photos/<id>.jpg|png|webp`.
    Mos rasm topilmasa `photo` NULL bo'ladi va ilova sprite ko'rsatadi."""
    files = _photo_files()
    csv_photo: dict[str, str] = {}
    for name in ("players.csv", "legends.csv"):
        path = DATA_DIR / name
        if path.exists():
            with open(path, encoding="utf-8") as f:
                for row in csv.DictReader(f):
                    if row.get("photo"):
                        csv_photo[row["name"]] = row["photo"]
    linked = 0
    rows = conn.execute("SELECT id, name FROM players").fetchall()
    for r in rows:
        photo = None
        given = csv_photo.get(r["name"])
        if given and (given.startswith("https://") or (PHOTOS_DIR / given).is_file()):
            photo = given
        else:
            photo = files.get(photo_slug(r["name"])) or files.get(str(r["id"]))
        conn.execute("UPDATE players SET photo = ? WHERE id = ?", (photo, r["id"]))
        linked += photo is not None
    conn.commit()
    return {"players": len(rows), "with_photo": linked, "without_photo": len(rows) - linked, "files": len(set(files.values()))}


def init_db(conn: sqlite3.Connection) -> None:
    conn.executescript(SCHEMA)
    # eski bazalar uchun yengil migratsiya
    cols = {r[1] for r in conn.execute("PRAGMA table_info(profiles)")}
    if "league_id" not in cols:
        conn.execute("ALTER TABLE profiles ADD COLUMN league_id TEXT NOT NULL DEFAULT 'premier_league'")
    if "kickoffs" not in cols:  # {rejim: o'yin boshlangan vaqt}
        conn.execute("ALTER TABLE profiles ADD COLUMN kickoffs TEXT NOT NULL DEFAULT '{}'")
    match_cols = {r[1] for r in conn.execute("PRAGMA table_info(matches)")}
    for col in ("match_key", "response"):
        if col not in match_cols:
            conn.execute(f"ALTER TABLE matches ADD COLUMN {col} TEXT")
    # bitta o'yin natijasi (match_key) faqat bir marta yoziladi
    conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS matches_key ON matches(profile_id, match_key)")
    if conn.execute("SELECT COUNT(*) FROM players").fetchone()[0] == 0:
        _load_csv(conn, DATA_DIR / "players.csv", is_legend=False)
        _load_csv(conn, DATA_DIR / "legends.csv", is_legend=True)
    conn.commit()
    link_photos(conn)
