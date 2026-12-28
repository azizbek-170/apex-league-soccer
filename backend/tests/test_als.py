import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import rules

ROOT = Path(__file__).resolve().parents[2]


# --- Qoidalar ---------------------------------------------------------------

@pytest.mark.parametrize("src,expected", [(60, 60), (65, 65), (70, 70), (71, 75), (80, 84), (86, 90)])
def test_als_base_rating(src, expected):
    assert rules.als_base_rating(src) == expected


def test_antony_example():
    # DLS 80 -> ALS 84; +3 -> 87; +10 -> 94
    base = rules.als_base_rating(80)
    assert base == 84
    assert rules.current_rating(base, 3) == 87
    assert rules.current_rating(base, 10) == 94


def test_max_upgrade_is_plus_10():
    assert rules.current_rating(70, 10) == 80
    assert rules.current_rating(90, 15) == 100


@pytest.mark.parametrize(
    "base,level,card",
    [
        (60, 0, "red"), (69, 0, "red"), (65, 5, "olive"), (70, 0, "olive"), (79, 0, "olive"),
        (80, 0, "bluegreen"), (75, 9, "bluegreen"), (70, 10, "bluegreen"),
        (80, 10, "black"), (84, 10, "black"), (90, 10, "black"),
        (90, 9, "bluegreen"), (91, 10, "bluegreen"),
    ],
)
def test_card_style(base, level, card):
    assert rules.card_style(base, level) == card


# Bu jadval frontend testida ham bor (mobile/scripts/rules-test.ts) - ikkalasi bir xil bo'lishi shart
STAT_CASES = [(100, 0, 100), (100, 10, 150), (99, 10, 149), (60, 10, 90), (77, 3, 89), (85, 7, 115), (91, 5, 114)]


@pytest.mark.parametrize("v,level,expected", STAT_CASES)
def test_stat_growth(v, level, expected):
    assert rules.grow_stat(v, level) == expected


def test_stats_never_exceed_150():
    assert all(rules.grow_stat(v, 10) <= 150 for v in range(1, 101))


def test_rules_json_shared_with_mobile():
    mobile = ROOT / "mobile" / "src" / "shared" / "als_rules.json"
    assert json.loads(mobile.read_text(encoding="utf-8")) == json.loads((ROOT / "backend" / "app" / "als_rules.json").read_text(encoding="utf-8"))


def _candidates():
    out, i = [], 1
    for positions in (("CF", "LW", "RW"), ("CM", "CAM", "CDM"), ("CB", "RB", "LB")):
        for j in range(10):
            out.append(rules.LegendCandidate(i, positions[j % 3], "icon" if j < 4 else "average"))
            i += 1
    return out


def test_legend_rotation_balance():
    cands = _candidates()
    by_id = {c.id: c for c in cands}
    prev = None
    for period in range(0, 80):
        ids = rules.pick_legends(period, cands)
        groups = [rules.position_group(by_id[i].position) for i in ids]
        assert groups == ["attacker", "midfielder", "defender"]
        assert sum(by_id[i].fame == "icon" for i in ids) == 1
        if prev is not None:
            assert not set(ids) & set(prev)
        prev = ids


def test_rotation_period_is_55_days():
    assert rules.rotation_period(rules.ROTATION_EPOCH) == 0
    assert rules.rotation_period(rules.ROTATION_EPOCH + timedelta(days=54, hours=23)) == 0
    assert rules.rotation_period(rules.ROTATION_EPOCH + timedelta(days=55)) == 1


def test_auto_lineup_fills_all_slots():
    players = [(i, pos, 60 + i) for i, pos in enumerate(["GK", "CB", "CB", "LB", "RB", "CM", "CM", "CDM", "LW", "RW", "CF", "CF"])]
    for f in rules.FORMATIONS:
        lineup = rules.auto_lineup(f, players)
        assert len(lineup) == 11 and None not in lineup and len(set(lineup)) == 11
        assert lineup[0] == 0  # GK slotida GK


# --- Haqiqiy baza --------------------------------------------------------------

def test_real_dataset_examples():
    import csv

    with open(ROOT / "backend" / "data" / "real" / "players.csv", encoding="utf-8") as f:
        rows = {r["name"]: r for r in csv.DictReader(f)}
    assert rules.als_base_rating(int(rows["Erling Haaland"]["source_rating"])) == 90
    assert rules.als_base_rating(int(rows["Kylian Mbappé"]["source_rating"])) == 90
    assert rules.als_base_rating(int(rows["Antony"]["source_rating"])) == 84
    with open(ROOT / "backend" / "data" / "real" / "legends.csv", encoding="utf-8") as f:
        legends = list(csv.DictReader(f))
    names = {r["name"] for r in legends}
    assert {"Kaká", "Zinedine Zidane", "Fabio Cannavaro", "Luís Figo", "Samuel Eto'o", "Lothar Matthäus"} <= names


def test_real_rotation_never_three_superstars():
    import csv

    with open(ROOT / "backend" / "data" / "real" / "legends.csv", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    cands = [rules.LegendCandidate(i, r["position"], r["fame"]) for i, r in enumerate(rows)]
    for period in range(100):
        ids = rules.pick_legends(period, cands)
        assert sum(rows[i]["fame"] == "icon" for i in ids) == 1


# --- API --------------------------------------------------------------------

@pytest.fixture()
def client(tmp_path, monkeypatch):
    from app import db, main

    monkeypatch.setattr(db, "DB_PATH", tmp_path / "test.sqlite3")
    with TestClient(main.app) as c:
        c.get("/me", headers=H)  # asosiy test profili oldindan yaratiladi
        yield c


H = {"X-Device-Id": "test-device-0001"}


def _sql(q):
    from app import db

    c = db.connect()
    c.execute(q)
    c.commit()
    c.close()


def test_health(client):
    r = client.get("/health").json()
    assert r["status"] == "ok" and r["players"] > 100


def test_profile_starter_squad(client):
    me = client.get("/me", headers=H).json()
    assert me["dollars"] == 3000 and me["diamonds"] == 20 and me["squad_size"] == 16 and me["ap"] == 0
    lineup = client.get("/squad/lineup", headers=H).json()
    assert lineup["formation"] == "4-3-3" and len(lineup["slots"]) == 11 and len(lineup["bench"]) == 5
    assert all(s["player"] for s in lineup["slots"])


def test_parallel_profile_creation(client):
    from concurrent.futures import ThreadPoolExecutor

    h = {"X-Device-Id": "parallel-device-1"}
    with ThreadPoolExecutor(8) as ex:
        codes = list(ex.map(lambda _: client.get("/squad", headers=h).status_code, range(8)))
    assert codes == [200] * 8
    assert client.get("/me", headers=h).json()["squad_size"] == 16


def test_lineup_swap_and_formation(client):
    lu = client.get("/squad/lineup", headers=H).json()
    slots = [s["player"]["owned_id"] for s in lu["slots"]]
    bench = lu["bench"][0]["owned_id"]
    slots[5] = bench
    r = client.put("/squad/lineup", headers=H, json={"formation": "4-4-2", "slots": slots})
    assert r.status_code == 200
    body = r.json()
    assert body["formation"] == "4-4-2" and body["slots"][5]["player"]["owned_id"] == bench
    gk_out = slots[:]
    gk_out[0], gk_out[1] = gk_out[1], gk_out[0]
    r = client.put("/squad/lineup", headers=H, json={"formation": "4-4-2", "slots": gk_out})
    assert r.status_code == 422 and r.json()["detail"] == "need_goalkeeper"
    hole = [None, *slots[1:]]
    assert client.put("/squad/lineup", headers=H, json={"formation": "4-4-2", "slots": hole}).json()["detail"] == "lineup_incomplete"
    dup = slots[:]
    dup[1] = dup[2]
    assert client.put("/squad/lineup", headers=H, json={"formation": "4-3-3", "slots": dup}).status_code == 422
    assert len(client.get("/matches/lineup", headers=H).json()) == 11


def test_upgrade_to_max_then_blocked(client):
    target = client.get("/squad", headers=H).json()[0]
    _sql("UPDATE profiles SET dollars = 999999")
    for _ in range(10):
        r = client.post(f"/squad/{target['owned_id']}/upgrade", headers=H)
        assert r.status_code == 200
    p = r.json()
    assert p["level"] == 10 and p["star"] and p["rating"] == target["base_rating"] + 10
    assert p["card"] != "black"  # boshlang'ich (60-67) futbolchi qora bo'lmaydi, faqat ★
    assert max(p["stats"].values()) <= 150
    assert client.post(f"/squad/{target['owned_id']}/upgrade", headers=H).status_code == 409


def test_upgrade_with_diamonds(client):
    target = client.get("/squad", headers=H).json()[-1]
    r = client.post(f"/squad/{target['owned_id']}/upgrade", headers=H, params={"currency": "diamonds"})
    assert r.status_code == 200
    assert client.get("/me", headers=H).json()["diamonds"] == 20 - target["upgrade_cost_diamonds"]


def test_legends_and_signing(client):
    rot = client.get("/legends/current").json()
    assert len(rot["legends"]) == 3
    assert sum(lg["fame"] == "icon" for lg in rot["legends"]) == 1
    assert all(lg["base_rating"] >= 80 for lg in rot["legends"])
    client.get("/me", headers={"X-Device-Id": "rich-device-01"})
    _sql("UPDATE profiles SET dollars = 99999 WHERE device_id = 'rich-device-01'")
    hr = {"X-Device-Id": "rich-device-01"}
    assert client.post("/squad/sign", headers=hr, json={"player_id": rot["legends"][0]["id"]}).status_code == 200
    future = (datetime.now(timezone.utc) + timedelta(days=55)).isoformat()
    nxt = client.get("/legends/current", params={"at": future}).json()
    other = [lg["id"] for lg in nxt["legends"] if lg["id"] not in {x["id"] for x in rot["legends"]}][0]
    assert client.post("/squad/sign", headers=hr, json={"player_id": other}).status_code == 409


def test_market_has_five_balanced_players(client):
    m = client.get("/market", headers=H).json()
    assert len(m["slots"]) == 5
    lines = [rules.line_of(s["player"]["position"]) for s in m["slots"]]
    assert sorted(lines) == sorted(["ATT", "MID", "MID", "DEF", "GK"])
    ratings = [s["player"]["base_rating"] for s in m["slots"]]
    assert len({r // 10 for r in ratings}) >= 2  # reytinglar har xil darajada
    # bozordan tashqaridagi oddiy futbolchini sotib bo'lmaydi
    outside = [p for p in client.get("/players", params={"limit": 400}).json()
               if p["id"] not in {s["player"]["id"] for s in m["slots"]}][0]
    assert client.post(f"/market/buy/{outside['id']}", headers=H).status_code == 409
    assert client.post("/squad/sign", headers=H, json={"player_id": outside["id"]}).status_code == 409


def test_market_buy_and_refresh_after_match(client):
    _sql("UPDATE profiles SET dollars = 999999")
    m = client.get("/market", headers=H).json()
    pid = m["slots"][0]["player"]["id"]
    r = client.post(f"/market/buy/{pid}", headers=H)
    assert r.status_code == 200 and r.json()["id"] == pid
    assert client.post(f"/market/buy/{pid}", headers=H).status_code == 409
    client.post("/matches", headers=H, json={"goals_for": 1, "goals_against": 1})
    m2 = client.get("/market", headers=H).json()
    assert m2["seq"] == m["seq"] + 1 and len(m2["slots"]) == 5
    assert pid not in {s["player"]["id"] for s in m2["slots"]}


def test_not_enough_dollars(client):
    _sql("UPDATE profiles SET dollars = 0")
    m = client.get("/market", headers=H).json()
    assert client.post(f"/market/buy/{m['slots'][0]['player']['id']}", headers=H).status_code == 402


def test_scouts_and_agents(client):
    packs = client.get("/packs").json()
    assert {p["tier"] for p in packs["scouts"]} == {"common", "rare", "legendary"}
    _sql("UPDATE profiles SET dollars = 100000, diamonds = 500")
    r = client.post("/scouts/rare", headers=H, params={"group": "goalkeeper"})
    assert r.status_code == 200
    p = r.json()
    assert p["position"] == "GK" and 72 <= p["base_rating"] <= 82 and not p["is_legend"]
    a = client.post("/agents/legendary", headers=H).json()
    assert 84 <= a["base_rating"] <= 90
    me = client.get("/me", headers=H).json()
    assert me["dollars"] == 100000 - 5000 and me["diamonds"] == 500 - 80 and me["squad_size"] == 18
    _sql("UPDATE profiles SET diamonds = 0")
    assert client.post("/agents/common", headers=H).status_code == 402


def test_release_refunds_paid_price_only(client):
    sq = client.get("/squad", headers=H).json()
    _sql("UPDATE profiles SET dollars = 100000")
    bought = client.post("/scouts/common", headers=H).json()
    before = client.get("/me", headers=H).json()["dollars"]
    after = client.delete(f"/squad/{sq[-1]['owned_id']}", headers=H).json()["dollars"]  # bepul boshlang'ich
    assert after == before
    after2 = client.delete(f"/squad/{bought['owned_id']}", headers=H).json()["dollars"]
    assert after2 == after + bought["price"] * 25 // 100


def test_release_starter_keeps_rest_of_lineup(client):
    lu = client.get("/squad/lineup", headers=H).json()
    slots = [s["player"]["owned_id"] for s in lu["slots"]]
    slots[1:] = slots[1:][::-1]  # ataylab g'alati, qo'lda tuzilgan tarkib
    assert client.put("/squad/lineup", headers=H, json={"formation": "4-3-3", "slots": slots}).status_code == 200
    assert client.delete(f"/squad/{slots[5]}", headers=H).status_code == 200
    after = [s["player"]["owned_id"] for s in client.get("/squad/lineup", headers=H).json()["slots"]]
    assert [a for i, a in enumerate(after) if i != 5] == [s for i, s in enumerate(slots) if i != 5]
    assert after[5] not in slots


@pytest.mark.parametrize("name,code,detail", [
    ("Arsenal", 409, "name_taken"), (" real  MADRID ", 409, "name_taken"), ("    ", 422, "invalid_name"),
])
def test_team_name_rejected(client, name, code, detail):
    r = client.patch("/me", headers=H, json={"team_name": name})
    assert r.status_code == code and r.json()["detail"] == detail
    assert client.get("/me", headers=H).json()["team_name"] == "ALS United"


def test_match_key_is_idempotent(client):
    body = {"goals_for": 2, "goals_against": 1, "mode": "league", "match_key": "match-key-0001"}
    first = client.post("/matches", headers=H, json=body).json()
    assert client.post("/matches", headers=H, json=body).json() == first
    assert client.get("/league", headers=H).json()["round"] == 1
    assert client.get("/me", headers=H).json()["dollars"] == first["balance_dollars"]
    from concurrent.futures import ThreadPoolExecutor
    body["match_key"] = "match-key-0002"
    with ThreadPoolExecutor(6) as ex:
        out = list(ex.map(lambda _: client.post("/matches", headers=H, json=body).json(), range(6)))
    assert all(o == out[0] for o in out) and client.get("/league", headers=H).json()["round"] == 2


def test_opponent_never_shares_players_and_varies_formation(client):
    _sql("UPDATE profiles SET dollars = 999999")
    for _ in range(12):
        client.post("/scouts/common", headers=H)
    mine = {p["id"] for p in client.get("/squad", headers=H).json()}
    seen = set()
    for seed in range(40):
        o = client.get("/matches/opponent", headers=H, params={"seed": seed}).json()
        ids = [p["id"] for p in o["players"]]
        assert len(set(ids)) == 11 and not mine & set(ids) and o["players"][0]["position"] == "GK"
        seen.add(o["formation"])
    assert len(seen) >= 2


def test_quick_match_reward(client):
    r = client.post("/matches", headers=H, json={"goals_for": 3, "goals_against": 1}).json()
    assert r["outcome"] == "win" and r["dollars"] == 660 and r["balance_dollars"] == 3660
    assert r["ap"] == 100 and r["diamonds"] == 0 and r["points"] == 0
    opp = client.get("/matches/opponent", headers=H).json()
    assert len(opp["players"]) == 11 and opp["players"][0]["position"] == "GK"


def test_league_full_season_champion_gets_diamonds(client):
    lg = client.get("/league", headers=H).json()
    assert lg["round"] == 0 and len(lg["table"]) == 8 and lg["next_opponent"]
    last = None
    for _ in range(lg["rounds"]):
        opp = client.get("/matches/opponent", headers=H, params={"mode": "league"}).json()
        assert len(opp["players"]) == 11
        last = client.post("/matches", headers=H, json={"goals_for": 2, "goals_against": 0, "mode": "league"}).json()
        assert last["points"] == 3
    lg = client.get("/league", headers=H).json()
    assert lg["finished"] and sum(r["played"] for r in lg["table"]) == 8 * 14
    user = next(r for r in lg["table"] if r["is_user"])
    assert user["points"] == 42 and lg["table"][0]["is_user"]
    assert last["champion"] and last["diamonds"] == rules.ECON["league_place_reward"]["1"]["diamonds"]
    assert client.post("/matches", headers=H, json={"goals_for": 1, "goals_against": 0, "mode": "league"}).status_code == 409
    assert client.post("/league/new-season", headers=H).json()["season"] == 2


def test_ap_path_claim_and_legend_tier(client):
    for _ in range(2):
        client.post("/matches", headers=H, json={"goals_for": 1, "goals_against": 0})
    s = client.get("/ap", headers=H).json()
    assert s["ap"] == 200 and s["tiers"][0]["unlocked"] and not s["tiers"][1]["unlocked"]
    assert client.post("/ap/claim/1", headers=H).status_code == 200
    assert client.post("/ap/claim/1", headers=H).status_code == 409
    assert client.post("/ap/claim/2", headers=H).status_code == 409
    top = s["tiers"][-1]
    assert top["legend"] == "icon" and top["legend_player"]["fame"] == "icon"
    _sql("UPDATE profiles SET ap = 4000")
    n = client.get("/me", headers=H).json()["squad_size"]
    assert client.post("/ap/claim/20", headers=H).status_code == 200
    assert client.get("/me", headers=H).json()["squad_size"] == n + 1


def test_ap_resets_each_55_day_period(client):
    client.post("/matches", headers=H, json={"goals_for": 1, "goals_against": 0})
    _sql("UPDATE profiles SET ap_period = ap_period - 1")
    assert client.get("/me", headers=H).json()["ap"] == 0


def test_all_legends_80_plus():
    import csv
    for ds in ("real", "fictional"):
        rows = list(csv.DictReader(open(ROOT / "backend" / "data" / ds / "legends.csv", encoding="utf-8")))
        assert all(rules.als_base_rating(int(r["source_rating"])) >= 80 for r in rows), ds


def test_real_dataset_covers_top5_and_turkey():
    import csv
    rows = list(csv.DictReader(open(ROOT / "backend" / "data" / "real" / "players.csv", encoding="utf-8")))
    clubs = {r["club"] for r in rows}
    for club in ("Galatasaray", "Fenerbahçe", "Beşiktaş", "Trabzonspor", "Arsenal", "Real Madrid", "Inter",
                 "Bayern München", "Paris SG"):
        assert club in clubs
    real = [r for r in rows if r["club"] != "ALS Academy"]
    assert len(real) >= 200
    assert sum(1 for r in real if int(r["source_rating"]) <= 75) >= 40  # o'rtamiyona va rotatsiya


# --- Game Studios balans ko'rigi topilmalari bo'yicha testlar --------------------

def test_goal_reward_cap_keeps_win_above_draw():
    from app.rules import ECON
    mr, cap = ECON["match_reward"], ECON["goal_reward_cap"]
    big_draw = mr["draw"] + mr["per_goal"] * min(10, cap)
    small_win = mr["win"] + mr["per_goal"] * 1
    assert small_win > big_draw


def test_legends_never_cheaper_than_ordinary():
    for base in range(60, 95):
        ordinary = rules.sign_price(base)
        assert rules.sign_price(base, True, "icon") >= ordinary
        assert rules.sign_price(base, True, "average") >= ordinary


def test_quick_match_daily_cap(client):
    h = {"X-Device-Id": "cap-test-device-0001"}
    rewards = [client.post("/matches", headers=h, json={"goals_for": 1, "goals_against": 0}).json()
               for _ in range(12)]
    assert rewards[0]["ap"] == 100 and rewards[9]["ap"] == 100
    assert rewards[10]["ap"] == 30 and rewards[10]["dollars"] == rules.ECON["match_reward"]["loss"]


def test_each_legend_group_has_enough_icons_and_averages():
    import csv
    from pathlib import Path
    for ds in ("real", "fictional"):
        rows = list(csv.DictReader(open(Path(__file__).parents[1] / "data" / ds / "legends.csv", encoding="utf-8")))
        for group, positions in rules.POSITION_GROUPS.items():
            g = [r for r in rows if r["position"] in positions]
            assert sum(r["fame"] == "icon" for r in g) >= 2, (ds, group)
            assert sum(r["fame"] == "average" for r in g) >= 2, (ds, group)


def test_photos_are_linked_by_name_or_id(client, tmp_path, monkeypatch):
    from app import db

    photos = tmp_path / "photos"
    photos.mkdir()
    monkeypatch.setattr(db, "PHOTOS_DIR", photos)
    (photos / "erling-haaland.png").write_bytes(b"\x89PNG fake")
    (photos / "kylian-mbappe.JPG").write_bytes(b"jpg")  # urg'u va katta harf
    (photos / "empty.png").write_bytes(b"")  # bo'sh fayl e'tiborga olinmaydi
    pid = client.get("/players", params={"q": "Antony"}).json()[0]["id"]
    (photos / f"{pid}.webp").write_bytes(b"webp")
    st = client.post("/photos-status/rescan").json()
    assert st["with_photo"] == 3 and st["without_photo"] == st["players"] - 3
    assert all(m["file"].endswith(".jpg") for m in st["missing"])
    by_name = {p["name"]: p for p in client.get("/players", params={"limit": 400}).json()}
    assert by_name["Erling Haaland"]["photo_url"] == "/photos/erling-haaland.png"
    assert by_name["Kylian Mbappé"]["photo_url"] == "/photos/kylian-mbappe.JPG"
    assert by_name["Antony"]["photo_url"] == f"/photos/{pid}.webp"
    # rasmsiz futbolchi null qaytaradi -> ilova sprite ko'rsatadi
    assert any(p["photo_url"] is None for p in by_name.values())


def test_real_dataset_all_real_with_free_photos():
    import csv
    import os
    from app import db

    names = [r["name"] for f in ("players.csv", "legends.csv")
             for r in csv.DictReader(open(ROOT / "backend" / "data" / "real" / f, encoding="utf-8"))]
    assert not any("ALS Academy" in r["club"] for r in csv.DictReader(
        open(ROOT / "backend" / "data" / "real" / "players.csv", encoding="utf-8")))
    credits = {r["name"]: r for r in csv.DictReader(open(db.PHOTOS_DIR / "ATTRIBUTION.csv", encoding="utf-8"))}
    for n in names:
        assert n in credits, n
        assert os.path.exists(db.PHOTOS_DIR / f"{db.photo_slug(n)}.jpg"), n
        assert "NC" not in credits[n]["license"] and "ND" not in credits[n]["license"], n


def test_leagues_selectable_with_real_clubs(client):
    from app import main

    opts = client.get("/leagues").json()
    assert {o["id"] for o in opts} == {"premier_league", "la_liga", "serie_a", "bundesliga", "ligue_1", "super_lig"}
    clubs = {p["club"] for p in client.get("/players", params={"limit": 400}).json()}
    for o in opts:
        assert len(o["teams"]) == 7
        assert sum(t in clubs for t in o["teams"]) >= 6, o["id"]  # raqiblar o'z futbolchilari bilan
    assert client.post("/league/select", headers=H, json={"league_id": "nope"}).status_code == 422
    lg = client.post("/league/select", headers=H, json={"league_id": "la_liga"}).json()
    assert lg["league_id"] == "la_liga" and lg["round"] == 0
    assert {r["team"] for r in lg["table"]} - {"ALS United"} == {t for t, _ in main.LEAGUES["la_liga"]["teams"]}
    opp = client.get("/matches/opponent", headers=H, params={"mode": "league"}).json()
    assert opp["name"] in {t for t, _ in main.LEAGUES["la_liga"]["teams"]}
    assert any(p["club"] == opp["name"] for p in opp["players"])
    assert client.get("/me", headers=H).json()["league_id"] == "la_liga"


def test_selected_league_season_rewards(client):
    client.post("/league/select", headers=H, json={"league_id": "super_lig"})
    seq = client.get("/market", headers=H).json()["seq"]
    total_ap = 0
    last = None
    for _ in range(14):
        last = client.post("/matches", headers=H, json={"goals_for": 3, "goals_against": 0, "mode": "league"}).json()
        assert last["points"] == 3 and last["dollars"] >= 600
        total_ap += last["ap"]
    assert last["champion"] and last["diamonds"] == rules.ECON["league_place_reward"]["1"]["diamonds"]
    assert client.get("/market", headers=H).json()["seq"] == seq + 14
    assert client.get("/ap", headers=H).json()["ap"] == total_ap
    lg = client.get("/league", headers=H).json()
    assert lg["league_id"] == "super_lig" and lg["table"][0]["is_user"] and lg["table"][0]["points"] == 42


@pytest.fixture(autouse=True)
def _fast_matches(monkeypatch):
    monkeypatch.setitem(rules.ECON, "min_match_seconds", 0)


def test_league_fixtures_show_results_and_both_legs(client):
    lg = client.get("/league", headers=H).json()
    assert lg["rounds"] == 14 and len(lg["fixtures"]) == 56 and all(f["hg"] is None for f in lg["fixtures"])
    me = next(r["team"] for r in lg["table"] if r["is_user"])
    mine = [f for f in lg["fixtures"] if me in (f["home"], f["away"])]
    assert sum(f["home"] == me for f in mine) == 7
    pairs = [(f["home"], f["away"]) for f in lg["fixtures"]]
    assert len(set(pairs)) == 56  # har juftlik uyda va mehmonda bir martadan
    for _ in range(2):  # 2-turda mehmonmiz: hisob to'g'ri tomonga yozilsin
        client.post("/matches", headers=H, json={"goals_for": 3, "goals_against": 1, "mode": "league"})
    client.patch("/me", headers=H, json={"team_name": "Yangi Nom"})
    lg = client.get("/league", headers=H).json()
    r2 = next(f for f in lg["fixtures"] if f["round"] == 1 and "Yangi Nom" in (f["home"], f["away"]))
    assert (r2["hg"], r2["ag"]) == ((3, 1) if r2["home"] == "Yangi Nom" else (1, 3))
    assert next(r for r in lg["table"] if r["is_user"])["gf"] == 6


def test_cup_win_all_rounds(client):
    cup = client.get("/cup", headers=H).json()
    assert cup["rounds"] == 4 and len(cup["fixtures"]) == 8 and cup["next_opponent"]
    for i in range(4):
        opp = client.get("/matches/opponent", headers=H, params={"mode": "cup"}).json()
        assert len(opp["players"]) == 11
        assert opp["name"] == client.get("/cup", headers=H).json()["next_opponent"]
        r = client.post("/matches", headers=H, json={"goals_for": 2, "goals_against": 0, "mode": "cup"}).json()
        assert r["advanced"] and r["champion"] == (i == 3)
    assert r["diamonds"] == rules.ECON["cup_champion_reward"]["diamonds"]
    cup = client.get("/cup", headers=H).json()
    assert cup["finished"] and cup["champion"] and [sum(f["round"] == i for f in cup["fixtures"]) for i in range(4)] == [8, 4, 2, 1]
    assert client.post("/matches", headers=H, json={"goals_for": 1, "goals_against": 0, "mode": "cup"}).status_code == 409
    assert client.post("/cup/new", headers=H).json()["season"] == 2


def test_cup_loss_and_draw(client):
    r = client.post("/matches", headers=H, json={"goals_for": 1, "goals_against": 1, "mode": "cup"}).json()
    assert r["pens"] and r["pens"][0] != r["pens"][1] and r["advanced"] == (r["pens"][0] > r["pens"][1])
    if r["advanced"]:
        r = client.post("/matches", headers=H, json={"goals_for": 0, "goals_against": 1, "mode": "cup"}).json()
    assert not r["advanced"] and not r["champion"]
    cup = client.get("/cup", headers=H).json()
    assert cup["finished"] and not cup["champion"] and cup["winner"]


def test_cup_played_shootout_counts(client):
    r = client.post("/matches", headers=H, json={"goals_for": 1, "goals_against": 1, "mode": "cup", "pens": [5, 4]}).json()
    assert r["pens"] == [5, 4] and r["advanced"]
    # mumkin bo'lmagan hisob qabul qilinmaydi: server o'zi hisoblaydi
    r = client.post("/matches", headers=H, json={"goals_for": 0, "goals_against": 0, "mode": "cup", "pens": [9, 2]}).json()
    assert r["pens"] != [9, 2] and r["pens"][0] != r["pens"][1]


def test_played_shootout_loss(client):
    r = client.post("/matches", headers=H, json={"goals_for": 2, "goals_against": 2, "mode": "cup", "pens": [2, 4]}).json()
    assert r["pens"] == [2, 4] and not r["advanced"]


def test_pens_are_valid():
    import random

    from app import main

    for i in range(500):
        a, b = main.sim_pens(random.Random(i))
        assert a != b and (max(a, b) <= 5 or abs(a - b) == 1)


def test_search_and_direct_buy(client):
    ps = client.get("/transfers", headers=H, params={"sort": "cheap"}).json()
    p = next(x for x in ps if not x["owned"])
    assert p["direct_price"] > p["price"]
    found = client.get("/transfers", headers=H, params={"q": p["name"].upper()}).json()
    assert p["id"] in {x["id"] for x in found}
    before = client.get("/me", headers=H).json()["dollars"]
    assert client.post(f"/transfers/{p['id']}", headers=H).status_code == 200
    assert client.get("/me", headers=H).json()["dollars"] == before - p["direct_price"]
    assert client.post(f"/transfers/{p['id']}", headers=H).status_code == 409
    assert client.get("/me", headers=H).json()["dollars"] == before - p["direct_price"]


def test_backup_code_moves_profile_once(client):
    client.patch("/me", headers=H, json={"team_name": "Kochma"})
    mine = client.get("/me", headers=H).json()["id"]
    code = client.post("/me/backup-code", headers=H).json()["code"]
    new = {"X-Device-Id": "new-phone-12345"}
    assert client.post("/me/restore", headers=new, json={"code": "AAAA-BBBB-CCCC"}).status_code == 404
    got = client.post("/me/restore", headers=new, json={"code": code.lower().replace("-", " ")}).json()
    assert got["id"] == mine and got["team_name"] == "Kochma"
    assert client.get("/me", headers=new).json()["id"] == mine
    assert client.get("/me", headers=H).json()["id"] != mine  # eski telefonda yangi profil
    assert client.post("/me/restore", headers=H, json={"code": code}).status_code == 404


def test_too_fast_win_rejected(client, monkeypatch):
    from app import main

    monkeypatch.setitem(rules.ECON, "min_match_seconds", 90)
    win = {"goals_for": 2, "goals_against": 0, "mode": "quick"}
    client.get("/matches/opponent", headers=H)
    assert client.post("/matches", headers=H, json=win).json()["detail"] == "match_too_short"
    assert client.post("/matches", headers=H, json={**win, "goals_for": 16}).status_code == 422
    real = main.time.time
    monkeypatch.setattr(main.time, "time", lambda: real() + 100)
    assert client.post("/matches", headers=H, json=win).status_code == 200
    assert client.post("/matches", headers=H, json=win).status_code == 409  # yangi o'yinsiz ikkinchi natija
    assert client.post("/matches", headers=H, json={"goals_for": 0, "goals_against": 3}).status_code == 200
