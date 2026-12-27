"""ALS o'yin qoidalari. Barcha sonli qoidalar `als_rules.json` dan o'qiladi.

Xuddi shu JSON `mobile/src/shared/als_rules.json` ga nusxalanadi va frontend
(`mobile/src/shared/rules.ts`) aynan shu formulalarni ishlatadi. Test ikkala fayl
bir xilligini tekshiradi.
"""

from __future__ import annotations

import json
import random
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path

CONFIG_PATH = Path(__file__).with_name("als_rules.json")
CFG: dict = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))

KEEP_MAX = CFG["keep_max"]
BONUS_ABOVE_KEEP = CFG["bonus_above_keep"]
MAX_UPGRADE = CFG["max_upgrade"]
BLACK_MIN = CFG["black_card_base_min"]
BLACK_MAX = CFG["black_card_base_max"]
GROWTH = CFG["stat_growth_percent_per_level"]
STAT_CAP = CFG["stat_cap"]
STAT_KEYS: tuple[str, ...] = tuple(CFG["stat_keys"])
ECON = CFG["economy"]
FORMATIONS: dict[str, list[dict]] = CFG["formations"]
LINES: dict[str, list[str]] = CFG["position_lines"]


# --- Daraja ------------------------------------------------------------------

def als_base_rating(source_rating: int) -> int:
    """DLS-shkala -> ALS bazaviy: 60..70 o'zgarmaydi, 70 dan yuqori +4 (86 -> 90)."""
    return source_rating + BONUS_ABOVE_KEEP if source_rating > KEEP_MAX else source_rating


def clamp_level(level: int) -> int:
    return max(0, min(MAX_UPGRADE, level))


def current_rating(base_rating: int, level: int) -> int:
    return base_rating + clamp_level(level)


def is_maxed(level: int) -> bool:
    return level >= MAX_UPGRADE


def card_style(base_rating: int, level: int) -> str:
    """red | olive | bluegreen | black."""
    rating = current_rating(base_rating, level)
    if is_maxed(level) and BLACK_MIN <= base_rating <= BLACK_MAX:
        return "black"
    if rating < CFG["card_thresholds"]["olive"]:
        return "red"
    if rating < CFG["card_thresholds"]["bluegreen"]:
        return "olive"
    return "bluegreen"


def grow_stat(value: int, level: int) -> int:
    """Butun sonli formula (frontend bilan bir xil): v * (100 + 5*level) / 100, yaxlitlash, max 150."""
    pct = 100 + GROWTH * clamp_level(level)
    return min(STAT_CAP, (value * pct + 50) // 100)


def grow_stats(base_stats: dict[str, int], level: int) -> dict[str, int]:
    return {k: grow_stat(v, level) for k, v in base_stats.items()}


# --- Iqtisod -------------------------------------------------------------------

def upgrade_cost(base_rating: int, level: int) -> int:
    if is_maxed(level):
        return 0
    """Narx dollarda ($)."""
    return ECON["upgrade_dollar_base"] * (level + 1) * max(1, (base_rating - 50) // 5)


def upgrade_cost_diamonds(base_rating: int, level: int) -> int:
    dollars = upgrade_cost(base_rating, level)
    return 0 if dollars == 0 else max(1, -(-dollars // ECON["dollars_per_diamond"]))


def sign_price(base_rating: int, is_legend: bool = False, fame: str | None = None) -> int:
    ordinary = max(150, (base_rating - 55) ** 2 * 8)
    if is_legend:
        # afsona hech qachon shu reytingdagi oddiy futbolchidan arzon bo'lmaydi (balans tekshiruvi topilmasi)
        floor = ECON["legend_price_icon"] if fame == "icon" else ECON["legend_price_average"]
        return max(floor, round(ordinary * 1.5))
    return ordinary


# --- Pozitsiya va sxema -----------------------------------------------------

def line_of(position: str) -> str:
    for line, positions in LINES.items():
        if position in positions:
            return line
    return "MID"


def auto_lineup(
    formation: str, players: list[tuple[int, str, int]], keep: list[int | None] | None = None
) -> list[int | None]:
    """players: (owned_id, position, rating). Har slotga eng mos va kuchli futbolchini qo'yadi.

    `keep` berilsa, undagi futbolchilar o'z joyida qoladi, faqat bo'sh joylar to'ldiriladi.
    """
    slots = FORMATIONS[formation]
    pool = sorted(players, key=lambda p: -p[2])
    result: list[int | None] = list(keep) if keep else [None] * len(slots)
    used: set[int] = {x for x in result if x is not None}
    def fits(stage: int, pos: str, slot_pos: str) -> bool:
        if stage == 0:
            return pos == slot_pos  # aniq pozitsiya
        if stage == 1:
            return line_of(pos) == line_of(slot_pos)  # shu chiziq
        if stage == 2:
            return slot_pos == "GK" or pos != "GK"  # maydon o'yinchisi o'rniga GK qo'ymaymiz
        return True  # oxirgi chora

    for stage in range(4):
        for i, slot in enumerate(slots):
            if result[i] is not None:
                continue
            for oid, pos, _ in pool:
                if oid in used:
                    continue
                if fits(stage, pos, slot["pos"]):
                    result[i] = oid
                    used.add(oid)
                    break
    return result


# --- Afsonalar rotatsiyasi (har 55 kunda 3 ta) ------------------------------

ROTATION_DAYS = CFG["rotation_days"]
ROTATION_EPOCH = datetime.fromisoformat(CFG["rotation_epoch"])
POSITION_GROUPS = {
    "attacker": ("CF", "LW", "RW"),
    "midfielder": ("CM", "CAM", "CDM"),
    "defender": ("CB", "RB", "LB"),
}
GROUP_ORDER = ("attacker", "midfielder", "defender")


def position_group(position: str) -> str | None:
    for group, positions in POSITION_GROUPS.items():
        if position in positions:
            return group
    return None


def rotation_period(now: datetime) -> int:
    return int((now - ROTATION_EPOCH) // timedelta(days=ROTATION_DAYS))


def period_bounds(period: int) -> tuple[datetime, datetime]:
    start = ROTATION_EPOCH + timedelta(days=ROTATION_DAYS * period)
    return start, start + timedelta(days=ROTATION_DAYS)


@dataclass(frozen=True)
class LegendCandidate:
    id: int
    position: str
    fame: str  # "icon" yoki "average"


def pick_legends(period: int, legends: list[LegendCandidate]) -> list[int]:
    """1 hujumchi + 1 yarimhimoyachi + 1 himoyachi; aynan 1 mashhur (icon), 2 o'rtacha.

    Mashhur chiqadigan chiziq har davr almashadi; har pul o'z tartibida aylanadi,
    shuning uchun ketma-ket davrlarda futbolchi takrorlanmaydi.
    """
    icon_group = GROUP_ORDER[period % len(GROUP_ORDER)]
    picks: list[int] = []
    for gi, group in enumerate(GROUP_ORDER):
        wanted = "icon" if group == icon_group else "average"
        in_group = [c for c in legends if position_group(c.position) == group]
        pool = sorted((c for c in in_group if c.fame == wanted), key=lambda c: c.id)
        if not pool:
            pool = sorted((c for c in in_group if c.fame == "average"), key=lambda c: c.id)
        if not pool:
            continue
        order = pool[:]
        random.Random(f"als-legend-order-{group}-{wanted}").shuffle(order)
        icon_uses = max(0, (period - gi + 2) // len(GROUP_ORDER))
        uses = icon_uses if wanted == "icon" else period - icon_uses
        picks.append(order[uses % len(order)].id)
    return picks


# --- Apex Point (AP) sovg'a yo'li: 55 kunlik sikl, oxirida legendalar ----------------------

def ap_tiers() -> list[dict]:
    """Har bosqich: dollar, olmos yoki legenda (joriy 55 kunlik rotatsiyadan)."""
    legend_tiers = {int(k): v for k, v in ECON["ap_legend_tiers"].items()}
    tiers = []
    for t in range(1, ECON["ap_tiers"] + 1):
        reward = {"dollars": 0, "diamonds": 0, "legend": None}
        if t in legend_tiers:
            reward["legend"] = legend_tiers[t]
        elif t % 5 == 0:
            reward["diamonds"] = 15
        elif t % 2 == 0:
            reward["diamonds"] = 5
        else:
            reward["dollars"] = 400 + 100 * t
        tiers.append({"tier": t, "ap": t * ECON["ap_per_tier"], **reward})
    return tiers


# --- LIVE TRANSFERS bozori: har o'yindan keyin 5 futbolchi -------------------------------

MARKET_LINE_POSITIONS = {"ATT": ("CF", "LW", "RW"), "MID": ("CM", "CDM", "CAM"), "DEF": ("CB", "LB", "RB"), "GK": ("GK",)}


def market_bands(rng: random.Random) -> list[tuple[int, int]]:
    """5 slot uchun reyting oraliqlari: past, o'rta va yuqori albatta bor, qolgan 2 tasi tasodifiy."""
    bands = [tuple(b) for b in ECON["market_bands"]]
    picks = bands + [rng.choice(bands) for _ in range(len(ECON["market_slots"]) - len(bands))]
    rng.shuffle(picks)
    return picks
