"""ALS futbolchi sprite-sheet generatori (lokal, bepul, API kalitsiz).

Pillow bilan skelet asosida piksel-uslubdagi kadrlarni chizadi:
  * player_moves_home.png  - 64x64 kadrlar: idle, walk, sprint, dribble, shoot, tackle
  * celebrations_home.png  - 96x96 kadrlar: knee_slide, jump, arms_wide, team, corner_flag, backflip
Keyin sprite-gen `recolor` bilan away (to'q sariq) va legend (qora-oltin) ranglari pishiriladi.

Ishlatish (ALS papkasida):
    external\\sprite-gen\\.venv\\Scripts\\python tools\\sprites\\make_sprites.py
"""

from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "mobile" / "assets" / "sprites"
SPRITE_GEN = ROOT / "external" / "sprite-gen" / ".venv" / "Scripts" / "sprite-gen.exe"

# Aniq palitra (anti-aliasing yo'q) - recolor exact-match bilan ishlaydi
SKIN = (233, 190, 150, 255)
HAIR = (40, 28, 20, 255)
KIT = (47, 123, 255, 255)        # #2f7bff
KIT_DARK = (24, 72, 170, 255)    # #1848aa
SHORTS = (240, 244, 255, 255)    # #f0f4ff
SOCKS = (47, 123, 255, 255)
BOOTS = (20, 20, 24, 255)
BALL = (255, 255, 255, 255)
BALL_DARK = (30, 30, 30, 255)
FLAG_POLE = (220, 220, 220, 255)
FLAG = (255, 214, 64, 255)
OUTLINE = (12, 16, 32, 255)

VARIANTS = {
    "away": {"#2f7bff": "#ff6b3d", "#1848aa": "#b8401c", "#f0f4ff": "#1d2440"},
    "legend": {"#2f7bff": "#151515", "#1848aa": "#ffc94a", "#f0f4ff": "#2a2a2a"},
}


def hexc(c):
    return "#%02x%02x%02x" % c[:3]


class Pose:
    """Barcha burchaklar gradusda, 0 = pastga, musbat = oldinga (o'ngga)."""

    def __init__(self, **kw):
        self.lean = 0.0          # tana oldinga egilishi
        self.thigh_f = 0.0       # oldingi son
        self.shin_f = 0.0        # oldingi boldir (songa nisbatan)
        self.thigh_b = 0.0
        self.shin_b = 0.0
        self.arm_f = 0.0
        self.fore_f = 0.0
        self.arm_b = 0.0
        self.fore_b = 0.0
        self.dy = 0.0            # vertikal siljish (piksel, musbat = yuqoriga)
        self.dx = 0.0
        self.rot = 0.0           # butun figurani aylantirish
        self.scale = 1.0
        self.__dict__.update(kw)


def rot(p, c, deg):
    a = math.radians(deg)
    x, y = p[0] - c[0], p[1] - c[1]
    return (c[0] + x * math.cos(a) - y * math.sin(a), c[1] + x * math.sin(a) + y * math.cos(a))


def seg(origin, length, deg):
    a = math.radians(deg)
    return (origin[0] + math.sin(a) * length, origin[1] + math.cos(a) * length)


def limb(d, pts, color, w):
    for a, b in zip(pts, pts[1:]):
        d.line([a, b], fill=color, width=w)
    for p in pts:
        r = w / 2
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=color)


def draw_player(d: ImageDraw.ImageDraw, cx: float, ground: float, pose: Pose, s: float = 1.0):
    s *= pose.scale
    hip = (cx + pose.dx, ground - 22 * s - pose.dy)
    center = (hip[0], hip[1] - 6 * s)

    def R(p):
        return rot(p, center, pose.rot) if pose.rot else p

    neck =(hip[0] + 15 * s * math.sin(math.radians(pose.lean)), hip[1] - 15 * s * math.cos(math.radians(pose.lean)))
    head = (neck[0] + 4 * s * math.sin(math.radians(pose.lean)), neck[1] - 6 * s)
    shoulder = (neck[0], neck[1] + 2 * s)

    def leg(thigh, shin, sock_color):
        knee = seg(hip, 11 * s, thigh)
        foot = seg(knee, 11 * s, thigh - shin)
        limb(d, [R(hip), R(knee)], SHORTS, max(3, int(5 * s)))
        limb(d, [R(knee), R(foot)], sock_color, max(2, int(4 * s)))
        limb(d, [R(foot), R((foot[0] + 3 * s, foot[1]))], BOOTS, max(2, int(4 * s)))
        return foot

    def arm(upper, fore):
        elbow = seg(shoulder, 9 * s, upper)
        hand = seg(elbow, 8 * s, upper + fore)
        limb(d, [R(shoulder), R(elbow)], KIT_DARK, max(2, int(4 * s)))
        limb(d, [R(elbow), R(hand)], SKIN, max(2, int(3 * s)))

    # orqa oyoq-qo'l (to'qroq), tana, old oyoq-qo'l
    arm(pose.arm_b, pose.fore_b)
    foot_b = leg(pose.thigh_b, pose.shin_b, KIT_DARK)
    limb(d, [R(hip), R(neck)], KIT, max(4, int(9 * s)))
    foot_f = leg(pose.thigh_f, pose.shin_f, SOCKS)
    hr = 5 * s
    h = R(head)
    d.ellipse([h[0] - hr, h[1] - hr, h[0] + hr, h[1] + hr], fill=SKIN)
    d.pieslice([h[0] - hr, h[1] - hr, h[0] + hr, h[1] + hr], 180, 360, fill=HAIR)
    d.point((h[0] + 2 * s, h[1] - 0.5 * s), fill=OUTLINE)
    arm(pose.arm_f, pose.fore_f)
    return R(foot_f), R(foot_b)


def ball(d, x, y, r=3):
    d.ellipse([x - r, y - r, x + r, y + r], fill=BALL)
    d.rectangle([x - 1, y - 1, x, y], fill=BALL_DARK)


def shadow(d, cx, ground, w=12):
    d.ellipse([cx - w, ground - 2, cx + w, ground + 2], fill=(0, 0, 0, 70))


# --- Harakatlar (64x64) -------------------------------------------------------

def run_pose(t, amp_leg, amp_arm, lean, knee, bob):
    ph = math.sin(t * 2 * math.pi)
    return Pose(
        lean=lean,
        thigh_f=amp_leg * ph, shin_f=knee * max(0, -ph) + 8,
        thigh_b=-amp_leg * ph, shin_b=knee * max(0, ph) + 8,
        arm_f=-amp_arm * ph, fore_f=40, arm_b=amp_arm * ph, fore_b=40,
        dy=bob * abs(math.cos(t * 2 * math.pi)),
    )


def moves():
    anims = {}
    def idle(i, n, d):
        shadow(d, 32, 58)
        draw_player(d, 32, 58, Pose(thigh_f=6, thigh_b=-6, arm_f=10, arm_b=-10, fore_f=10, fore_b=10, dy=1 if i % 2 else 0))
    def walk(i, n, d):
        shadow(d, 32, 58)
        draw_player(d, 32, 58, run_pose(i / n, 25, 20, 3, 25, 1))
    def sprint(i, n, d):
        shadow(d, 32, 58)
        draw_player(d, 32, 58, run_pose(i / n, 45, 55, 16, 70, 2))
    def dribble(i, n, d):
        shadow(d, 32, 58)
        draw_player(d, 30, 58, run_pose(i / n, 32, 30, 10, 45, 1))
        ball(d, 44 + 3 * math.sin(i / n * 2 * math.pi), 55)
    def shoot(i, n, d):
        shadow(d, 32, 58)
        swing = [-20, -55, -70, 10, 75, 60][i]
        draw_player(d, 30, 58, Pose(lean=-6 if i < 3 else 8, thigh_f=swing, shin_f=60 if i < 3 else 5,
                                    thigh_b=-8, shin_b=10, arm_f=-60, fore_f=30, arm_b=70, fore_b=20))
        bx = 42 if i < 4 else 42 + (i - 3) * 9
        ball(d, bx, 55 - (0 if i < 4 else (i - 3) * 6))
    def tackle(i, n, d):
        shadow(d, 32, 58, 16)
        k = i / (n - 1)
        draw_player(d, 22 + 14 * k, 58, Pose(rot=-70 * min(1, k * 1.6), lean=-10, thigh_f=85, shin_f=0,
                                            thigh_b=20, shin_b=70, arm_f=-120, fore_f=10, arm_b=60, fore_b=20,
                                            dy=-4 * min(1, k * 1.6)))
        if i < 4:
            ball(d, 50, 55)
        else:
            ball(d, 54 + (i - 3) * 2, 52)
    return [("idle", 4, 6, idle), ("walk", 6, 10, walk), ("sprint", 6, 14, sprint),
            ("dribble", 6, 12, dribble), ("shoot", 6, 12, shoot), ("tackle", 6, 12, tackle)]


# --- Gol nishonlash (96x96) ---------------------------------------------------

def celebrations():
    G = 88
    def knee_slide(i, n, d):
        x = 20 + i * 7
        shadow(d, x, G, 18)
        draw_player(d, x, G, Pose(thigh_f=10, shin_f=-100, thigh_b=-10, shin_b=-100, lean=-25,
                                  arm_f=-150, fore_f=0, arm_b=150, fore_b=0, dy=-12), 1.4)
    def jump(i, n, d):
        h = math.sin(i / (n - 1) * math.pi) * 26
        shadow(d, 48, G, 18 - h / 3)
        draw_player(d, 48, G, Pose(thigh_f=40 * (h > 8), shin_f=80 * (h > 8), thigh_b=-30 * (h > 8), shin_b=70 * (h > 8),
                                   arm_f=-170, fore_f=0, arm_b=170, fore_b=0, dy=h), 1.4)
    def arms_wide(i, n, d):
        shadow(d, 48, G, 18)
        p = run_pose(i / n, 35, 0, 8, 50, 2)
        p.arm_f, p.fore_f, p.arm_b, p.fore_b = -95, 0, 95, 0
        p.rot = 10 * math.sin(i / n * 2 * math.pi)
        draw_player(d, 48, G, p, 1.4)
    def team(i, n, d):
        for k, x in enumerate((26, 48, 70)):
            h = abs(math.sin((i / n + k * 0.33) * math.pi)) * 14
            shadow(d, x, G, 12)
            draw_player(d, x, G, Pose(arm_f=-160 if k != 1 else -120, fore_f=0, arm_b=160 if k != 1 else 120, fore_b=0,
                                      thigh_f=10, thigh_b=-10, dy=h), 1.05)
    def corner_flag(i, n, d):
        # bayroq
        d.line([(76, G), (76, G - 46)], fill=FLAG_POLE, width=2)
        wave = 3 * math.sin(i / n * 2 * math.pi)
        d.polygon([(77, G - 46), (92, G - 41 + wave), (77, G - 36)], fill=FLAG)
        shadow(d, 50, G, 16)
        punch = i % 4 < 2
        draw_player(d, 50, G, Pose(thigh_f=-10 if punch else 20, shin_f=10, thigh_b=10 if punch else -20, shin_b=10,
                                   arm_f=-170 if punch else -60, fore_f=0 if punch else 60, arm_b=40, fore_b=60,
                                   dy=4 if punch else 0), 1.4)
    def backflip(i, n, d):
        k = i / (n - 1)
        h = math.sin(k * math.pi) * 24
        shadow(d, 48, G, 16 - h / 3)
        draw_player(d, 48, G, Pose(rot=-360 * k, thigh_f=60, shin_f=90, thigh_b=50, shin_b=90,
                                   arm_f=-30, fore_f=60, arm_b=30, fore_b=60, dy=h), 1.3)
    return [("knee_slide", 8, 10, knee_slide), ("jump", 8, 10, jump), ("arms_wide", 8, 12, arms_wide),
            ("team", 8, 10, team), ("corner_flag", 8, 8, corner_flag), ("backflip", 8, 12, backflip)]


def build(name, frame, anims):
    cols = max(a[1] for a in anims)
    sheet = Image.new("RGBA", (frame * cols, frame * len(anims)), (0, 0, 0, 0))
    manifest = {"frame": {"w": frame, "h": frame}, "cols": cols, "anims": {}}
    for row, (anim, n, fps, fn) in enumerate(anims):
        for i in range(n):
            img = Image.new("RGBA", (frame, frame), (0, 0, 0, 0))
            fn(i, n, ImageDraw.Draw(img))
            sheet.paste(img, (i * frame, row * frame), img)
        manifest["anims"][anim] = {"row": row, "frames": n, "fps": fps, "loop": anim not in ("shoot", "tackle")}
    OUT.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT / f"{name}_home.png")
    return manifest


def main():
    manifests = {
        "moves": build("player_moves", 64, moves()),
        "celebrations": build("celebrations", 96, celebrations()),
    }
    spec = {
        "version": 1,
        "kind": "sprite-gen-recolor",
        "match": "exact",
        "tolerance": 0,
        "variants": [{"name": k, "map": v} for k, v in VARIANTS.items()],
    }
    spec_path = OUT / "recolor-spec.json"
    spec_path.write_text(json.dumps(spec, indent=2))
    # sprite-gen recolor: away va legend ranglarini deterministik pishirish
    for sheet in ("player_moves", "celebrations"):
        tmp = OUT / f"_variants_{sheet}"
        cmd = [str(SPRITE_GEN), "recolor", "--base", str(OUT / f"{sheet}_home.png"), "--spec", str(spec_path), "--out-dir", str(tmp)]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            print(r.stdout, r.stderr, file=sys.stderr)
            raise SystemExit("sprite-gen recolor failed")
        for f in tmp.glob("*.png"):
            variant = next((v for v in VARIANTS if v in f.stem), None)
            if variant:
                f.replace(OUT / f"{sheet}_{variant}.png")
        for f in tmp.iterdir():
            f.unlink()
        tmp.rmdir()
    (OUT / "manifest.json").write_text(json.dumps(manifests, indent=2))
    print("OK", sorted(p.name for p in OUT.glob("*.png")))


if __name__ == "__main__":
    main()
