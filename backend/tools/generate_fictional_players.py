"""To'qima (fictional) futbolchilar bazasini yaratadi.

Ishlatish (backend papkasida):
    .venv\\Scripts\\python tools\\generate_fictional_players.py

Natija: data/fictional/players.csv va legends.csv. Ismlar ism+familiya
bo'g'inlaridan tasodifiy tuziladi va haqiqiy shaxslarni ko'rsatmaydi.
Litsenziyali baza olinsa, xuddi shu ustunlardagi CSV bilan almashtiring.
"""

from __future__ import annotations

import csv
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "fictional"

FIRST = [
    "Aren", "Bastian", "Calvo", "Dario", "Eldin", "Faris", "Goran", "Hakon", "Ilyas", "Joren",
    "Kael", "Lucan", "Marek", "Nilo", "Oskar", "Pavlo", "Quinn", "Rafe", "Soren", "Tavi",
    "Ulric", "Vasco", "Wendel", "Xavi", "Yanis", "Zoran", "Anvar", "Bekzod", "Dilshod", "Timur",
    "Kenji", "Haruto", "Wei", "Jun", "Mateo", "Thiago", "Enzo", "Remy", "Lior", "Emil",
]
LAST = [
    "Valdren", "Okonta", "Brisca", "Halvorn", "Mirelli", "Dastan", "Korvel", "Lunde", "Patrova", "Seyrek",
    "Tamsin", "Vorsk", "Ambrel", "Castellan", "Durov", "Ferrand", "Gallo", "Hestor", "Ibarro", "Jadek",
    "Kestrel", "Lomax", "Marrow", "Novik", "Orsini", "Pellan", "Rask", "Solano", "Tervo", "Umarov",
    "Vantell", "Whitcombe", "Yarrow", "Zelinski", "Rashidov", "Nakamori", "Linfeng", "Arbeloz", "Quaresco", "Bjornsted",
]
NATIONS = ["Avaland", "Borovia", "Costaria", "Drenmark", "Esmera", "Fjordia", "Galvaria", "Turonia", "Kaspia", "Lumeria"]
CLUBS = [
    "Northbridge FC", "Redhaven United", "Atlas City", "Silverport", "Eastmere Rovers", "Falcon Athletic",
    "Ironvale", "Samarkand Stars", "Lagoon Rangers", "Oakridge Albion", "Crown Meridian", "Velta Sporting",
]
POSITIONS = ["GK", "CB", "CB", "RB", "LB", "CDM", "CM", "CM", "CAM", "LW", "RW", "CF", "CF"]

# pozitsiyaga qarab qaysi statlar kuchliroq
PROFILE = {
    "GK": dict(speed=-12, acceleration=-10, stamina=-5, control=-8, passing=-5, shooting=-30, tackling=10, strength=0),
    "CB": dict(speed=-6, acceleration=-8, stamina=0, control=-8, passing=-4, shooting=-20, tackling=10, strength=8),
    "RB": dict(speed=5, acceleration=4, stamina=6, control=-3, passing=0, shooting=-14, tackling=4, strength=-2),
    "LB": dict(speed=5, acceleration=4, stamina=6, control=-3, passing=0, shooting=-14, tackling=4, strength=-2),
    "CDM": dict(speed=-4, acceleration=-4, stamina=6, control=0, passing=4, shooting=-8, tackling=6, strength=5),
    "CM": dict(speed=-2, acceleration=0, stamina=6, control=4, passing=7, shooting=-2, tackling=-4, strength=0),
    "CAM": dict(speed=0, acceleration=3, stamina=0, control=8, passing=8, shooting=3, tackling=-14, strength=-6),
    "LW": dict(speed=8, acceleration=8, stamina=0, control=6, passing=0, shooting=2, tackling=-18, strength=-8),
    "RW": dict(speed=8, acceleration=8, stamina=0, control=6, passing=0, shooting=2, tackling=-18, strength=-8),
    "CF": dict(speed=4, acceleration=4, stamina=-2, control=4, passing=-4, shooting=10, tackling=-22, strength=4),
}
STATS = ["speed", "acceleration", "stamina", "control", "passing", "shooting", "tackling", "strength"]


def make_stats(rng: random.Random, position: str, rating: int) -> dict[str, int]:
    return {
        k: max(25, min(99, rating + PROFILE[position][k] + rng.randint(-5, 5))) for k in STATS
    }


def unique_name(rng: random.Random, used: set[str]) -> str:
    while True:
        name = f"{rng.choice(FIRST)} {rng.choice(LAST)}"
        if name not in used:
            used.add(name)
            return name


def main() -> None:
    rng = random.Random(2027)
    DATA.mkdir(parents=True, exist_ok=True)
    used: set[str] = set()

    header = ["name", "position", "nation", "club", "source_rating", *STATS]
    with open(DATA / "players.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(header)
        for i in range(240):
            pos = POSITIONS[i % len(POSITIONS)]
            # ko'pchilik 60-75, ozchilik 76-86 (ALS'da 80-90)
            r = rng.choices([rng.randint(60, 70), rng.randint(71, 79), rng.randint(80, 86)], [55, 30, 15])[0]
            stats = make_stats(rng, pos, r)
            w.writerow([unique_name(rng, used), pos, rng.choice(NATIONS), rng.choice(CLUBS), r, *stats.values()])

    legend_slots = {
        "attacker": ["CF", "LW", "RW"],
        "midfielder": ["CM", "CAM", "CDM"],
        "defender": ["CB", "RB", "LB"],
    }
    with open(DATA / "legends.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow([*header, "fame"])
        for positions in legend_slots.values():
            for j in range(9):
                pos = positions[j % 3]
                fame = "icon" if j < 3 else "average"
                r = rng.randint(84, 86) if fame == "icon" else rng.randint(76, 79)  # afsonalar 80+ (manba 76 -> 80)
                stats = make_stats(rng, pos, r)
                w.writerow([unique_name(rng, used), pos, "Legend", "Retired", r, *stats.values(), fame])
    print("OK:", DATA / "players.csv", DATA / "legends.csv")


if __name__ == "__main__":
    main()
