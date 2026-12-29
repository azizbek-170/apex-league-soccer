"""Namuna: 4 futbolchi (yaqin va uzoq ko'rinish) -> json + png. Ishga tushirish: python build.py <chiqish papkasi>"""
import base64, json, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
import mh
from mh import *

OUT = sys.argv[1] if len(sys.argv) > 1 else "."
CW, CH = 512, 384
R = dict(head=(0, 0, 200, 372), shirt=(204, 2, 306, 126), shorts=(204, 132, 306, 74), shoe=(204, 210, 110, 110), eye=(318, 210, 60, 60), sock=(318, 274, 60, 60), skin=(382, 210, 128, 128))
S = dict(head=(.63, .17, 1., .88), shirt=(0, 0, .96, .41), shorts=(0, .41, .8, .63), shoe=(0, 0, 1, 1), eye=(0, 0, 1, 1), sock=(0, 0, 1, 1), skin=(0, 0, 1, 1))


def to_cell(uv, k):
    x, y, w, h = R[k]; a, b, c, d = S[k]
    u = np.clip((uv[:, 0] - a) / (c - a), 0, 1); t = np.clip((1 - uv[:, 1] - b) / (d - b), 0, 1)
    return np.c_[(x + .5 + u * (w - 1)) / CW, (y + .5 + t * (h - 1)) / CH]


def comp(m, sel):
    """Bog'langan bo'laklar: sel(nuqtalar) bo'yicha tanlash."""
    p = np.arange(len(m.v))
    for _ in range(200):
        q = p.copy(); lo = p[m.tri].min(1)
        for i in range(3): np.minimum.at(q, m.tri[:, i], lo)
        q = q[q]
        if (q == p).all(): break
        p = q
    return p


SUIT, SHOE, EYE = Clothes('clothes/male_casualsuit04'), Clothes('clothes/shoes05'), Clothes('eyes/low-poly')
HAIR = {k: Clothes('hair/' + k) for k in ('short01', 'short02', 'short03', 'short04', 'afro01')}
HW, HH = 1024, 768
HR = {k: (i % 3 * 341, i // 3 * 384, 341, 384) for i, k in enumerate(['short01', 'short02', 'short03', 'short04', 'afro01', 'extra'])}


def hair_atlas():
    a = Image.new('RGBA', (HW, HH), (128, 128, 128, 0))
    for k, (x, y, w, h) in HR.items():
        if k == 'afro01':
            rng = np.random.default_rng(5); im = Image.new('RGBA', (w, h), (120, 120, 120, 255)); d = ImageDraw.Draw(im)
            for i in range(6500):
                X, Y, q = rng.uniform(-4, w), rng.uniform(-4, h), rng.uniform(5, 9); g = int(np.clip(110 + 110 * i / 6500 + rng.normal(0, 22), 45, 245)); a0 = rng.uniform(0, 360)
                d.arc([X, Y, X + q, Y + q * rng.uniform(1.1, 1.7)], a0, a0 + rng.uniform(150, 290), fill=(g, g, g, 255), width=2)
            im = im.filter(ImageFilter.GaussianBlur(.5))
        elif k == 'extra':
            # tolalar: soqol qobig'i va bog'lam uchun
            rng = np.random.default_rng(3); im = Image.new('RGBA', (w, h), (150, 150, 150, 0)); d = ImageDraw.Draw(im)
            for _ in range(5200):
                X, Y, L = rng.uniform(0, w), rng.uniform(0, h), rng.uniform(10, 30); g = int(rng.uniform(70, 230))
                d.line([X, Y, X + rng.uniform(-5, 5), Y + L], fill=(g, g, g, 255), width=1 + int(rng.random() < .5))
        else:
            f = next(p for p in os.listdir(PACKS + 'hair/' + k) if p.endswith('diffuse.png'))
            im = Image.open(PACKS + 'hair/' + k + '/' + f).convert('RGBA')
            A = np.asarray(im, float); L = A[..., :3].mean(-1); m = A[..., 3] > 128
            lo, hi = np.percentile(L[m], [2, 98]); L = np.clip((L - lo) / (hi - lo + 1), 0, 1) * 185 + 70
            im = Image.merge('RGBA', [Image.fromarray(L.astype('uint8'))] * 3 + [im.split()[3]]).resize((w - 2, h - 2), Image.LANCZOS)
        a.paste(im, (x, y))
    return a


def hair_uv(uv, k):
    x, y, w, h = HR[k]
    return np.c_[(x + 1 + np.clip(uv[:, 0], 0, 1) * (w - 4)) / HW, (y + 1 + np.clip(1 - uv[:, 1], 0, 1) * (h - 4)) / HH]


def player(p, near):
    body = shape(p['race'], p.get('muscle', .4), p['face'])
    mats, J = pose_matrices(body)
    pos = skin(body, W, mats)
    w13 = W @ MAP
    top = pos[BASE.grp_v == 0][:, 1].max() if hasattr(BASE, 'grp_v') else pos[np.unique(BASE.tri[BASE.grp == 'body'])][:, 1].max()
    shoe = Mesh(skin(SHOE.fit(body), SHOE.weights(W), mats), SHOE.m.uv, SHOE.m.tri, SHOE.m.uvi, SHOE.weights(w13))
    sole = shoe.v[:, 1].min(); k = 1.81 / (top - sole)
    fix = lambda v: (v - [0, sole, 0]) * k
    pos, J = fix(pos), {n: fix(v) for n, v in J.items()}
    shoe.v = fix(shoe.v); shoe.normals()
    # paypoqli to'piqni tashlab, faqat botinka
    c = comp(shoe, None); size = {i: (c[shoe.tri[:, 0]] == i).sum() for i in np.unique(c)}
    big = sorted(size, key=size.get)[-2:]
    shoe = shoe.keep(np.isin(c[shoe.tri[:, 0]], big))
    hem, sock, cuff = .60, .455, 1.215
    full = Mesh(pos, BASE.uv, BASE.tri, BASE.uvi, w13).normals()
    isbody = BASE.grp == 'body'
    cen, uvc = pos[BASE.tri].mean(1), BASE.uv[BASE.uvi].mean(1)
    dom = w13[BASE.tri].mean(1).argmax(1)
    headuv = (uvc[:, 0] > .63) & (1 - uvc[:, 1] > .17) & (1 - uvc[:, 1] < .88)
    neck = isbody & ~headuv & (uvc[:, 1] > .5) & (cen[:, 1] > 1.455) & ((np.hypot(cen[:, 0], cen[:, 2] - J['neck01'][2]) < .080) | ((cen[:, 1] > 1.53) & (np.abs(cen[:, 0]) < .062) & (cen[:, 2] > .03)))
    head = isbody & headuv & (cen[:, 1] > 1.40)
    arm = isbody & np.isin(dom, [ARML, ARMR, FOREL, FORER]) & (cen[:, 1] < cuff + .09)
    knee = isbody & np.isin(dom, [THL, THR, SHL, SHR]) & (cen[:, 1] > sock - .012) & (cen[:, 1] < hem + .04)
    shin = isbody & np.isin(dom, [SHL, SHR, FTL, FTR]) & (cen[:, 1] < sock) & (cen[:, 1] > .075)
    n = (lambda a, b: a if near else b)
    def part(mask, reg, count):
        m = full.keep(mask); lock = np.zeros(len(m.v), bool)
        if reg == 'head' or mask is neck: lock[list(rim_of(m))] = near
        m = simplify(m, count, lock)
        if mask is neck: m.v = m.v - m.n * (.016 * np.clip((1.535 - m.v[:, 1]) / .035, 0, 1))[:, None]
        m.uv = to_cell(m.uv, reg); return m
    parts = [part(head, 'head', n(3600, 1000)), part(neck, 'skin', n(420, 110)), part(arm, 'skin', n(1100, 420)), part(knee, 'skin', n(260, 120))]
    # paypoq
    s = full.keep(shin); rim = np.zeros(len(s.v), bool); rim[list(rim_of(s))] = True
    s = simplify(s, n(420, 200), rim & (s.v[:, 1] > .3)); s.v = s.v + s.n * .007; up = rim & (s.v[:, 1] > .3); s.v[up, 1] = sock + .008
    s.uv = np.c_[(R['sock'][0] + 4 + 52 * (np.arange(len(s.v)) * 0 + .5)) / CW, (R['sock'][1] + 2 + 56 * np.clip((sock - s.v[:, 1]) / sock, 0, 1)) / CH]; s.uvi = s.tri
    ang = (np.arctan2(s.v[:, 0] - np.sign(s.v[:, 0]) * .1, s.v[:, 2]) / np.pi); s.uv[:, 0] = (R['sock'][0] + 30 + 26 * np.abs(ang) * np.sign(ang)) / CW
    parts.append(s)
    shoe = simplify(shoe, n(900, 420)); shoe.uv = to_cell(shoe.uv, 'shoe'); parts.append(shoe)
    # forma
    sv, sw = fix(skin(SUIT.fit(body), SUIT.weights(W), mats)), SUIT.weights(w13)
    suit = Mesh(sv, SUIT.m.uv, SUIT.m.tri, SUIT.m.uvi, sw)
    up = suit.uv[suit.uvi].mean(1)[:, 1] > 1 - .41
    shirt, pants = suit.keep(up), suit.keep(~up)
    v = shirt.v; ids = np.unique(shirt.tri); arms = sw[:, [ARML, ARMR]].sum(1)
    rim = [i for i in rim_of(shirt)]; move = {}
    ax, az = J['upperarm01.L'][0] + .022, J['upperarm01.L'][2] - .012
    for i in rim:
        x, y, z = v[i]
        if arms[i] > .35:   # yeng og'zi: tirsakdan sal tepada, doira
            sx = np.sign(x); a = np.arctan2(z - az, (abs(x) - ax)); r = (.071, .076)
            move[i] = np.array([sx * (ax + r[0] * np.cos(a)), cuff, az + r[1] * np.sin(a)]) - v[i]
        elif y < 1.2: move[i] = np.array([x * 1.07, .915, z * 1.13 + .004]) - v[i]   # etak
        else: move[i] = np.zeros(3)
    pin = np.zeros(len(v), bool); pin[ids] = (arms[ids] < .02) & (v[ids, 1] > 1.22)
    shirt.v = spread(shirt, pin, move); shirt.normals()
    pv = pants.v.copy(); y = pv[:, 1]
    pants = pants.keep((pants.v[pants.tri][:, :, 1].max(1) > hem))
    pv[:, 1] = np.maximum(y, hem)
    tt = np.clip((.90 - pv[:, 1]) / (.90 - hem), 0, 1); lx = np.sign(pv[:, 0]) * .098
    pv[:, 0] = lx + (pv[:, 0] - lx) * (1 + .30 * tt); pv[:, 2] = pv[:, 2] * (1 + .34 * tt)
    crotch = np.abs(pv[:, 0]) < .012; pv[crotch, 0] = np.sign(pv[crotch, 0]) * .006
    pw = pants.w.copy(); hh = np.clip((pv[:, 1] - .75) / .15, 0, 1)[:, None]; hh = hh * hh * (3 - 2 * hh)
    pw = pw * (1 - hh); pw[:, HIPS] += hh[:, 0]; pants.w = pw; pants.v = pv; pants.normals()
    legs = shirt.w[:, THL:].sum(1); shirt.w = shirt.w.copy(); shirt.w[:, THL:] = 0; shirt.w[:, HIPS] += legs
    lowq = 1 - np.clip((shirt.v[:, 1] - .90) / .14, 0, 1); tw = np.zeros_like(shirt.w); right = shirt.v[:, 0] < 0
    side = .5 + .5 * np.clip(shirt.v[:, 0] / .07, -1, 1); tw[:, THL] = side; tw[:, THR] = 1 - side
    notarm = (shirt.w[:, [ARML, ARMR]].sum(1) < .3)[:, None]; kk = .2 * lowq[:, None] * notarm
    shirt.w = shirt.w * (1 - kk) + tw * kk
    shirt = simplify(shirt, n(1300, 420)); shirt.uv = to_cell(shirt.uv, 'shirt')
    tuck = np.clip((pants.v[:, 1] - .87) / .04, 0, 1)[:, None]; pants.v = pants.v - pants.n * tuck * .012
    pants = simplify(pants, n(500, 260)); pants.uv = to_cell(pants.uv, 'shorts')
    parts += [shirt, pants]
    eye = Mesh(fix(skin(EYE.fit(body), EYE.weights(W), mats)), to_cell(EYE.m.uv, 'eye'), EYE.m.tri, EYE.m.uvi, EYE.weights(w13)).normals()
    if near: parts.append(eye)
    men = join(parts)
    # soch
    hs = []
    H = HAIR[p['hair']]
    h = Mesh(fix(skin(H.fit(body), H.weights(W), mats)), hair_uv(H.m.uv, p['hair']), H.m.tri, H.m.uvi, H.weights(w13)).normals()
    c0 = np.array([0, J['head'][1] + .09, 0.01]); hsz = p.get('hairsize', (1, 1, 1))
    h.v = c0 + (h.v - c0) * hsz
    h.n = h.n * .45 + .55 * (h.v - c0) / np.linalg.norm(h.v - c0, axis=1, keepdims=True); h.n /= np.linalg.norm(h.n, axis=1, keepdims=True)
    if p['hair'] == 'afro01':
        # jingalak: bosh terisidan ko'tarilgan, g'adir-budur qobiq
        f = FACE; q = full.v; ax_, z = np.abs(q[:, 0]), q[:, 2]
        t = np.clip((z - f['ear']) / (f['eye'][2] - .01 - f['ear']), 0, 1); st = np.clip((t - .12) / .68, 0, 1); st = st * st * (3 - 2 * st)
        bk = np.clip((z - f['ear'] + .035) / .035, 0, 1); line = np.where(z > f['ear'], f['eye'][1] + .004 + .052 * st, f['eye'][1] - .055 + .06 * bk)
        up = q[:, 1] - line; m = full.keep(head & (up[BASE.tri].min(1) > -.004) & ~((np.abs(cen[:, 0]) > .074) & (cen[:, 1] < f['eye'][1] + .012)))
        top_ = np.clip((q[:, 1] - f['eye'][1] - .03) / .07, 0, 1)
        bump = np.sin(q[:, 0] * 330 + 2 * np.sin(q[:, 1] * 120)) * np.sin(q[:, 1] * 300 + 1) + np.sin(q[:, 2] * 310 + 2 * np.sin(q[:, 0] * 140))
        off = np.clip(up / .02, 0, 1) ** .6 * (.011 + .017 * top_ + .0028 * bump) + .001
        d = q - c0; l = np.linalg.norm(d, axis=1); dirn = .5 * full.n + .5 * d / l[:, None]
        v = q + dirn * off[:, None]; x, yy, ww, hh = HR['afro01']
        a = np.arctan2(d[:, 0], d[:, 2]) / (2 * np.pi) + .5; b = np.arccos(np.clip(d[:, 1] / l, -1, 1)) / np.pi
        at = lambda a: np.c_[(x + 3 + a / 1.3 * (ww - 6)) / HW, (yy + 3 + np.clip(b * .5, 0, 1) * (hh - 6)) / HH]
        ta = a[m.tri]; seam = ta.max(1) - ta.min(1) > .5
        h = Mesh(v, np.r_[at(a), at(np.minimum(a + 1, 1.3))], m.tri, m.tri + len(a) * (seam[:, None] & (ta < .5)), full.w).normals()
    hs.append(simplify(h, n(1900, 420)))
    def shell(mask, off, cut, rep):
        m = simplify(full.keep(mask), n(900, 160)); m.v = m.v + m.n * off(m.v)[:, None]
        x, yy, ww, hh = HR['extra']; q = m.v
        m.uv = np.c_[(x + 4 + (np.arctan2(q[:, 0], q[:, 2]) * rep * 40) % 1 * 0 + 4 + np.clip((np.arctan2(q[:, 0], q[:, 2]) / np.pi + 1) / 2, 0, 1) * (ww - 12)) / HW, (yy + 4 + np.clip((1.66 - q[:, 1]) / .2, 0, 1) * (hh - 12)) / HH]; m.uvi = m.tri
        return m
    if p.get('shell') and near:
        jaw = head & beard_mask(cen, J) & (full.n[BASE.tri].mean(1)[:, 1] < .55)
        for o in (.003, .0065): hs.append(shell(jaw, lambda v, o=o: np.full(len(v), o), 0, 1))
    if p.get('bun'):
        u, t = np.meshgrid(np.linspace(0, 1, 11), np.linspace(0, 1, 8)); a, b = u.ravel() * 2 * np.pi, t.ravel() * np.pi
        d = np.c_[np.sin(b) * np.cos(a), np.cos(b), np.sin(b) * np.sin(a)]
        bv = np.array([0, 1.715, hs[0].v[np.unique(hs[0].tri)][:, 2].min() - .012]) + d * [.040, .040, .036] * (1 + .06 * np.sin(5 * a))[:, None]
        tri = [[i * 11 + j, i * 11 + j + 1, i * 11 + 11 + j] for i in range(7) for j in range(10)] + [[i * 11 + j + 1, i * 11 + 12 + j, i * 11 + 11 + j] for i in range(7) for j in range(10)]
        x, yy, ww, hh = HR['short04']
        w = np.zeros((len(bv), 13)); w[:, HEAD] = 1
        bm = Mesh(bv, np.c_[(x + ww * (.35 + .3 * u.ravel())) / HW, (yy + hh * (.22 + .22 * t.ravel())) / HH], tri, tri, w); bm.n = d; hs.append(bm)
    hair = join(hs)
    joints = [J['spine05'], J['spine03'], J['neck03'], J['upperarm01.L'], J['lowerarm01.L'], J['upperarm01.R'], J['lowerarm01.R'], J['upperleg01.L'], J['lowerleg01.L'], J['foot.L'], J['upperleg01.R'], J['lowerleg01.R'], J['foot.R']]
    face_uv = head_maps(full, head, J, p) if near else None
    return men, hair, np.array(joints), face_uv


def cheek_line(z):
    """Soqolning yonoqdagi chegarasi (og'izdan balandligi): quloq oldida baland, og'iz burchagida past."""
    t = np.clip((z - FACE['ear']) / (FACE['mouth'][2] - .035 - FACE['ear']), 0, 1)
    return .062 - .060 * t ** .75


def beard_mask(q, J):
    """Hajmli soqol joyi: iyak, jag' va lab usti."""
    m = FACE; y, x, z = q[:, 1] - m['mouth'][1], np.abs(q[:, 0]), q[:, 2]
    low = (y < np.minimum(cheek_line(z) - .008, .03)) & (z > m['ear'] + .008) & (q[:, 1] > m['chin'][1] - .022) & ((y < -.012) | (x > .031))
    return low | ((y > .009) & (y < .022) & (x < .033) & (z > m['mouth'][2] - .05))


FACE = {}


def raster(m, mask, value, size, reg='head'):
    """Yuz fazosidagi qiymatni bosh teksturasiga chizadi. value(nuqtalar) -> 0..1"""
    W0, H0 = size; out = np.zeros((H0, W0))
    a, b, c, d = S[reg]
    for t, u in zip(m.tri[mask], m.uvi[mask]):
        q = m.uv[u]; q = np.c_[(q[:, 0] - a) / (c - a) * W0, (1 - q[:, 1] - b) / (d - b) * H0]
        x0, y0 = np.floor(q.min(0)).astype(int) - 1; x1, y1 = np.ceil(q.max(0)).astype(int) + 1
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W0), min(y1, H0)
        if x1 <= x0 or y1 <= y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        den = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
        if abs(den) < 1e-9: continue
        l0 = ((q[1, 1] - q[2, 1]) * (X - q[2, 0]) + (q[2, 0] - q[1, 0]) * (Y - q[2, 1])) / den
        l1 = ((q[2, 1] - q[0, 1]) * (X - q[2, 0]) + (q[0, 0] - q[2, 0]) * (Y - q[2, 1])) / den
        l2 = 1 - l0 - l1; ok = (l0 > -.06) & (l1 > -.06) & (l2 > -.06)
        if not ok.any(): continue
        p = l0[..., None] * m.v[t[0]] + l1[..., None] * m.v[t[1]] + l2[..., None] * m.v[t[2]]
        val = value(p[ok]); s = out[y0:y1, x0:x1]; s[ok] = np.maximum(s[ok], val)
    return out


def head_maps(full, head, J, p):
    size = (R['head'][2] * 2, R['head'][3] * 2); f = FACE
    st = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
    def beard(q):
        y, x, z = q[:, 1] - f['mouth'][1], np.abs(q[:, 0]), q[:, 2]
        cheek = st(.008, -.010, y - cheek_line(z)) * st(.024, .034, x) * st(f['ear'] - .004, f['ear'] + .008, z)
        chin = st(-.010, -.016, y) * st(f['ear'], f['ear'] + .02, z)
        lip = st(.007, .010, y) * st(.026, .020, y) * st(.038, .030, x) * st(f['mouth'][2] - .06, f['mouth'][2] - .045, z)
        corner = st(.020, .012, y) * st(.024, .031, x) * st(f['ear'] + .01, f['ear'] + .02, z)
        return np.maximum.reduce([cheek, chin, lip, corner]) * st(f['chin'][1] - .055, f['chin'][1] - .02, q[:, 1])
    def brow(q):
        x = np.abs(q[:, 0]); y = q[:, 1] - f['eye'][1]; t = np.clip((x - .012) / .044, 0, 1)
        mid = .0185 + .0085 * np.sin(t * 2.2) - .003 * t; th = (.0052 * (1 - .55 * t)) * p.get('brow', 1)
        return st(th, th * .45, np.abs(y - mid)) * st(.009, .015, x) * st(.059, .051, x) * (q[:, 2] > f['ear'] + .02)
    def scalp(q):
        # soch chizig'i: peshonada baland, quloq oldida pastga, orqada bo'yingacha
        x, z = np.abs(q[:, 0]), q[:, 2]; t = np.clip((z - f['ear']) / (f['eye'][2] - .01 - f['ear']), 0, 1)
        line = np.where(z > f['ear'], f['eye'][1] + .004 + (.058 + p.get('hairline', 0)) * st(.12, .8, t), f['eye'][1] - .055 + .06 * st(f['ear'] - .035, f['ear'], z))
        return st(-.004, .007, q[:, 1] - line)
    return dict(beard=raster(full, head, beard, size), brow=raster(full, head, brow, size), scalp=raster(full, head, scalp, size))


def shade_image(k):
    f = PACKS + 'clothes/male_casualsuit04/male_casualsuit04_'
    box = S[k]
    cut = lambda im: im.crop(tuple(int(b * im.size[i % 2]) for i, b in enumerate(box)))
    ao = np.asarray(cut(Image.open(f + 'ao.png').convert('L')), float) / 255; hw = ao.shape[::-1]
    n = np.asarray(cut(Image.open(f + 'normal.png').convert('RGB')).resize(hw, Image.LANCZOS).filter(ImageFilter.GaussianBlur(5)), float) / 127.5 - 1
    relief = np.clip(1 + (1.5 if k == 'shirt' else .8) * (n[..., 0] * .5 + n[..., 1] * .8), .6, 1.25)
    sh = Image.fromarray((np.clip((.4 + .6 * ao) * relief * .88, 0, 1) * 255).astype('uint8')).resize(R[k][2:], Image.LANCZOS)
    return sh


SH = {k: shade_image(k) for k in ('shirt', 'shorts')}


def cell(p, maps, kit):
    im = Image.new('RGB', (CW, CH), kit['shirt'])
    rng = np.random.default_rng(1)
    # teri
    skins = {'light': 'young_caucasian_male/young_lightskinned_male_diffuse.png', 'dark': 'young_african_male/young_darkskinned_male_diffuse.png'}
    A = {k: np.asarray(Image.open(PACKS + 'skins/' + f).convert('RGB').resize((1024, 1024), Image.LANCZOS), float) for k, f in skins.items()}
    a = A['light'] * (1 - p['dark']) + A['dark'] * p['dark']
    ref = a[300:420, 180:330].reshape(-1, 3).mean(0); want = np.array(p['skin'], float)
    a = np.clip(a * (want / ref), 0, 255)
    full = Image.fromarray(a.astype('uint8'))
    b = S['head']; hw, hh = R['head'][2], R['head'][3]
    H = np.asarray(full.crop(tuple(int(x * 1024) for x in b)).resize((hw * 2, hh * 2), Image.LANCZOS), float)
    noise = np.asarray(Image.fromarray((rng.random((hh * 2, hw * 2)) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(.7)), float) / 255
    noise = np.clip((noise - .5) * 2.2 + .5, 0, 1)
    hc = np.array(p['haircolor'], float)
    def lay(H, m, col, k, grain): m = np.clip(m * k * (1 - grain + grain * 2 * noise), 0, 1)[..., None]; return H * (1 - m) + col * m
    blur = lambda m, r: np.asarray(Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), float) / 255
    H = lay(H, blur(maps['scalp'], 2.0), np.array(p.get('roots', hc * .8)), p.get('scalp', .97), .3)
    H = lay(H, blur(maps['beard'], 2.2), hc * .8, p['beard'], .5)
    H = lay(H, blur(maps['brow'], .8), np.array(p.get('browcolor', hc * .75)), .92, .25)
    im.paste(Image.fromarray(H.astype('uint8')).resize((hw, hh), Image.LANCZOS), R['head'][:2])
    im.paste(full.resize(R['skin'][2:], Image.LANCZOS), R['skin'][:2])
    im.paste(Image.open(PACKS + f"eyes/materials/{p['eye']}_eye.png").convert('RGB').resize(R['eye'][2:], Image.LANCZOS), R['eye'][:2])
    # forma
    x, y, w, h = R['shirt']; s = Image.new('RGB', (w, h), kit['shirt']); d = ImageDraw.Draw(s)
    X = lambda u: u / S['shirt'][2] * w; Y = lambda t: t / S['shirt'][3] * h
    if kit.get('stripe'):
        for c in (.18, .575): d.rectangle([X(c - .022), 0, X(c + .022), h], fill=kit['stripe'])
    fnt = lambda n: ImageFont.truetype('arialbd.ttf', n)
    def text(cx, cy, t, size):
        big = Image.new('L', (w * 4, h * 4)); ImageDraw.Draw(big).text((X(cx) * 4, Y(cy) * 4), t, font=fnt(size * 4), fill=255, anchor='mm'); s.paste(kit['number'], (0, 0), big.resize((w, h), Image.LANCZOS))
    text(.18, .085, p['name'].upper(), 9); text(.18, .195, str(p['number']), 38); text(.565, .125, str(p['number']), 13)
    im.paste(ImageChops.multiply(s, Image.merge('RGB', [SH['shirt']] * 3)), (x, y))
    x, y, w, h = R['shorts']; im.paste(ImageChops.multiply(Image.new('RGB', (w, h), kit['shorts']), Image.merge('RGB', [SH['shorts']] * 3)), (x, y))
    x, y, w, h = R['sock']; s = Image.new('RGB', (w, h), kit['socks']); d = ImageDraw.Draw(s); d.rectangle([0, 3, w, 7], fill=kit['trim']); im.paste(s, (x, y))
    sh = np.asarray(Image.open(PACKS + 'clothes/shoes05/shoes05_diffuse.png').convert('L').resize(R['shoe'][2:], Image.LANCZOS), float) / 255
    c = np.array(p['shoe'], float); q = np.clip(.35 + sh[..., None] * .95, 0, 1.15) * c; im.paste(Image.fromarray(np.clip(q, 0, 255).astype('uint8')), R['shoe'][:2])
    return im


KIT = dict(shirt='#1f55cf', trim='#f2f4f8', shorts='#eef1f6', socks='#d5202c', number='#ffffff')
P4 = [
    dict(name='Haaland', number=9, race=dict(caucasian=1), muscle=.45, dark=0, skin=(238, 190, 164), hair='short04', hairsize=(1.03, 1.03, 1.03), haircolor=(222, 182, 128), browcolor=(178, 138, 98), brow=.8, hairline=.014, beard=.07, eye='bluegreen', shoe=(245, 245, 245), tall=1.94, wide=1.04,
         face={'head/head-rectangular': .3, 'chin/chin-width-incr': .25, 'chin/chin-height-incr': .3, 'head/head-scale-vert-incr': .2, 'nose/nose-scale-vert-incr': .2, 'mouth/mouth-scale-horiz-incr': .25, 'mouth/mouth-upperlip-volume-decr': .3, 'head/head-age-decr': .5, 'head/head-fat-incr': .15}),
    dict(name='Salah', number=11, race=dict(caucasian=.75, african=.25), muscle=.4, dark=.15, skin=(200, 146, 110), hair='short01', hairsize=(1.02, 1.0, 1.02), haircolor=(34, 26, 23), brow=1.35, beard=.95, shell=True, eye='brown', shoe=(240, 90, 60), tall=1.75, wide=1.0,
         face={'head/head-oval': .4, 'nose/nose-scale-horiz-incr': .3, 'nose/nose-hump-incr': .3, 'chin/chin-height-incr': .15, 'cheek/cheek-bones-incr': .3, 'ears/ear-wing-incr': .4}),
    dict(name='Yamal', number=19, race=dict(caucasian=.5, african=.5), muscle=.05, dark=.3, skin=(190, 134, 98), hair='afro01', hairsize=(.99, .96, .99), haircolor=(196, 146, 88), roots=(58, 42, 32), scalp=.9, browcolor=(48, 34, 26), brow=.95, beard=.04, eye='brown', shoe=(255, 210, 60), tall=1.81, wide=.95,
         face={'head/head-oval': .6, 'head/head-fat-decr': .2, 'chin/chin-width-decr': .4, 'mouth/mouth-lowerlip-volume-incr': .3, 'mouth/mouth-upperlip-volume-incr': .3, 'nose/nose-scale-horiz-incr': .25, 'head/head-age-decr': .7}),
    dict(name='van Dijk', number=4, race=dict(caucasian=.5, african=.5), muscle=.6, dark=.35, skin=(178, 124, 92), hair='short04', hairsize=(1.03, 1.02, 1.03), bun=True, hairline=.012, haircolor=(36, 28, 25), brow=1.15, beard=.6, eye='brown', shoe=(41, 224, 201), tall=1.95, wide=1.04,
         face={'head/head-rectangular': .35, 'head/head-scale-vert-incr': .2, 'chin/chin-width-incr': .2, 'nose/nose-scale-vert-incr': .2, 'cheek/cheek-bones-incr': .4, 'chin/chin-prominent-incr': .2}),
]


def pack(g, tint=None):
    f = lambda a, t: base64.b64encode(np.ascontiguousarray(a, t).tobytes()).decode()
    return dict(n=len(g['pos']), tris=len(g['idx']), pos=f(g['pos'], 'f4'), nor=f(g['nor'], 'f4'), uv=f(g['uv'], 'f4'), b1=f(g['b1'], 'u1'), b2=f(g['b2'], 'u1'), w=f(g['w'], 'f4'), idx=f(g['idx'], 'u4'), tint=tint)


def one(p):
    r = {}
    b = shape(p['race'], p.get('muscle', .4), p['face']); mats, _ = pose_matrices(b); q = skin(b, W, mats)
    sh = skin(SHOE.fit(b), SHOE.weights(W), mats)[:, 1].min(); top = q[np.unique(BASE.tri[BASE.grp == 'body'])][:, 1].max(); k = 1.81 / (top - sh)
    q = (q - [0, sh, 0]) * k
    # yuzdagi belgi nuqtalar: ko'z, og'iz, iyak, quloq
    e = q[np.unique(BASE.tri[BASE.grp == 'joint-l-eye'])].mean(0)
    ids = np.unique(BASE.tri[BASE.grp == 'body']); mid = ids[(np.abs(q[ids, 0]) < .004) & (q[ids, 2] > .04) & (q[ids, 1] > e[1] - .14) & (q[ids, 1] < e[1] - .02)]
    mth = [q[v].mean(0) for n, v in SKEL['joints'].items() if n.startswith(('oris05____tail', 'oris01____tail'))]
    ear = q[ids[np.abs(q[ids, 1] - e[1] + .02) < .02]]; ear = ear[np.abs(ear[:, 0]) > np.abs(ear[:, 0]).max() - .008]
    FACE.update(ear=ear[:, 2].mean() + .022, eye=e, mouth=np.mean(mth, 0), chin=q[mid[np.argmin(q[mid, 1] - .6 * q[mid, 2])]])
    for lod, near in (('near', True), ('far', False)):
        men, hair, J, maps = player(p, near)
        r[lod] = dict(men=pack(men), hair=pack(hair, [c / 255 for c in p['haircolor']]))
        if near: cell(p, maps, KIT).save(f"{OUT}/{p['name'].replace(' ', '')}.png"); r['joints'] = J.round(4).tolist()
    r.update(name=p['name'], tall=p['tall'] / 1.81, wide=p['wide'])
    return r


if __name__ == '__main__':
    from multiprocessing import Pool
    os.makedirs(OUT, exist_ok=True)
    with Pool(4) as pool: out = pool.map(one, P4, 1)
    for r in out: print(r['name'], {k: (r[k]['men']['tris'], r[k]['hair']['tris']) for k in ('near', 'far')})
    hair_atlas().save(OUT + '/hair.png')
    json.dump(out, open(OUT + '/players.json', 'w'))
