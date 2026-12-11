"""Futbolchi rasmlarini Wikimedia Commons'dan oladi (faqat erkin litsenziyalar).

- Har bir futbolchi uchun Wikipedia maqolasi topiladi (tavsifida "football"/"soccer" bo'lishi shart).
- Maqolaning asosiy rasmi faqat Commons'da bo'lsa va litsenziyasi CC BY, CC BY-SA, CC0 yoki
  public domain bo'lsa olinadi. NC/ND, "fair use" va lokal (erkin bo'lmagan) fayllar o'tkazib yuboriladi.
- Rasm yuqori qismidan kvadrat qilib kesiladi, 256x256 JPEG bo'lib data/photos/<slug>.jpg ga yoziladi.
- Muallif va litsenziya data/photos/ATTRIBUTION.csv ga yoziladi (CC BY / BY-SA talabi).

Ishga tushirish (Pillow kerak):  <python with Pillow> tools/fetch_wiki_photos.py [--force]
"""

from __future__ import annotations

import csv
import html
import io
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "real"
PHOTOS = ROOT / "data" / "photos"
UA = "ALS-local-demo-game/1.0 (free-license photo fetcher; python-urllib)"
WP = "https://en.wikipedia.org/w/api.php"
COMMONS = "https://commons.wikimedia.org/w/api.php"
ALLOWED = re.compile(
    r"^(cc[- ]by(-sa)?([- ]\d(\.\d)?)?( [a-z\-]+)?|cc0( 1\.0)?|public domain|pd([- ].*)?|attribution( only)?)$", re.I
)
SIZE = 256
# aniq nomi noaniq (disambiguation) bo'lgan maqolalar
ALIASES = {"Anthony Gordon": "Anthony Gordon (footballer)", "Nuno Mendes": "Nuno Mendes (footballer, born 2002)",
           "Antony": "Antony (footballer, born 2000)",
           "Rodri": "Rodri (footballer, born 1996)", "Bruno Fernandes": "Bruno Fernandes (footballer, born 1994)",
           "Luka Modrić": "Luka Modrić", "Rúben Dias": "Rúben Dias"}


def slug(name: str) -> str:
    base = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", base.lower()).strip("-")


def api(url: str, params: dict) -> dict:
    params = {**params, "format": "json", "formatversion": "2"}
    req = urllib.request.Request(url + "?" + urllib.parse.urlencode(params), headers={"User-Agent": UA})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except Exception:  # noqa: BLE001 - tarmoq xatosi: qayta urinamiz
            time.sleep(4 * (attempt + 1))  # 429 (juda ko'p so'rov) bo'lsa sekinlashamiz
    return {}


def wikidata_images(titles: list[str]) -> dict[str, str]:
    """Maqola -> Wikidata P18 (rasm) fayli. Maqolada asosiy rasm bo'lmaganda ishlatiladi."""
    out: dict[str, str] = {}
    for i in range(0, len(titles), 40):
        chunk = titles[i : i + 40]
        data = api(WP, {"action": "query", "titles": "|".join(chunk), "prop": "pageprops", "ppprop": "wikibase_item"})
        qids = {p["pageprops"]["wikibase_item"]: p["title"] for p in data.get("query", {}).get("pages", [])
                if p.get("pageprops", {}).get("wikibase_item")}
        if not qids:
            continue
        wd = api("https://www.wikidata.org/w/api.php", {"action": "wbgetentities", "ids": "|".join(qids), "props": "claims"})
        for qid, ent in wd.get("entities", {}).items():
            claims = ent.get("claims", {}).get("P18", [])
            if claims:
                out[qids[qid]] = claims[0]["mainsnak"]["datavalue"]["value"].replace(" ", "_")
    return out


def is_football(desc: str | None) -> bool:
    d = (desc or "").lower()
    return any(k in d for k in ("football", "soccer", "goalkeeper"))


def resolve_titles(names: list[str]) -> dict[str, tuple[str, str | None]]:
    """ism -> (maqola nomi, asosiy rasm fayli). Avval aniq nom, keyin qidiruv."""
    out: dict[str, tuple[str, str | None]] = {}
    for i in range(0, len(names), 40):
        chunk = names[i : i + 40]
        data = api(WP, {"action": "query", "titles": "|".join(chunk), "redirects": 1,
                        "prop": "description|pageimages", "piprop": "name"})
        q = data.get("query", {})
        back: dict[str, str] = {n: n for n in chunk}
        for m in q.get("normalized", []) + q.get("redirects", []):
            for n, cur in list(back.items()):
                if cur == m["from"]:
                    back[n] = m["to"]
        pages = {p["title"]: p for p in q.get("pages", [])}
        for n in chunk:
            p = pages.get(back[n])
            if p and not p.get("missing") and is_football(p.get("description")):
                out[n] = (p["title"], p.get("pageimage"))
    # oldingi ishga tushirishda topilgan maqola nomlari (qidiruv barqaror bo'lishi uchun)
    cache_file = PHOTOS / "wiki_titles.json"
    known = {**(json.loads(cache_file.read_text(encoding="utf-8")) if cache_file.exists() else {}), **ALIASES}
    for n, alias in known.items():
        if n in names and n not in out:
            data = api(WP, {"action": "query", "titles": alias, "redirects": 1, "prop": "description|pageimages", "piprop": "name"})
            for p in data.get("query", {}).get("pages", []):
                if not p.get("missing") and is_football(p.get("description")):
                    out[n] = (p["title"], p.get("pageimage"))
    for n in names:
        if n in out:
            continue
        data = api(WP, {"action": "query", "generator": "search", "gsrsearch": f"{n} footballer", "gsrlimit": 3,
                        "prop": "description|pageimages", "piprop": "name"})
        pages = sorted(data.get("query", {}).get("pages", []), key=lambda p: p.get("index", 99))
        base = slug(n).split("-")[-1]
        for p in pages:
            if is_football(p.get("description")) and base in slug(p["title"]):
                out[n] = (p["title"], p.get("pageimage"))
                break
        time.sleep(0.4)
    old = json.loads(cache_file.read_text(encoding="utf-8")) if cache_file.exists() else {}
    cache_file.write_text(json.dumps({**old, **{n: t for n, (t, _) in out.items() if t != n}}, ensure_ascii=False, indent=1),
                          encoding="utf-8")
    return out


def commons_info(files: list[str]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for i in range(0, len(files), 40):
        chunk = files[i : i + 40]
        data = api(COMMONS, {"action": "query", "titles": "|".join("File:" + f for f in chunk), "prop": "imageinfo",
                             "iiprop": "url|extmetadata|mime", "iiurlwidth": 400})
        for p in data.get("query", {}).get("pages", []):
            if p.get("missing") or not p.get("imageinfo"):
                continue  # Commons'da yo'q: lokal (erkin bo'lmagan) fayl bo'lishi mumkin
            out[p["title"].removeprefix("File:").replace(" ", "_")] = p["imageinfo"][0]
    return out


def clean(text: str | None) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", text or "")).strip()


def square(img: Image.Image) -> Image.Image:
    img = img.convert("RGB")
    w, h = img.size
    side = min(w, h)
    left = (w - side) // 2
    top = int((h - side) * 0.12)  # portretda yuz odatda yuqorida
    return img.crop((left, top, left + side, top + side)).resize((SIZE, SIZE), Image.LANCZOS)


def main() -> None:
    force = "--force" in sys.argv
    PHOTOS.mkdir(parents=True, exist_ok=True)
    people: list[tuple[str, str]] = []
    for file in ("players.csv", "legends.csv"):
        with open(DATA / file, encoding="utf-8") as f:
            for r in csv.DictReader(f):
                if r["club"] != "ALS Academy":  # akademiya futbolchilari to'qima
                    people.append((r["name"], r["club"]))
    names = [n for n, _ in people]
    print(f"futbolchilar: {len(names)}")
    titles = resolve_titles(names)
    print(f"maqola topildi: {len(titles)}")
    files = sorted({img for _, img in titles.values() if img})
    info = commons_info(files)
    # asosiy rasm yo'q yoki Commons'da emas -> Wikidata P18
    need = [t for t, img in titles.values() if not img or img.replace(" ", "_") not in info]
    p18 = wikidata_images(need)
    info.update(commons_info(sorted(set(p18.values()))))
    titles = {n: (t, img if img and img.replace(" ", "_") in info else p18.get(t, img)) for n, (t, img) in titles.items()}

    credits: list[dict] = []
    skipped: dict[str, list[str]] = {"no_article": [], "no_image": [], "not_free": [], "error": []}
    for name in names:
        if name not in titles:
            skipped["no_article"].append(name)
            continue
        title, img = titles[name]
        meta = info.get((img or "").replace(" ", "_"))
        if not img or not meta:
            skipped["no_image"].append(name)
            continue
        em = meta.get("extmetadata", {})
        lic = clean(em.get("LicenseShortName", {}).get("value"))
        if not ALLOWED.match(lic):
            skipped["not_free"].append(f"{name} ({lic})")
            continue
        target = PHOTOS / f"{slug(name)}.jpg"
        if force or not target.exists():
            try:
                req = urllib.request.Request(meta["thumburl"], headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=30) as r:
                    raw = r.read(8_000_000)
                with Image.open(io.BytesIO(raw)) as im:
                    im.verify()
                with Image.open(io.BytesIO(raw)) as im:
                    square(im).save(target, "JPEG", quality=86)
                time.sleep(0.6)
            except Exception as e:  # noqa: BLE001
                skipped["error"].append(f"{name} ({e})")
                continue
        credits.append({
            "name": name,
            "file": target.name,
            "source": meta.get("descriptionurl", ""),
            "author": clean(em.get("Artist", {}).get("value"))[:200] or "unknown",
            "license": lic,
            "license_url": clean(em.get("LicenseUrl", {}).get("value")),
            "changes": "cropped to square, resized to 256px",
            "article": "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_")),
        })

    # tarmoq cheklovi tufayli bu safar topilmagan, lekin oldin olingan rasmlar: eski atributsiyani saqlaymiz
    old_file = PHOTOS / "ATTRIBUTION.csv"
    if old_file.exists():
        with open(old_file, encoding="utf-8") as f:
            old = {r["name"]: r for r in csv.DictReader(f)}
        have = {c["name"] for c in credits}
        for key in ("no_article", "no_image", "error"):
            keep = [n for n in skipped[key] if n.split(" (")[0] in old and n.split(" (")[0] not in have
                    and (PHOTOS / old[n.split(" (")[0]]["file"]).exists()]
            for n in keep:
                credits.append(old[n.split(" (")[0]])
                skipped[key].remove(n)
    credits.sort(key=lambda c: names.index(c["name"]) if c["name"] in names else 1_000_000)
    credits = [c for c in credits if c["name"] in names]
    with open(PHOTOS / "ATTRIBUTION.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(credits[0].keys()) if credits else ["name"])
        w.writeheader()
        w.writerows(credits)
    with open(PHOTOS / "missing_photos.json", "w", encoding="utf-8") as f:
        json.dump(skipped, f, ensure_ascii=False, indent=1)
    print(f"rasm olindi: {len(credits)} / {len(names)}")
    for k, v in skipped.items():
        print(f"  {k}: {len(v)}")


if __name__ == "__main__":
    main()
