"""Apex League Soccer (ALS) API, v3.

Valyutalar: dollar ($, `dollars`) va olmos (`diamonds`). Apex Point (`ap`) 55 kunlik sovg'a yo'li.
"""

from __future__ import annotations

import hashlib
import json
import random
import secrets
import sqlite3
import threading
import time
import unicodedata
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Annotated, Iterator, Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import db, rules

ECON = rules.ECON
STARTER_POSITIONS = [s["pos"] for s in rules.FORMATIONS["4-3-3"]] + ["GK", "CB", "CM", "LW", "CF"]
# Tanlanadigan chempionatlar: har birida foydalanuvchi + 7 ta haqiqiy klub (raqam: kuch farqi).
# Klub nomlari futbolchilar bazasidagi `club` bilan bir xil, shuning uchun raqib o'z klubi futbolchilari bilan chiqadi.
LEAGUES: dict[str, dict] = {
    "premier_league": {"name": "Premier League", "country": "England", "teams": [
        ("Manchester City", 6), ("Arsenal", 6), ("Liverpool", 6), ("Chelsea", 3),
        ("Manchester United", 2), ("Newcastle", 2), ("Aston Villa", 1)]},
    "la_liga": {"name": "La Liga", "country": "Spain", "teams": [
        ("Real Madrid", 6), ("Barcelona", 6), ("Atlético Madrid", 3), ("Athletic Club", 1),
        ("Real Sociedad", 0), ("Villarreal", 0), ("Real Betis", -1)]},
    "serie_a": {"name": "Serie A", "country": "Italy", "teams": [
        ("Inter", 5), ("Napoli", 3), ("Juventus", 3), ("Milan", 2), ("Atalanta", 1), ("Roma", 0), ("Fiorentina", -1)]},
    "bundesliga": {"name": "Bundesliga", "country": "Germany", "teams": [
        ("Bayern München", 6), ("Bayer Leverkusen", 3), ("Borussia Dortmund", 3), ("RB Leipzig", 1),
        ("Stuttgart", 0), ("Wolfsburg", -2), ("Hoffenheim", -2)]},
    "ligue_1": {"name": "Ligue 1", "country": "France", "teams": [
        ("Paris SG", 6), ("Marseille", 2), ("Lens", 0), ("Lille", 0), ("Lyon", 0), ("Nice", -1), ("Rennes", -1)]},
    "super_lig": {"name": "Süper Lig", "country": "Turkey", "teams": [
        ("Galatasaray", 4), ("Fenerbahçe", 3), ("Beşiktaş", 1), ("Trabzonspor", 0),
        ("İstanbul Başakşehir", -1), ("Kasımpaşa", -3), ("Eyüpspor", -3)]},
}
DEFAULT_LEAGUE = "premier_league"


CLUB_NAMES = {t.casefold() for lg in LEAGUES.values() for t, _ in lg["teams"]}


def league_teams(league_id: str | None) -> list[tuple[str, int]]:
    return LEAGUES.get(league_id or DEFAULT_LEAGUE, LEAGUES[DEFAULT_LEAGUE])["teams"]

GROUP_POSITIONS = {
    "attacker": ("CF", "LW", "RW"), "midfielder": ("CM", "CDM", "CAM"),
    "defender": ("CB", "LB", "RB"), "goalkeeper": ("GK",),
}

_profile_lock = threading.Lock()


def get_conn() -> Iterator[sqlite3.Connection]:
    conn = db.connect()
    try:
        yield conn
    finally:
        conn.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    conn = db.connect()
    conn.execute("PRAGMA journal_mode=WAL")
    db.init_db(conn)
    conn.close()
    yield


app = FastAPI(title="Apex League Soccer API", version="3.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
db.PHOTOS_DIR.mkdir(parents=True, exist_ok=True)
# Litsenziyali futbolchi rasmlari shu papkaga qo'yiladi (CSV `photo` ustunida fayl nomi).
app.mount("/photos", StaticFiles(directory=db.PHOTOS_DIR), name="photos")

Conn = Annotated[sqlite3.Connection, Depends(get_conn)]
CardStyle = Literal["red", "olive", "bluegreen", "black"]
Tier = Literal["common", "rare", "legendary"]
Mode = Literal["quick", "league", "cup"]


# --- Modellar ---------------------------------------------------------------

class Player(BaseModel):
    id: int
    name: str
    position: str
    nation: str
    club: str
    source_rating: int
    base_rating: int
    rating: int
    level: int = 0
    max_level: int = rules.MAX_UPGRADE
    is_maxed: bool = False
    star: bool = False
    card: CardStyle
    stats: dict[str, int]
    is_legend: bool
    fame: str | None = None
    price: int
    photo_url: str | None = None


class OwnedPlayer(Player):
    owned_id: int
    upgrade_cost: int
    upgrade_cost_diamonds: int
    refund: int  # bo'shatilganda qaytadigan $


class Profile(BaseModel):
    id: int
    team_name: str
    dollars: int
    diamonds: int
    ap: int
    ap_tier: int
    ap_ends_at: datetime
    squad_size: int
    formation: str
    dataset: str
    league_id: str


class LegendRotation(BaseModel):
    period: int
    starts_at: datetime
    ends_at: datetime
    rotation_days: int
    legends: list[Player]


class SignRequest(BaseModel):
    player_id: int


class MatchResult(BaseModel):
    goals_for: int = Field(ge=0, le=15)
    goals_against: int = Field(ge=0, le=15)
    mode: Mode = "quick"
    # mijoz yaratgan noyob kalit: qayta yuborilgan natija ikkinchi marta yozilmaydi
    match_key: str | None = Field(None, min_length=8, max_length=64)
    pens: tuple[int, int] | None = None  # kubokda durang: foydalanuvchi o'ynagan penaltilar seriyasi


class MatchReward(BaseModel):
    outcome: Literal["win", "draw", "loss"]
    dollars: int
    diamonds: int
    ap: int
    points: int
    champion: bool
    pens: tuple[int, int] | None = None  # kubokda durang bo'lsa: penaltilar seriyasi
    advanced: bool | None = None  # kubokda keyingi bosqichga o'tdimi
    balance_dollars: int
    balance_diamonds: int


class TeamNameRequest(BaseModel):
    team_name: str = Field(min_length=2, max_length=24)


class Slot(BaseModel):
    index: int
    pos: str
    x: float
    y: float
    player: OwnedPlayer | None


class Lineup(BaseModel):
    formation: str
    formations: list[str]
    slots: list[Slot]
    bench: list[OwnedPlayer]


class LineupUpdate(BaseModel):
    formation: str
    slots: list[int | None] = Field(min_length=11, max_length=11)


class Opponent(BaseModel):
    name: str
    strength: int
    formation: str
    players: list[Player]


class LeagueRow(BaseModel):
    team: str
    is_user: bool
    played: int
    won: int
    drawn: int
    lost: int
    gf: int
    ga: int
    points: int


class Fixture(BaseModel):
    round: int
    home: str
    away: str
    hg: int | None = None
    ag: int | None = None
    pens: tuple[int, int] | None = None


class League(BaseModel):
    league_id: str
    league_name: str
    season: int
    round: int
    rounds: int
    finished: bool
    next_opponent: str | None
    table: list[LeagueRow]
    fixtures: list[Fixture]


class Cup(BaseModel):
    season: int
    round: int
    rounds: int
    finished: bool
    champion: bool
    winner: str | None
    next_opponent: str | None
    team: str
    fixtures: list[Fixture]


class TransferPlayer(Player):
    direct_price: int
    owned: bool


class BackupCode(BaseModel):
    code: str


class RestoreRequest(BaseModel):
    code: str = Field(min_length=8, max_length=32)


class ApTier(BaseModel):
    tier: int
    ap: int
    dollars: int
    diamonds: int
    legend: Literal["icon", "average"] | None
    legend_player: Player | None
    unlocked: bool
    claimed: bool


class ApPath(BaseModel):
    ap: int
    period: int
    ends_at: datetime
    tiers: list[ApTier]


class MarketSlot(BaseModel):
    slot: int
    line: str
    sold: bool
    player: Player


class Market(BaseModel):
    seq: int
    slots: list[MarketSlot]


class PackOption(BaseModel):
    tier: Tier
    price: int
    min_rating: int
    max_rating: int


class Packs(BaseModel):
    scouts: list[PackOption]
    agents: list[PackOption]


# --- Yordamchi funksiyalar --------------------------------------------------

def photo_url(photo: str | None) -> str | None:
    if not photo:
        return None
    return photo if photo.startswith(("http://", "https://")) else f"/photos/{photo}"


def to_player(row: sqlite3.Row, level: int = 0) -> dict:
    stats = json.loads(row["stats"])
    base = row["base_rating"]
    return dict(
        id=row["id"], name=row["name"], position=row["position"], nation=row["nation"], club=row["club"],
        source_rating=row["source_rating"], base_rating=base, rating=rules.current_rating(base, level),
        level=level, is_maxed=rules.is_maxed(level), star=rules.is_maxed(level),
        card=rules.card_style(base, level), stats=rules.grow_stats(stats, level),
        is_legend=bool(row["is_legend"]), fame=row["fame"],
        price=rules.sign_price(base, bool(row["is_legend"]), row["fame"]),
        photo_url=photo_url(row["photo"]),
    )


def owned_out(row: sqlite3.Row) -> OwnedPlayer:
    return OwnedPlayer(
        **to_player(row, row["level"]),
        owned_id=row["owned_id"],
        upgrade_cost=rules.upgrade_cost(row["base_rating"], row["level"]),
        upgrade_cost_diamonds=rules.upgrade_cost_diamonds(row["base_rating"], row["level"]),
        refund=release_refund(row),
    )


def release_refund(row: sqlite3.Row) -> int:
    """To'langan narxning 25%i (bepul boshlang'ich futbolchilar uchun 0): pul "fermasi" bo'lmaydi."""
    return row["acquired_price"] * ECON["release_refund_percent"] // 100


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def current_legend_ids(conn: sqlite3.Connection, now: datetime) -> tuple[int, list[int]]:
    rows = conn.execute("SELECT id, position, fame FROM players WHERE is_legend = 1").fetchall()
    candidates = [rules.LegendCandidate(r["id"], r["position"], r["fame"] or "average") for r in rows]
    period = rules.rotation_period(now)
    return period, rules.pick_legends(period, candidates)


def get_profile(
    conn: Conn, x_device_id: Annotated[str, Header(min_length=8, max_length=64)]
) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM profiles WHERE device_id = ?", (x_device_id,)).fetchone()
    if not row:
        with _profile_lock:
            row = _create_profile(conn, x_device_id)
    return _roll_ap_period(conn, row)


def _roll_ap_period(conn: sqlite3.Connection, p: sqlite3.Row) -> sqlite3.Row:
    """AP yo'li har 55 kunda (legendalar rotatsiyasi bilan birga) noldan boshlanadi."""
    period = rules.rotation_period(now_utc())
    if p["ap_period"] == period:
        return p
    conn.execute("UPDATE profiles SET ap = 0, ap_period = ? WHERE id = ? AND ap_period <> ?", (period, p["id"], period))
    conn.commit()
    return reload_profile(conn, p["id"])


def _create_profile(conn: sqlite3.Connection, device_id: str) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM profiles WHERE device_id = ?", (device_id,)).fetchone()
    if row:  # parallel so'rov allaqachon yaratgan
        return row
    cur = conn.execute(
        "INSERT INTO profiles(device_id, team_name, dollars, diamonds, ap_period) VALUES (?,?,?,?,?)",
        (device_id, "ALS United", ECON["starting_dollars"], ECON["starting_diamonds"], rules.rotation_period(now_utc())),
    )
    pid = cur.lastrowid
    rng = random.Random(device_id)
    for pos in STARTER_POSITIONS:
        # shu pozitsiyadagi eng past reytingli 4 haqiqiy futbolchidan biri (zaif boshlang'ich jamoa)
        options = conn.execute(
            "SELECT id FROM players WHERE is_legend = 0 AND position = ?"
            " AND id NOT IN (SELECT player_id FROM owned_players WHERE profile_id = ?)"
            " ORDER BY base_rating, id LIMIT 4",
            (pos, pid),
        ).fetchall()
        if options:  # boshlang'ich futbolchilar bepul: bo'shatilganda pul qaytmaydi
            conn.execute("INSERT INTO owned_players(profile_id, player_id) VALUES (?,?)", (pid, rng.choice(options)["id"]))
    _reset_league(conn, pid, season=1)
    refresh_market(conn, pid)
    conn.commit()
    return conn.execute("SELECT * FROM profiles WHERE id = ?", (pid,)).fetchone()


ProfileRow = Annotated[sqlite3.Row, Depends(get_profile)]

SQUAD_SQL = (
    "SELECT p.*, o.id AS owned_id, o.level, o.acquired_price FROM owned_players o"
    " JOIN players p ON p.id = o.player_id WHERE o.profile_id = ?"
)


def reload_profile(conn: sqlite3.Connection, pid: int) -> sqlite3.Row:
    return conn.execute("SELECT * FROM profiles WHERE id = ?", (pid,)).fetchone()


def profile_out(conn: sqlite3.Connection, p: sqlite3.Row) -> Profile:
    n = conn.execute("SELECT COUNT(*) FROM owned_players WHERE profile_id = ?", (p["id"],)).fetchone()[0]
    _, end = rules.period_bounds(p["ap_period"])
    return Profile(
        id=p["id"], team_name=p["team_name"], dollars=p["dollars"], diamonds=p["diamonds"], ap=p["ap"],
        ap_tier=min(ECON["ap_tiers"], p["ap"] // ECON["ap_per_tier"]), ap_ends_at=end,
        squad_size=n, formation=p["formation"], dataset=db.DATASET, league_id=p["league_id"],
    )


def squad_rows(conn: sqlite3.Connection, pid: int) -> list[sqlite3.Row]:
    return conn.execute(SQUAD_SQL + " ORDER BY p.base_rating + o.level DESC", (pid,)).fetchall()


def owned_one(conn: sqlite3.Connection, pid: int, owned_id: int) -> OwnedPlayer:
    return owned_out(conn.execute(SQUAD_SQL + " AND o.id = ?", (pid, owned_id)).fetchone())


def resolve_lineup(conn: sqlite3.Connection, p: sqlite3.Row) -> tuple[str, list[int | None], list[sqlite3.Row]]:
    """Saqlangan tarkibni tekshiradi; bo'sh yoki eskirgan bo'lsa avtomatik to'ldiradi."""
    rows = squad_rows(conn, p["id"])
    by_id = {r["owned_id"]: r for r in rows}
    formation = p["formation"] if p["formation"] in rules.FORMATIONS else "4-3-3"
    saved = json.loads(p["lineup"] or "[]")
    # ketgan futbolchining o'rniga zaxiradagi eng mosi chiqadi, qolganlar o'z joyida qoladi
    keep = [s if s in by_id else None for s in saved] if len(saved) == 11 else None
    if keep is None or None in keep:
        saved = rules.auto_lineup(
            formation, [(r["owned_id"], r["position"], rules.current_rating(r["base_rating"], r["level"])) for r in rows],
            keep,
        )
    return formation, saved, rows


def lineup_players(conn: sqlite3.Connection, p: sqlite3.Row) -> list[sqlite3.Row]:
    formation, slots, rows = resolve_lineup(conn, p)
    by_id = {r["owned_id"]: r for r in rows}
    return [by_id[s] for s in slots if s is not None]


def team_strength(conn: sqlite3.Connection, p: sqlite3.Row) -> int:
    players = lineup_players(conn, p)
    if not players:
        return 65
    return round(sum(rules.current_rating(r["base_rating"], r["level"]) for r in players) / len(players))


def build_opponent(
    conn: sqlite3.Connection, strength: int, seed: str, formation: str = "4-3-3", club: str | None = None,
    exclude: set[int] | None = None,
) -> list[dict]:
    """Raqib 11 talik. `club` berilsa, avval shu klubning haqiqiy futbolchilari (kuchi juda oshib ketmasa)."""
    rng = random.Random(seed)
    out: list[dict] = []
    used: set[int] = set(exclude or ())  # foydalanuvchining futbolchilari raqibda chiqmaydi
    stars = 0  # kuchli klubda ham 2 tagacha haqiqiy yulduz chiqadi (klub o'ziga xosligi uchun)
    for slot in rules.FORMATIONS[formation]:
        if club:
            all_own = [r for r in conn.execute(
                "SELECT * FROM players WHERE is_legend = 0 AND club = ? AND position = ? ORDER BY base_rating",
                (club, slot["pos"]),
            ).fetchall() if r["id"] not in used]
            if not all_own and slot["pos"] != "GK":  # aniq pozitsiyada yo'q: shu klubning shu chiziqdagi futbolchisi
                line = rules.LINES[rules.line_of(slot["pos"])]
                all_own = [r for r in conn.execute(
                    f"SELECT * FROM players WHERE is_legend = 0 AND club = ? AND position IN ({','.join('?' * len(line))})"
                    " ORDER BY base_rating", (club, *line),
                ).fetchall() if r["id"] not in used]
            own = [r for r in all_own if r["base_rating"] <= strength + 8]
            if not own and all_own and stars < 2:
                own = all_own[:1]
                stars += 1
            if own:
                pick = rng.choice(own)
                used.add(pick["id"])
                out.append(to_player(pick))
                continue
        rows = conn.execute(
            "SELECT * FROM players WHERE is_legend = 0 AND position = ? AND base_rating BETWEEN ? AND ?",
            (slot["pos"], strength - 5, strength + 4),
        ).fetchall()
        rows = [r for r in rows if r["id"] not in used]
        if not rows:
            near = conn.execute(
                "SELECT * FROM players WHERE is_legend = 0 AND position = ? ORDER BY ABS(base_rating - ?)",
                (slot["pos"], strength),
            ).fetchall()
            rows = [r for r in near if r["id"] not in used][:6] or near[:6]
        pick = rng.choice(rows)
        used.add(pick["id"])
        out.append(to_player(pick))
    return out


def club_formation(club: str) -> str:
    """Har klubning o'z sxemasi bor (nomiga qarab doimiy)."""
    return random.Random(f"formation-{club}").choice(list(rules.FORMATIONS))


def owned_ids(conn: sqlite3.Connection, pid: int) -> set[int]:
    return {r[0] for r in conn.execute("SELECT player_id FROM owned_players WHERE profile_id = ?", (pid,))}


def charge(conn: sqlite3.Connection, pid: int, dollars: int = 0, diamonds: int = 0) -> None:
    """Shartli yechib olish: parallel so'rovlarda balans manfiy bo'lmaydi."""
    if dollars and conn.execute(
        "UPDATE profiles SET dollars = dollars - ? WHERE id = ? AND dollars >= ?", (dollars, pid, dollars)
    ).rowcount != 1:
        conn.rollback()
        raise HTTPException(402, "not_enough_dollars")
    if diamonds and conn.execute(
        "UPDATE profiles SET diamonds = diamonds - ? WHERE id = ? AND diamonds >= ?", (diamonds, pid, diamonds)
    ).rowcount != 1:
        conn.rollback()
        raise HTTPException(402, "not_enough_diamonds")


def add_player(conn: sqlite3.Connection, pid: int, player_id: int, acquired_price: int) -> int:
    try:
        cur = conn.execute(
            "INSERT INTO owned_players(profile_id, player_id, acquired_price) VALUES (?,?,?)",
            (pid, player_id, acquired_price),
        )
    except sqlite3.IntegrityError:
        conn.rollback()
        raise HTTPException(409, "already_owned")
    return cur.lastrowid


# --- LIVE TRANSFERS bozori -----------------------------------------------------------

def refresh_market(conn: sqlite3.Connection, pid: int) -> None:
    """5 futbolchi: 1 hujumchi, 2 markaz, 1 himoyachi, 1 GK; reytinglari har xil (past/o'rta/yuqori)."""
    seq = conn.execute("SELECT market_seq FROM profiles WHERE id = ?", (pid,)).fetchone()[0] + 1
    rng = random.Random(f"market-{pid}-{seq}")
    bands = rules.market_bands(rng)
    conn.execute("DELETE FROM market WHERE profile_id = ?", (pid,))
    used: set[int] = set()
    for slot, (line, (lo, hi)) in enumerate(zip(ECON["market_slots"], bands)):
        positions = rules.MARKET_LINE_POSITIONS[line]
        marks = ",".join("?" * len(positions))
        base_sql = (
            f"SELECT id, base_rating FROM players WHERE is_legend = 0 AND position IN ({marks})"
            " AND id NOT IN (SELECT player_id FROM owned_players WHERE profile_id = ?)"
        )
        rows = conn.execute(base_sql + " AND base_rating BETWEEN ? AND ?", (*positions, pid, lo, hi)).fetchall()
        if not rows:  # shu oraliqda yo'q bo'lsa eng yaqinlari
            rows = conn.execute(base_sql + " ORDER BY ABS(base_rating - ?) LIMIT 8", (*positions, pid, (lo + hi) // 2)).fetchall()
        rows = [r for r in rows if r["id"] not in used]
        if not rows:
            continue
        pick = rng.choice(rows)["id"]
        used.add(pick)
        conn.execute("INSERT INTO market(profile_id, slot, player_id) VALUES (?,?,?)", (pid, slot, pick))
    conn.execute("UPDATE profiles SET market_seq = ? WHERE id = ?", (seq, pid))


def market_out(conn: sqlite3.Connection, pid: int) -> Market:
    seq = conn.execute("SELECT market_seq FROM profiles WHERE id = ?", (pid,)).fetchone()[0]
    rows = conn.execute(
        "SELECT m.slot, m.sold, p.* FROM market m JOIN players p ON p.id = m.player_id WHERE m.profile_id = ? ORDER BY m.slot",
        (pid,),
    ).fetchall()
    lines = ECON["market_slots"]
    return Market(seq=seq, slots=[
        MarketSlot(slot=r["slot"], line=lines[r["slot"]], sold=bool(r["sold"]), player=Player(**to_player(r)))
        for r in rows
    ])


# --- Liga ----------------------------------------------------------------------

def schedule(n: int = 8) -> list[list[tuple[int, int]]]:
    """Doira usulida ikki davrali jadval: 14 tur, har turda 4 juftlik (uy egasi, mehmon). 0 = foydalanuvchi."""
    teams = list(range(n))
    first = []
    for r in range(n - 1):
        pairs = [(teams[i], teams[n - 1 - i]) for i in range(n // 2)]
        first.append([(b, a) for a, b in pairs] if r % 2 else pairs)
        teams = [teams[0], teams[-1], *teams[1:-1]]
    return first + [[(b, a) for a, b in rnd] for rnd in first]


def league_names(conn: sqlite3.Connection, pid: int) -> list[str]:
    user = conn.execute("SELECT team FROM league_rows WHERE profile_id = ? AND is_user = 1", (pid,)).fetchone()
    lid = conn.execute("SELECT league_id FROM profiles WHERE id = ?", (pid,)).fetchone()[0]
    return [user["team"] if user else "ALS United", *[t for t, _ in league_teams(lid)]]


def _reset_league(conn: sqlite3.Connection, pid: int, season: int) -> None:
    conn.execute("DELETE FROM league_rows WHERE profile_id = ?", (pid,))
    conn.execute("DELETE FROM fixtures WHERE profile_id = ?", (pid,))
    team_name = conn.execute("SELECT team_name FROM profiles WHERE id = ?", (pid,)).fetchone()[0]
    lid = conn.execute("SELECT league_id FROM profiles WHERE id = ?", (pid,)).fetchone()[0]
    if team_name in {t for t, _ in league_teams(lid)}:  # eski profil klub nomini olgan bo'lsa
        team_name += " II"
        conn.execute("UPDATE profiles SET team_name = ? WHERE id = ?", (team_name, pid))
    conn.execute("INSERT INTO league_rows(profile_id, team, strength, is_user) VALUES (?,?,?,1)", (pid, team_name, 0))
    for name, delta in league_teams(lid):
        conn.execute("INSERT INTO league_rows(profile_id, team, strength) VALUES (?,?,?)", (pid, name, delta))
    conn.execute("UPDATE profiles SET league_round = 0, league_season = ? WHERE id = ?", (season, pid))


def _record(conn, pid, team, gf, ga):
    w, d, lo = int(gf > ga), int(gf == ga), int(gf < ga)
    conn.execute(
        "UPDATE league_rows SET played = played + 1, won = won + ?, drawn = drawn + ?, lost = lost + ?,"
        " gf = gf + ?, ga = ga + ? WHERE profile_id = ? AND team = ?",
        (w, d, lo, gf, ga, pid, team),
    )


def league_points(won: int, drawn: int, lost: int) -> int:
    pts = ECON["league_points"]
    return won * pts["win"] + drawn * pts["draw"] + lost * pts["loss"]


def league_out(conn: sqlite3.Connection, p: sqlite3.Row) -> League:
    rows = conn.execute("SELECT * FROM league_rows WHERE profile_id = ?", (p["id"],)).fetchall()
    table = [
        LeagueRow(team=r["team"], is_user=bool(r["is_user"]), played=r["played"], won=r["won"], drawn=r["drawn"],
                  lost=r["lost"], gf=r["gf"], ga=r["ga"], points=league_points(r["won"], r["drawn"], r["lost"]))
        for r in rows
    ]
    table.sort(key=lambda r: (-r.points, -(r.gf - r.ga), -r.gf, r.team))
    sched = schedule()
    rnd = p["league_round"]
    nxt = None
    names = league_names(conn, p["id"])
    if rnd < len(sched):
        a, b = next(pair for pair in sched[rnd] if 0 in pair)
        nxt = names[b if a == 0 else a]
    played = {(r["round"], r["home"]): r for r in conn.execute("SELECT * FROM fixtures WHERE profile_id = ?", (p["id"],))}
    fixtures = []
    for i, pairs in enumerate(sched):
        for a, b in pairs:
            r = played.get((i, names[a]))
            fixtures.append(Fixture(round=i, home=names[a], away=names[b], hg=r["hg"] if r else None, ag=r["ag"] if r else None))
    lid = p["league_id"] if p["league_id"] in LEAGUES else DEFAULT_LEAGUE
    return League(league_id=lid, league_name=LEAGUES[lid]["name"], season=p["league_season"], round=rnd, rounds=len(sched), finished=rnd >= len(sched),
                  next_opponent=nxt, table=table, fixtures=fixtures)


def opponent_strength(conn: sqlite3.Connection, p: sqlite3.Row, team: str) -> int:
    row = conn.execute("SELECT strength FROM league_rows WHERE profile_id = ? AND team = ?", (p["id"], team)).fetchone()
    base = team_strength(conn, p)
    return max(60, min(92, base + (row["strength"] if row else 0)))


def _play(conn: sqlite3.Connection, pid: int, rnd: int, home: str, away: str, hg: int, ag: int) -> None:
    _record(conn, pid, home, hg, ag)
    _record(conn, pid, away, ag, hg)
    conn.execute("INSERT OR REPLACE INTO fixtures VALUES (?,?,?,?,?,?)", (pid, rnd, home, away, hg, ag))


def sim_score(rng: random.Random, diff: int) -> tuple[int, int]:
    """Kompyuter jamoalari o'yini: diff = birinchi jamoaning kuch ustunligi."""
    return max(0, round(rng.gauss(1.4 + diff * 0.08, 1.0))), max(0, round(rng.gauss(1.4 - diff * 0.08, 1.0)))


def sim_pens(rng: random.Random) -> tuple[int, int]:
    """Penaltilar seriyasi: 5 tadan, keyin birinchi farqqacha."""
    a = b = 0
    for i in range(5):
        a += rng.random() < 0.75
        if a > b + 5 - i or b > a + 4 - i:
            return a, b
        b += rng.random() < 0.75
        if a > b + 4 - i or b > a + 4 - i:
            return a, b
    while a == b:
        a += rng.random() < 0.75
        b += rng.random() < 0.75
    return a, b


# --- Kubok: 16 jamoa, bitta mag'lubiyat bilan chiqib ketiladi ------------------------------

CUP_TEAMS = 16
CUP_ROUNDS = 4


def _new_cup(conn: sqlite3.Connection, p: sqlite3.Row, season: int) -> dict:
    rng = random.Random(f"cup-{p['id']}-{season}")
    clubs = rng.sample([t for lg in LEAGUES.values() for t in lg["teams"]], CUP_TEAMS - 1)
    # foydalanuvchi doim 0-o'rinda; strength = kuch farqi
    state = {"alive": [None, *[c for c, _ in clubs]], "power": dict(clubs), "results": [], "winner": None}
    conn.execute("INSERT OR REPLACE INTO cups(profile_id, season, state) VALUES (?,?,?)", (p["id"], season, json.dumps(state)))
    return state


def cup_state(conn: sqlite3.Connection, p: sqlite3.Row) -> tuple[int, dict]:
    row = conn.execute("SELECT season, state FROM cups WHERE profile_id = ?", (p["id"],)).fetchone()
    if row:
        return row["season"], json.loads(row["state"])
    state = _new_cup(conn, p, 1)
    conn.commit()
    return 1, state


def cup_out(conn: sqlite3.Connection, p: sqlite3.Row) -> Cup:
    season, st = cup_state(conn, p)
    me = p["team_name"]
    done = [Fixture(round=i, home=f[0] or me, away=f[1], hg=f[2], ag=f[3], pens=f[4]) for i, rnd in enumerate(st["results"]) for f in rnd]
    alive = st["alive"]
    finished = st["winner"] is not None
    if not finished:
        done += [Fixture(round=len(st["results"]), home=alive[i] or me, away=alive[i + 1]) for i in range(0, len(alive), 2)]
    champion = finished and st["winner"] == ""
    return Cup(season=season, round=len(st["results"]), rounds=CUP_ROUNDS, finished=finished, champion=champion,
               winner=(me if champion else st["winner"]) if finished else None,
               next_opponent=None if finished else alive[1], team=me, fixtures=done)


def cup_strength(conn: sqlite3.Connection, p: sqlite3.Row, club: str) -> int:
    _, st = cup_state(conn, p)
    # har bosqichda raqib biroz kuchliroq
    return max(60, min(92, team_strength(conn, p) + st["power"].get(club, 0) // 2 + len(st["results"]) - 1))


def real_pens(pens: tuple[int, int]) -> bool:
    """O'ynalgan seriya hisobi mumkinmi: 5 tagacha farq 3 tadan oshmaydi, keyin faqat bitta."""
    hi, lo = max(pens), min(pens)
    return 0 <= lo < hi <= 40 and (hi - lo == 1 if hi > 5 else hi - lo <= 3)


def _cup_round(conn: sqlite3.Connection, p: sqlite3.Row, gf: int, ga: int, played: tuple[int, int] | None = None) -> tuple[bool, bool, tuple[int, int] | None]:
    """Foydalanuvchi natijasini yozadi, qolgan juftliklarni o'ynatadi. (o'tdimi, chempionmi, penaltilar)."""
    season, st = cup_state(conn, p)
    if st["winner"] is not None:
        raise HTTPException(409, "cup_finished")
    alive, rng = st["alive"], random.Random(f"cup-{p['id']}-{season}-{len(st['results'])}-{gf}-{ga}")
    mine = None
    through = True
    while len(alive) > 1:
        rnd, nxt = [], []
        for i in range(0, len(alive), 2):
            a, b = alive[i], alive[i + 1]
            if a is None:
                hg, ag = gf, ga
            else:
                hg, ag = sim_score(rng, st["power"][a] - st["power"][b])
            pens = sim_pens(rng) if hg == ag else None
            if a is None and pens and played and real_pens(played):
                pens = played  # foydalanuvchi seriyani o'zi o'ynagan
            first = hg > ag or (pens is not None and pens[0] > pens[1])
            if a is None:
                mine, through = pens, first
            rnd.append([a, b, hg, ag, pens])
            nxt.append(a if first else b)
        st["results"].append(rnd)
        alive = nxt
        if through:
            break  # foydalanuvchi hali o'yinda; chiqib ketgan bo'lsa kubok oxirigacha o'ynaladi
    champion = through and len(alive) == 1
    st["alive"] = alive
    st["winner"] = ("" if champion else alive[0]) if len(alive) == 1 else None
    conn.execute("UPDATE cups SET state = ? WHERE profile_id = ?", (json.dumps(st), p["id"]))
    return through, champion, mine


# --- Endpointlar: umumiy ----------------------------------------------------------

@app.get("/health")
def health(conn: Conn) -> dict:
    players = conn.execute("SELECT COUNT(*) FROM players").fetchone()[0]
    return {"status": "ok", "app": "ALS", "version": app.version, "dataset": db.DATASET, "players": players,
            "time": now_utc().isoformat()}


class PhotoStatus(BaseModel):
    players: int
    with_photo: int
    without_photo: int
    files: int
    missing: list[dict]


def _photo_status(conn: sqlite3.Connection, stats: dict) -> PhotoStatus:
    rows = conn.execute(
        "SELECT id, name, club, is_legend FROM players WHERE photo IS NULL ORDER BY is_legend DESC, base_rating DESC"
    ).fetchall()
    missing = [{"id": r["id"], "name": r["name"], "club": r["club"], "legend": bool(r["is_legend"]),
                "file": f"{db.photo_slug(r['name'])}.jpg"} for r in rows]
    return PhotoStatus(**stats, missing=missing)


@app.get("/photos-status", response_model=PhotoStatus)
def photos_status(conn: Conn) -> PhotoStatus:
    """Qaysi futbolchida rasm yo'q va fayl qanday nomlanishi kerak."""
    n = conn.execute("SELECT COUNT(*) FROM players").fetchone()[0]
    w = conn.execute("SELECT COUNT(*) FROM players WHERE photo IS NOT NULL").fetchone()[0]
    files = len({f for f in db._photo_files().values()})
    return _photo_status(conn, {"players": n, "with_photo": w, "without_photo": n - w, "files": files})


@app.post("/photos-status/rescan", response_model=PhotoStatus)
def photos_rescan(conn: Conn) -> PhotoStatus:
    """data/photos ga yangi rasm qo'shilgach serverni qayta ishga tushirmasdan qayta bog'lash."""
    return _photo_status(conn, db.link_photos(conn))


class PhotoCredit(BaseModel):
    name: str
    author: str
    license: str
    license_url: str
    source: str
    changes: str


@app.get("/photos-credits", response_model=list[PhotoCredit])
def photos_credits() -> list[PhotoCredit]:
    """Wikimedia Commons rasmlari mualliflari va litsenziyalari (CC BY / BY-SA talabi)."""
    import csv

    path = db.PHOTOS_DIR / "ATTRIBUTION.csv"
    if not path.exists():
        return []
    with open(path, encoding="utf-8") as f:
        return [PhotoCredit(name=r["name"], author=r["author"], license=r["license"], license_url=r["license_url"],
                            source=r["source"], changes=r["changes"]) for r in csv.DictReader(f)]


@app.get("/rules")
def get_rules() -> dict:
    """Frontend bilan bo'lishiladigan qoidalar (als_rules.json)."""
    return rules.CFG


@app.get("/players", response_model=list[Player])
def list_players(
    conn: Conn,
    position: str | None = None,
    q: str | None = Query(None, max_length=40),
    min_rating: int = 0,
    sort: Literal["rating", "price_asc", "price_desc", "name"] = "rating",
    limit: int = Query(80, le=400),
    offset: int = 0,
) -> list[dict]:
    """Ma'lumotnoma (qidiruv). Sotib olish faqat /market va Scouts/Agents orqali."""
    sql = "SELECT * FROM players WHERE is_legend = 0 AND base_rating >= ?"
    args: list = [min_rating]
    if position:
        sql += " AND position = ?"
        args.append(position.upper())
    if q:
        sql += " AND (name LIKE ? OR club LIKE ? OR nation LIKE ?)"
        args += [f"%{q}%"] * 3
    order = {"rating": "base_rating DESC, name", "price_asc": "base_rating ASC, name",
             "price_desc": "base_rating DESC, name", "name": "name"}[sort]
    sql += f" ORDER BY {order} LIMIT ? OFFSET ?"
    args += [limit, offset]
    return [to_player(r) for r in conn.execute(sql, args).fetchall()]


def _fold(text: str) -> str:
    """Qidiruv uchun: kichik harf, belgilarsiz (Özil -> ozil)."""
    text = text.replace("ı", "i").replace("ø", "o").replace("Ø", "o").replace("ł", "l").replace("đ", "d")
    return "".join(c for c in unicodedata.normalize("NFKD", text.casefold()) if not unicodedata.combining(c))


def direct_price(base_rating: int) -> int:
    return rules.sign_price(base_rating) * ECON["direct_buy_percent"] // 100


@app.get("/transfers", response_model=list[TransferPlayer])
def search_transfers(
    conn: Conn, profile: ProfileRow,
    q: str = Query("", max_length=40),
    group: Literal["attacker", "midfielder", "defender", "goalkeeper"] | None = None,
    sort: Literal["rating", "cheap"] = "rating",
    limit: int = Query(40, ge=1, le=100),
) -> list[dict]:
    """Barcha futbolchilar orasidan qidirish; bozordagidan 30% qimmatroq, lekin xohlagan futbolchi."""
    mine = owned_ids(conn, profile["id"])
    words = _fold(q).split()
    rows = conn.execute(
        "SELECT * FROM players WHERE is_legend = 0 ORDER BY base_rating " + ("ASC" if sort == "cheap" else "DESC") + ", name"
    ).fetchall()
    out = []
    for r in rows:
        if group and r["position"] not in GROUP_POSITIONS[group]:
            continue
        text = _fold(f"{r['name']} {r['club']} {r['nation']} {r['position']}")
        if all(w in text for w in words):
            out.append({**to_player(r), "direct_price": direct_price(r["base_rating"]), "owned": r["id"] in mine})
            if len(out) == limit:
                break
    return out


@app.post("/transfers/{player_id}", response_model=OwnedPlayer)
def buy_direct(conn: Conn, profile: ProfileRow, player_id: int) -> OwnedPlayer:
    row = conn.execute("SELECT * FROM players WHERE id = ? AND is_legend = 0", (player_id,)).fetchone()
    if not row:
        raise HTTPException(404, "player_not_found")
    price = direct_price(row["base_rating"])
    charge(conn, profile["id"], dollars=price)
    oid = add_player(conn, profile["id"], player_id, price)
    conn.execute("UPDATE market SET sold = 1 WHERE profile_id = ? AND player_id = ?", (profile["id"], player_id))
    conn.commit()
    return owned_one(conn, profile["id"], oid)


@app.get("/players/{player_id}", response_model=Player)
def get_player(conn: Conn, player_id: int, level: int = Query(0, ge=0, le=rules.MAX_UPGRADE)) -> dict:
    row = conn.execute("SELECT * FROM players WHERE id = ?", (player_id,)).fetchone()
    if not row:
        raise HTTPException(404, "player_not_found")
    return to_player(row, level)


@app.get("/legends/current", response_model=LegendRotation)
def legends_current(conn: Conn, at: datetime | None = None) -> LegendRotation:
    now = at or now_utc()
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    period, ids = current_legend_ids(conn, now)
    start, end = rules.period_bounds(period)
    rows = {r["id"]: r for r in conn.execute(
        f"SELECT * FROM players WHERE id IN ({','.join('?' * len(ids))})", ids
    ).fetchall()} if ids else {}
    return LegendRotation(
        period=period, starts_at=start, ends_at=end, rotation_days=rules.ROTATION_DAYS,
        legends=[Player(**to_player(rows[i])) for i in ids if i in rows],
    )


# --- Profil va tarkib --------------------------------------------------------------

@app.get("/me", response_model=Profile)
def me(conn: Conn, profile: ProfileRow) -> Profile:
    return profile_out(conn, profile)


@app.patch("/me", response_model=Profile)
def rename_team(conn: Conn, profile: ProfileRow, body: TeamNameRequest) -> Profile:
    name = " ".join(body.team_name.split())
    if len(name) < 2:
        raise HTTPException(422, "invalid_name")
    if name.casefold() in CLUB_NAMES:
        raise HTTPException(409, "name_taken")
    conn.execute("UPDATE profiles SET team_name = ? WHERE id = ?", (name, profile["id"]))
    conn.execute("UPDATE fixtures SET home = ? WHERE profile_id = ? AND home = ?", (name, profile["id"], profile["team_name"]))
    conn.execute("UPDATE fixtures SET away = ? WHERE profile_id = ? AND away = ?", (name, profile["id"], profile["team_name"]))
    conn.execute("UPDATE league_rows SET team = ? WHERE profile_id = ? AND is_user = 1", (name, profile["id"]))
    conn.commit()
    return profile_out(conn, reload_profile(conn, profile["id"]))


CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # adashtiradigan 0/O, 1/I/L yo'q


def _code_hash(code: str) -> str:
    return hashlib.sha256("".join(c for c in code.upper() if c in CODE_CHARS).encode()).hexdigest()


@app.post("/me/backup-code", response_model=BackupCode)
def backup_code(conn: Conn, profile: ProfileRow) -> BackupCode:
    """Profilni boshqa telefonga ko'chirish yoki ilova o'chsa tiklash kodi. Yangi kod eskisini bekor qiladi."""
    code = "-".join("".join(secrets.choice(CODE_CHARS) for _ in range(4)) for _ in range(3))
    conn.execute("INSERT OR REPLACE INTO backup_codes(profile_id, code_hash) VALUES (?,?)", (profile["id"], _code_hash(code)))
    conn.commit()
    return BackupCode(code=code)


@app.post("/me/restore", response_model=Profile)
def restore(conn: Conn, profile: ProfileRow, body: RestoreRequest) -> Profile:
    """Kod egasining profili shu qurilmaga o'tadi; kod bir marta ishlaydi."""
    conn.execute("BEGIN IMMEDIATE")
    row = conn.execute("SELECT profile_id FROM backup_codes WHERE code_hash = ?", (_code_hash(body.code),)).fetchone()
    if not row:
        conn.rollback()
        raise HTTPException(404, "bad_code")
    if row["profile_id"] != profile["id"]:
        # shu qurilmadagi avvalgi profil o'chirilmaydi, faqat qurilmadan ajratiladi
        conn.execute("UPDATE profiles SET device_id = ? WHERE id = ?", (f"detached-{secrets.token_hex(16)}", profile["id"]))
        conn.execute("UPDATE profiles SET device_id = ? WHERE id = ?", (profile["device_id"], row["profile_id"]))
        conn.execute("DELETE FROM backup_codes WHERE profile_id = ?", (row["profile_id"],))
    conn.commit()
    return profile_out(conn, reload_profile(conn, row["profile_id"]))


@app.get("/squad", response_model=list[OwnedPlayer])
def squad(conn: Conn, profile: ProfileRow) -> list[OwnedPlayer]:
    return [owned_out(r) for r in squad_rows(conn, profile["id"])]


@app.get("/squad/lineup", response_model=Lineup)
def get_lineup(conn: Conn, profile: ProfileRow) -> Lineup:
    formation, slots, rows = resolve_lineup(conn, profile)
    by_id = {r["owned_id"]: r for r in rows}
    used = {s for s in slots if s is not None}
    return Lineup(
        formation=formation,
        formations=list(rules.FORMATIONS),
        slots=[
            Slot(index=i, pos=s["pos"], x=s["x"], y=s["y"], player=owned_out(by_id[oid]) if oid is not None else None)
            for i, (s, oid) in enumerate(zip(rules.FORMATIONS[formation], slots))
        ],
        bench=[owned_out(r) for r in rows if r["owned_id"] not in used],
    )


@app.put("/squad/lineup", response_model=Lineup)
def put_lineup(conn: Conn, profile: ProfileRow, body: LineupUpdate) -> Lineup:
    if body.formation not in rules.FORMATIONS:
        raise HTTPException(422, "unknown_formation")
    owned = {r["owned_id"]: r["position"] for r in squad_rows(conn, profile["id"])}
    ids = [s for s in body.slots if s is not None]
    if len(ids) != len(set(ids)) or any(s not in owned for s in ids):
        raise HTTPException(422, "invalid_lineup")
    if len(ids) < min(11, len(owned)):
        raise HTTPException(422, "lineup_incomplete")
    gk = next(i for i, s in enumerate(rules.FORMATIONS[body.formation]) if s["pos"] == "GK")
    if owned[body.slots[gk]] != "GK" and "GK" in owned.values():
        raise HTTPException(422, "need_goalkeeper")
    conn.execute(
        "UPDATE profiles SET formation = ?, lineup = ? WHERE id = ?",
        (body.formation, json.dumps(body.slots), profile["id"]),
    )
    conn.commit()
    return get_lineup(conn, reload_profile(conn, profile["id"]))


@app.post("/squad/sign", response_model=OwnedPlayer)
def sign_legend(conn: Conn, profile: ProfileRow, body: SignRequest) -> OwnedPlayer:
    """Faqat joriy 55 kunlik rotatsiyadagi legendalar. Oddiy futbolchilar /market orqali."""
    row = conn.execute("SELECT * FROM players WHERE id = ?", (body.player_id,)).fetchone()
    if not row:
        raise HTTPException(404, "player_not_found")
    if not row["is_legend"]:
        raise HTTPException(409, "not_in_market")
    _, ids = current_legend_ids(conn, now_utc())
    if row["id"] not in ids:
        raise HTTPException(409, "legend_not_available")
    price = rules.sign_price(row["base_rating"], True, row["fame"])
    if conn.execute("SELECT 1 FROM owned_players WHERE profile_id = ? AND player_id = ?", (profile["id"], row["id"])).fetchone():
        raise HTTPException(409, "already_owned")
    charge(conn, profile["id"], dollars=price)
    oid = add_player(conn, profile["id"], row["id"], price)
    conn.commit()
    return owned_one(conn, profile["id"], oid)


@app.post("/squad/{owned_id}/upgrade", response_model=OwnedPlayer)
def upgrade(
    conn: Conn, profile: ProfileRow, owned_id: int, currency: Literal["dollars", "diamonds"] = "dollars"
) -> OwnedPlayer:
    row = conn.execute(SQUAD_SQL + " AND o.id = ?", (profile["id"], owned_id)).fetchone()
    if not row:
        raise HTTPException(404, "owned_player_not_found")
    if rules.is_maxed(row["level"]):
        raise HTTPException(409, "already_maxed")
    if currency == "diamonds":
        charge(conn, profile["id"], diamonds=rules.upgrade_cost_diamonds(row["base_rating"], row["level"]))
    else:
        charge(conn, profile["id"], dollars=rules.upgrade_cost(row["base_rating"], row["level"]))
    if conn.execute(
        "UPDATE owned_players SET level = level + 1 WHERE id = ? AND level = ?", (owned_id, row["level"])
    ).rowcount != 1:
        conn.rollback()  # boshqa so'rov allaqachon kuchaytirdi: to'lov qaytariladi
        raise HTTPException(409, "already_maxed" if rules.is_maxed(row["level"] + 1) else "conflict")
    conn.commit()
    return owned_one(conn, profile["id"], owned_id)


@app.delete("/squad/{owned_id}", response_model=Profile)
def release(conn: Conn, profile: ProfileRow, owned_id: int) -> Profile:
    count = conn.execute("SELECT COUNT(*) FROM owned_players WHERE profile_id = ?", (profile["id"],)).fetchone()[0]
    if count <= 11:
        raise HTTPException(409, "squad_too_small")
    row = conn.execute(SQUAD_SQL + " AND o.id = ?", (profile["id"], owned_id)).fetchone()
    if not row:
        raise HTTPException(404, "owned_player_not_found")
    refund = release_refund(row)
    conn.execute("DELETE FROM owned_players WHERE id = ?", (owned_id,))
    conn.execute("UPDATE profiles SET dollars = dollars + ? WHERE id = ?", (refund, profile["id"]))
    conn.commit()
    return profile_out(conn, reload_profile(conn, profile["id"]))


# --- LIVE TRANSFERS, Scouts, Agents ------------------------------------------------

@app.get("/market", response_model=Market)
def get_market(conn: Conn, profile: ProfileRow) -> Market:
    m = market_out(conn, profile["id"])
    if not m.slots:
        refresh_market(conn, profile["id"])
        conn.commit()
        m = market_out(conn, profile["id"])
    return m


@app.post("/market/buy/{player_id}", response_model=OwnedPlayer)
def market_buy(conn: Conn, profile: ProfileRow, player_id: int) -> OwnedPlayer:
    slot = conn.execute(
        "SELECT slot, sold FROM market WHERE profile_id = ? AND player_id = ?", (profile["id"], player_id)
    ).fetchone()
    if not slot:
        raise HTTPException(409, "not_in_market")
    if slot["sold"]:
        raise HTTPException(409, "already_owned")
    row = conn.execute("SELECT * FROM players WHERE id = ?", (player_id,)).fetchone()
    price = rules.sign_price(row["base_rating"])
    charge(conn, profile["id"], dollars=price)
    oid = add_player(conn, profile["id"], player_id, price)
    conn.execute("UPDATE market SET sold = 1 WHERE profile_id = ? AND slot = ?", (profile["id"], slot["slot"]))
    conn.commit()
    return owned_one(conn, profile["id"], oid)


@app.get("/packs", response_model=Packs)
def packs() -> Packs:
    def opts(kind: str) -> list[PackOption]:
        return [PackOption(tier=t, price=v["price"], min_rating=v["min"], max_rating=v["max"]) for t, v in ECON[kind].items()]
    return Packs(scouts=opts("scouts"), agents=opts("agents"))


def _draw_player(conn: sqlite3.Connection, pid: int, lo: int, hi: int, group: str | None, seed: str) -> sqlite3.Row:
    sql = ("SELECT * FROM players WHERE is_legend = 0 AND base_rating BETWEEN ? AND ?"
           " AND id NOT IN (SELECT player_id FROM owned_players WHERE profile_id = ?)")
    args: list = [lo, hi, pid]
    if group:
        positions = GROUP_POSITIONS[group]
        sql += f" AND position IN ({','.join('?' * len(positions))})"
        args += positions
    rows = conn.execute(sql, args).fetchall()
    if not rows:
        raise HTTPException(409, "no_players_left")
    # past reytinglar ko'proq tushadi: og'irlik (hi - base + 1)
    rng = random.Random(seed)
    return rng.choices(rows, weights=[hi - r["base_rating"] + 1 for r in rows])[0]


@app.post("/scouts/{tier}", response_model=OwnedPlayer)
def scout(
    conn: Conn, profile: ProfileRow, tier: Tier,
    group: Literal["attacker", "midfielder", "defender", "goalkeeper"] | None = None,
) -> OwnedPlayer:
    """Dollar evaziga skaut: o'yin tugashini kutmasdan futbolchi topib keladi."""
    cfg = ECON["scouts"][tier]
    row = _draw_player(conn, profile["id"], cfg["min"], cfg["max"], group, f"scout-{profile['id']}-{random.random()}")
    charge(conn, profile["id"], dollars=cfg["price"])
    oid = add_player(conn, profile["id"], row["id"], rules.sign_price(row["base_rating"]))
    conn.commit()
    return owned_one(conn, profile["id"], oid)


@app.post("/agents/{tier}", response_model=OwnedPlayer)
def agent(conn: Conn, profile: ProfileRow, tier: Tier) -> OwnedPlayer:
    """Olmos evaziga agent: kafolatlangan oraliqdan tasodifiy futbolchi."""
    cfg = ECON["agents"][tier]
    row = _draw_player(conn, profile["id"], cfg["min"], cfg["max"], None, f"agent-{profile['id']}-{random.random()}")
    charge(conn, profile["id"], diamonds=cfg["price"])
    oid = add_player(conn, profile["id"], row["id"], rules.sign_price(row["base_rating"]))
    conn.commit()
    return owned_one(conn, profile["id"], oid)


# --- O'yin, liga, AP yo'li ---------------------------------------------------------------

@app.get("/matches/lineup", response_model=list[OwnedPlayer])
def match_lineup(conn: Conn, profile: ProfileRow) -> list[OwnedPlayer]:
    """O'yinga chiqadigan 11 kishi sxema tartibida (bo'sh slot bo'lmaydi)."""
    return [owned_out(r) for r in lineup_players(conn, profile)]


@app.get("/matches/opponent", response_model=Opponent)
def opponent(
    conn: Conn, profile: ProfileRow, mode: Mode = "quick", seed: int | None = None
) -> Opponent:
    mine = owned_ids(conn, profile["id"])
    # o'yin boshlangan vaqt: natija haqiqiy o'yindan tezroq kelsa qabul qilinmaydi (davom ettirilgan o'yinda o'zgarmaydi)
    kicks = json.loads(profile["kickoffs"])
    if mode not in kicks:
        kicks[mode] = time.time()
        conn.execute("UPDATE profiles SET kickoffs = ? WHERE id = ?", (json.dumps(kicks), profile["id"]))
        conn.commit()
    if mode == "cup":
        cup = cup_out(conn, profile)
        if cup.finished or not cup.next_opponent:
            raise HTTPException(409, "cup_finished")
        club = cup.next_opponent
        strength = cup_strength(conn, profile, club)
        formation = club_formation(club)
        players = build_opponent(conn, strength, f"cup-{profile['id']}-{cup.season}-{cup.round}", formation, club, mine)
        return Opponent(name=club, strength=strength, formation=formation, players=players)
    if mode == "league":
        lg = league_out(conn, profile)
        if lg.finished or not lg.next_opponent:
            raise HTTPException(409, "league_finished")
        strength = opponent_strength(conn, profile, lg.next_opponent)
        formation = club_formation(lg.next_opponent)
        players = build_opponent(conn, strength, f"{profile['id']}-{lg.season}-{lg.round}", formation, lg.next_opponent, mine)
        return Opponent(name=lg.next_opponent, strength=strength, formation=formation, players=players)
    rng = random.Random(seed)
    strength = team_strength(conn, profile) + rng.randint(-3, 3)
    name = rng.choice([t for t, _ in league_teams(profile["league_id"])])
    formation = club_formation(name)
    return Opponent(name=name, strength=strength, formation=formation,
                    players=build_opponent(conn, strength, f"quick-{seed}-{profile['id']}", formation, name, mine))


@app.post("/matches", response_model=MatchReward)
def submit_match(conn: Conn, profile: ProfileRow, body: MatchResult) -> MatchReward:
    if body.match_key:
        # yozish qulfi: bir vaqtda kelgan ikki nusxadan ikkinchisi birinchisining javobini oladi
        conn.execute("BEGIN IMMEDIATE")
        done = conn.execute(
            "SELECT response FROM matches WHERE profile_id = ? AND match_key = ?", (profile["id"], body.match_key)
        ).fetchone()
        if done:
            conn.rollback()
            return MatchReward(**json.loads(done["response"]))
        profile = reload_profile(conn, profile["id"])
    gf, ga = body.goals_for, body.goals_against
    outcome = "win" if gf > ga else "draw" if gf == ga else "loss"
    dollars = ECON["match_reward"][outcome] + ECON["match_reward"]["per_goal"] * min(gf, ECON["goal_reward_cap"])
    ap = ECON["match_ap"][outcome]
    diamonds = 0
    points = 0
    champion = False
    advanced = pens = None
    opponent_name = None
    kicks = json.loads(profile["kickoffs"])
    # mag'lubiyat (o'yindan chiqish ham) istalgan vaqtda yoziladi
    now = time.time()
    if outcome != "loss" and now - kicks.get(body.mode, now) < ECON["min_match_seconds"]:
        raise HTTPException(409, "match_too_short")
    if kicks.pop(body.mode, None):
        conn.execute("UPDATE profiles SET kickoffs = ? WHERE id = ?", (json.dumps(kicks), profile["id"]))
    if body.mode == "quick":
        # natija mijozda hisoblanadi: tezkor o'yinlardan "fermerlik"ni kuniga cheklaymiz
        today = conn.execute(
            "SELECT COUNT(*) FROM matches WHERE profile_id = ? AND mode = 'quick' AND date(played_at) = date('now')",
            (profile["id"],),
        ).fetchone()[0]
        if today >= ECON["quick_full_rewards_per_day"]:
            dollars, ap = ECON["match_reward"]["loss"], ECON["match_ap"]["loss"]
    elif body.mode == "cup":
        opponent_name = cup_out(conn, profile).next_opponent
        advanced, champion, pens = _cup_round(conn, profile, gf, ga, body.pens)
        if champion:
            dollars += ECON["cup_champion_reward"]["dollars"]
            diamonds += ECON["cup_champion_reward"]["diamonds"]
    else:
        lg = league_out(conn, profile)
        if lg.finished or not lg.next_opponent:
            raise HTTPException(409, "league_finished")
        points = ECON["league_points"][outcome]  # g'alaba = +3 ochko
        opponent_name = lg.next_opponent
        names = league_names(conn, profile["id"])
        # shu turdagi boshqa o'yinlarni kuchga qarab simulyatsiya qilamiz
        rng = random.Random(f"{profile['id']}-{lg.season}-{lg.round}-others")
        strengths = {r["team"]: r["strength"] for r in conn.execute(
            "SELECT team, strength FROM league_rows WHERE profile_id = ?", (profile["id"],)).fetchall()}
        for a, b in schedule()[lg.round]:
            ta, tb = names[a], names[b]
            if a == 0:
                hg, ag = gf, ga
            elif b == 0:
                hg, ag = ga, gf
            else:
                hg, ag = sim_score(rng, strengths.get(ta, 0) - strengths.get(tb, 0))
            _play(conn, profile["id"], lg.round, ta, tb, hg, ag)
        conn.execute("UPDATE profiles SET league_round = league_round + 1 WHERE id = ?", (profile["id"],))
        if lg.round + 1 >= len(schedule()):
            # mavsum yakuni: o'ringa qarab $; chempionga olmos
            table = league_out(conn, reload_profile(conn, profile["id"])).table
            place = next(i for i, r in enumerate(table) if r.is_user) + 1
            bonus = ECON["league_place_reward"].get(str(place), ECON["league_place_reward"]["other"])
            dollars += bonus["dollars"]
            diamonds += bonus["diamonds"]
            champion = place == 1
    conn.execute(
        "INSERT INTO matches(profile_id, mode, opponent, goals_for, goals_against, reward, diamonds, ap, match_key)"
        " VALUES (?,?,?,?,?,?,?,?,?)",
        (profile["id"], body.mode, opponent_name, gf, ga, dollars, diamonds, ap, body.match_key),
    )
    match_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
    conn.execute(
        "UPDATE profiles SET dollars = dollars + ?, diamonds = diamonds + ?, ap = ap + ? WHERE id = ?",
        (dollars, diamonds, ap, profile["id"]),
    )
    refresh_market(conn, profile["id"])  # har o'yindan keyin LIVE TRANSFERS yangilanadi
    p = reload_profile(conn, profile["id"])
    out = MatchReward(outcome=outcome, dollars=dollars, diamonds=diamonds, ap=ap, points=points, champion=champion,
                      pens=pens, advanced=advanced,
                      balance_dollars=p["dollars"], balance_diamonds=p["diamonds"])
    conn.execute("UPDATE matches SET response = ? WHERE id = ?", (out.model_dump_json(), match_id))
    conn.commit()
    return out


@app.get("/cup", response_model=Cup)
def cup(conn: Conn, profile: ProfileRow) -> Cup:
    return cup_out(conn, profile)


@app.post("/cup/new", response_model=Cup)
def new_cup(conn: Conn, profile: ProfileRow) -> Cup:
    season, st = cup_state(conn, profile)
    if st["winner"] is None:
        raise HTTPException(409, "season_in_progress")
    _new_cup(conn, profile, season + 1)
    conn.commit()
    return cup_out(conn, profile)


class LeagueOption(BaseModel):
    id: str
    name: str
    country: str
    teams: list[str]


class LeagueSelect(BaseModel):
    league_id: str


@app.get("/leagues", response_model=list[LeagueOption])
def leagues() -> list[LeagueOption]:
    """Tanlanadigan chempionatlar: Top-5 va Turkiya Superligasi."""
    return [LeagueOption(id=k, name=v["name"], country=v["country"], teams=[t for t, _ in v["teams"]])
            for k, v in LEAGUES.items()]


@app.post("/league/select", response_model=League)
def select_league(conn: Conn, profile: ProfileRow, body: LeagueSelect) -> League:
    """Chempionatni almashtirish: yangi ligada 1-turdan boshlanadi (mavsum raqami saqlanadi)."""
    if body.league_id not in LEAGUES:
        raise HTTPException(422, "unknown_league")
    conn.execute("UPDATE profiles SET league_id = ? WHERE id = ?", (body.league_id, profile["id"]))
    _reset_league(conn, profile["id"], season=profile["league_season"])
    conn.commit()
    return league_out(conn, reload_profile(conn, profile["id"]))


@app.get("/league", response_model=League)
def league(conn: Conn, profile: ProfileRow) -> League:
    return league_out(conn, profile)


@app.post("/league/new-season", response_model=League)
def new_season(conn: Conn, profile: ProfileRow) -> League:
    lg = league_out(conn, profile)
    if not lg.finished:
        raise HTTPException(409, "season_in_progress")
    _reset_league(conn, profile["id"], season=lg.season + 1)
    conn.commit()
    return league_out(conn, reload_profile(conn, profile["id"]))


def _ap_legends(conn: sqlite3.Connection, period: int) -> dict[str, list[sqlite3.Row]]:
    """Joriy davr legendalari: AP yo'lining legenda bosqichlari shulardan beriladi."""
    start, _ = rules.period_bounds(period)
    _, ids = current_legend_ids(conn, start)
    rows = [conn.execute("SELECT * FROM players WHERE id = ?", (i,)).fetchone() for i in ids]
    return {"icon": [r for r in rows if r["fame"] == "icon"], "average": [r for r in rows if r["fame"] != "icon"]}


def _tier_legend(legends: dict[str, list[sqlite3.Row]], tier: dict) -> sqlite3.Row | None:
    kind = tier["legend"]
    if not kind:
        return None
    pool = legends[kind]
    if not pool:
        return None
    if kind == "icon":
        return pool[0]
    order = sorted(int(t) for t, k in ECON["ap_legend_tiers"].items() if k == "average")
    return pool[order.index(tier["tier"]) % len(pool)]


@app.get("/ap", response_model=ApPath)
def ap_path(conn: Conn, profile: ProfileRow) -> ApPath:
    period = profile["ap_period"]
    claimed = {r["tier"] for r in conn.execute(
        "SELECT tier FROM ap_claims WHERE profile_id = ? AND period = ?", (profile["id"], period))}
    legends = _ap_legends(conn, period)
    _, end = rules.period_bounds(period)
    tiers = []
    for t in rules.ap_tiers():
        lp = _tier_legend(legends, t)
        tiers.append(ApTier(**t, legend_player=Player(**to_player(lp)) if lp else None,
                            unlocked=profile["ap"] >= t["ap"], claimed=t["tier"] in claimed))
    return ApPath(ap=profile["ap"], period=period, ends_at=end, tiers=tiers)


@app.post("/ap/claim/{tier}", response_model=ApPath)
def ap_claim(conn: Conn, profile: ProfileRow, tier: int) -> ApPath:
    tiers = {t["tier"]: t for t in rules.ap_tiers()}
    if tier not in tiers:
        raise HTTPException(404, "tier_not_found")
    t = tiers[tier]
    if profile["ap"] < t["ap"]:
        raise HTTPException(409, "tier_locked")
    period = profile["ap_period"]
    try:
        conn.execute("INSERT INTO ap_claims(profile_id, period, tier) VALUES (?,?,?)", (profile["id"], period, tier))
    except sqlite3.IntegrityError:
        raise HTTPException(409, "already_claimed")
    dollars, diamonds = t["dollars"], t["diamonds"]
    lp = _tier_legend(_ap_legends(conn, period), t)
    if lp is not None:
        owned = conn.execute(
            "SELECT 1 FROM owned_players WHERE profile_id = ? AND player_id = ?", (profile["id"], lp["id"])
        ).fetchone()
        if owned:  # legenda allaqachon bor: o'rniga olmos
            diamonds += ECON["ap_legend_owned_diamonds"]
        else:
            add_player(conn, profile["id"], lp["id"], 0)
    conn.execute("UPDATE profiles SET dollars = dollars + ?, diamonds = diamonds + ? WHERE id = ?",
                 (dollars, diamonds, profile["id"]))
    conn.commit()
    return ap_path(conn, reload_profile(conn, profile["id"]))
