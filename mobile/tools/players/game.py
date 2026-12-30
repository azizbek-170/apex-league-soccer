"""O'yin uchun modellar: bitta umumiy to'r (yaqin/uzoq), yuz shakllari (morf), sochlar va rasmlar -> src/game3d/men.json
Ishga tushirish: python game.py"""
import base64, io, json, sys
import numpy as np
from PIL import Image, ImageFilter
import build as B
from mh import *
from build import FACE, HW, HH, HR, SUIT, SHOE, EYE

CW, CH = 512, 384
RECT = dict(head=(0, 0, 200, 372), back=(204, 2, 180, 236), front=(388, 2, 122, 160), sleeve=(388, 166, 122, 50), shortF=(204, 242, 96, 64), shortB=(302, 242, 96, 64),
            shoe=(402, 220, 72, 72), eye=(476, 220, 34, 34), sock=(476, 258, 34, 60), skin=(204, 310, 120, 70))
TORSO, SHORT, SLEEVE = (-.27, .27, .885, 1.565), (-.24, .24, .60, 1.02), (-.13, .13, 1.18, 1.56)
RACE = dict(caucasian=.75, african=.25)
F = lambda n, *t: (n, t)
MORPHS = [F('afr', 'afr'), F('asi', 'asi'), F('rect', 'head/head-rectangular'), F('oval', 'head/head-oval'), F('round', 'head/head-round'), F('fat', 'head/head-fat-incr'), F('thin', 'head/head-fat-decr'),
          F('tallhead', 'head/head-scale-vert-incr'), F('young', 'head/head-age-decr'), F('old', 'head/head-age-incr'), F('jaw', 'chin/chin-width-incr'), F('slimjaw', 'chin/chin-width-decr'), F('longchin', 'chin/chin-height-incr'),
          F('chinout', 'chin/chin-prominent-incr'), F('nosebig', 'nose/nose-scale-vert-incr'), F('nosewide', 'nose/nose-scale-horiz-incr'), F('noseslim', 'nose/nose-scale-horiz-decr'), F('hump', 'nose/nose-hump-incr'),
          F('mouthwide', 'mouth/mouth-scale-horiz-incr'), F('lipsfull', 'mouth/mouth-lowerlip-volume-incr', 'mouth/mouth-upperlip-volume-incr'), F('lipsthin', 'mouth/mouth-upperlip-volume-decr', 'mouth/mouth-lowerlip-volume-decr'),
          F('smile', 'mouth/mouth-angles-up'), F('cheek', 'cheek/cheek-bones-incr'), F('ears', 'ears/ear-wing-incr'), F('eyesmall', 'eyes/eye-scale-decr'), F('brow', 'forehead/forehead-nubian-incr')]


def morph(parts):
    d = np.zeros_like(BASE.v)
    for n in parts:
        if n in ('afr', 'asi'):
            for r, k in ((dict(afr='african', asi='asian')[n], 1), ('caucasian', -1)):
                i, x = target(f'macrodetails/{r}-male-young'); d[i] += x * k
            mid = (w13[:, HEAD] > .3) & (w13[:, HEAD] < .7) & np.isin(np.arange(len(d)), BASE.tri[BASE.grp == 'body']); d -= d[mid].mean(0)   # bo'y farqi emas, faqat bosh shakli
        else:
            a, _, r = n.partition('/')
            for s in (['l-' + r, 'r-' + r] if a in ('eyes', 'cheek', 'ears') else [r]):
                i, x = target(a + '/' + s); d[i] += x
    return d


body = shape(RACE, .75, {})
mats, J = pose_matrices(body)
w13 = W @ MAP
sh0 = skin(SHOE.fit(body), SHOE.weights(W), mats); raw = skin(body, W, mats)
sole = sh0[:, 1].min(); K = 1.81 / (raw[np.unique(BASE.tri[BASE.grp == 'body'])][:, 1].max() - sole)
fix = lambda v: (v - [0, sole, 0]) * K
pos = fix(raw); J = {n: fix(v) for n, v in J.items()}
hd = w13[:, HEAD]; hd = hd * hd * (3 - 2 * hd)
D = []   # yuz shakllari: tana nuqtalaridagi siljish (xom fazoda)
for n, t in MORPHS: D.append(morph(t) * hd[:, None])
lin = lambda d, w: (skin(d, w, mats) - skin(np.zeros_like(d), w, mats)) * K
bodyD = [lin(d, W) for d in D]
clothD = lambda C: [lin(C.fit(body + d) - C.fit(body), C.weights(W)) for d in D]

e = pos[np.unique(BASE.tri[BASE.grp == 'joint-l-eye'])].mean(0)
ids = np.unique(BASE.tri[BASE.grp == 'body']); mid = ids[(np.abs(pos[ids, 0]) < .004) & (pos[ids, 2] > .04) & (pos[ids, 1] > e[1] - .14) & (pos[ids, 1] < e[1] - .02)]
mth = [pos[v].mean(0) for n, v in SKEL['joints'].items() if n.startswith(('oris05____tail', 'oris01____tail'))]
ear = pos[ids[np.abs(pos[ids, 1] - e[1] + .02) < .02]]; ear = ear[np.abs(ear[:, 0]) > np.abs(ear[:, 0]).max() - .008]
FACE.update(ear=ear[:, 2].mean() + .022, eye=e, mouth=np.mean(mth, 0), chin=pos[mid[np.argmin(pos[mid, 1] - .6 * pos[mid, 2])]])
f = FACE; sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
print('yuz', {k: np.round(v, 3).tolist() for k, v in f.items()})


def px(u, v, k):
    x, y, w, h = RECT[k]
    return np.c_[(x + .5 + np.clip(u, 0, 1) * (w - 1)) / CW, (y + .5 + np.clip(v, 0, 1) * (h - 1)) / CH]


def mapuv(uv, k):
    a, b, c, d = B.S[k]
    return px((uv[:, 0] - a) / (c - a), (1 - uv[:, 1] - b) / (d - b), k)


def planar(m, faces, kinds):
    """kinds: {nom: (uchburchak niqobi, u, v)}; har turga alohida uv nusxasi."""
    n = len(m.v); uv, uvi = [], m.tri.copy()
    for i, (k, (mask, u, v)) in enumerate(kinds.items()): uv.append(px(u, v, k)); uvi[mask] = m.tri[mask] + i * n
    old = m.uv, m.uvi; m.uv, m.uvi = np.concatenate(uv), uvi
    return old


def bake(m, old, img, size=2):
    """Eski uv dagi soya rasmini yangi uv ga ko'chiradi."""
    W0, H0 = CW * size, CH * size; out = np.zeros((H0, W0)); I = np.asarray(img, float) / 255; ih, iw = I.shape
    for un, uo in zip(m.uv[m.uvi], old[0][old[1]]):
        q = un * [W0, H0]; x0, y0 = np.floor(q.min(0)).astype(int) - 1; x1, y1 = np.ceil(q.max(0)).astype(int) + 2
        X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        den = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
        if abs(den) < 1e-6: continue
        a = ((q[1, 1] - q[2, 1]) * (X - q[2, 0]) + (q[2, 0] - q[1, 0]) * (Y - q[2, 1])) / den
        b = ((q[2, 1] - q[0, 1]) * (X - q[2, 0]) + (q[0, 0] - q[2, 0]) * (Y - q[2, 1])) / den; c = 1 - a - b
        ok = (a > -.1) & (b > -.1) & (c > -.1) & (X < W0) & (Y < H0) & (X > 0) & (Y > 0)
        if not ok.any(): continue
        o = a[..., None] * uo[0] + b[..., None] * uo[1] + c[..., None] * uo[2]
        val = I[np.clip((1 - o[..., 1]) * ih, 0, ih - 1).astype(int), np.clip(o[..., 0] * iw, 0, iw - 1).astype(int)]
        s = out[y0:y0 + ok.shape[0], x0:x0 + ok.shape[1]]; ok = ok[:s.shape[0], :s.shape[1]]; s[ok] = val[:s.shape[0], :s.shape[1]][ok]
    return out


def cloth_light():
    p = PACKS + 'clothes/male_casualsuit04/male_casualsuit04_'
    ao = Image.open(p + 'ao.png').convert('L').resize((2048, 2048)); n = np.asarray(Image.open(p + 'normal.png').convert('RGB').resize((2048, 2048), Image.LANCZOS).filter(ImageFilter.GaussianBlur(3)), float) / 127.5 - 1
    r = 1 + 1.7 * (n[..., 0] * .55 + n[..., 1] * .85)
    a = np.asarray(ao, float) / 255
    return Image.fromarray((np.clip((.62 + .38 * a) * np.clip(r, .68, 1.2) * .84, 0, 1) * 255).astype('uint8'))


_simp = simplify


def men(near, tiny=False):
    n = lambda a, b: a if near else (max(16, int(b * .3)) if tiny else b)   # tiny: faqat yerga tushadigan soya uchun
    def simplify(m, count, lock=None):
        if tiny: m.uv, m.uvi, lock = np.zeros((len(m.v), 2)), m.tri.copy(), None   # soyada tekstura choki yo'q
        return _simp(m, count, lock)
    full = Mesh(pos, BASE.uv, BASE.tri, BASE.uvi, w13).normals(); isbody = BASE.grp == 'body'
    cen, uvc, dom = pos[BASE.tri].mean(1), BASE.uv[BASE.uvi].mean(1), w13[BASE.tri].mean(1).argmax(1)
    headuv = (uvc[:, 0] > .63) & (1 - uvc[:, 1] > .17) & (1 - uvc[:, 1] < .88)
    neck = isbody & ~headuv & (uvc[:, 1] > .5) & (cen[:, 1] > 1.455) & ((np.hypot(cen[:, 0], cen[:, 2] - J['neck01'][2]) < .080) | ((cen[:, 1] > 1.53) & (np.abs(cen[:, 0]) < .062) & (cen[:, 2] > .03)))
    head = isbody & headuv & (cen[:, 1] > 1.40)
    hem, sock, cuff = .645, .455, 1.245
    arm = isbody & np.isin(dom, [ARML, ARMR, FOREL, FORER]) & (cen[:, 1] < cuff + .09)
    knee = isbody & np.isin(dom, [THL, THR, SHL, SHR]) & (cen[:, 1] > sock - .012) & (cen[:, 1] < hem + .05)
    shin = isbody & np.isin(dom, [SHL, SHR, FTL, FTR]) & (cen[:, 1] < sock) & (cen[:, 1] > .075)
    out = []
    def part(mask, k, count):
        m = full.keep(mask); lock = np.zeros(len(m.v), bool)
        if k == 'head' or mask is neck: lock[list(rim_of(m))] = near
        flat = k == 'skin' and not near   # uzoqda teri bir tekis: tirnoq choklari kerak emas
        if flat: m.uvi = m.tri
        m = simplify(m, count, lock); m.uv = px(np.full(len(m.v), .4), np.full(len(m.v), .5), k) if flat else mapuv(m.uv, k); m.D = bodyD
        if mask is neck: m.v = m.v - m.n * (.016 * np.clip((1.535 - m.v[:, 1]) / .035, 0, 1))[:, None]
        out.append(m)
    part(head, 'head', n(3600, 480)); part(neck, 'skin', n(420, 50))
    if near:
        eye = Mesh(fix(skin(EYE.fit(body), EYE.weights(W), mats)), mapuv(EYE.m.uv, 'eye'), EYE.m.tri, EYE.m.uvi, EYE.weights(w13)).normals(); eye.D = clothD(EYE); out.append(eye)
    part(arm, 'skin', n(1100, 200)); part(knee, 'skin', n(260, 60))
    s = full.keep(shin); rim = np.zeros(len(s.v), bool); rim[list(rim_of(s))] = True
    s = simplify(s, n(420, 120), rim & (s.v[:, 1] > .3)); s.v = s.v + s.n * .007; s.v[rim & (s.v[:, 1] > .3), 1] = sock + .008
    s.uv = px(np.full(len(s.v), .5), (sock + .01 - s.v[:, 1]) / sock, 'sock'); s.uvi = s.tri; out.append(s)
    sw = SHOE.weights(w13); shoe = Mesh(fix(sh0), SHOE.m.uv, SHOE.m.tri, SHOE.m.uvi, sw).normals()
    c = B.comp(shoe, None); size = {i: (c[shoe.tri[:, 0]] == i).sum() for i in np.unique(c)}
    shoe = simplify(shoe.keep(np.isin(c[shoe.tri[:, 0]], sorted(size, key=size.get)[-2:])), n(800, 170)); shoe.uv = mapuv(shoe.uv, 'shoe'); out.append(shoe)
    # futbolka
    sw = SUIT.weights(w13); suit = Mesh(fix(skin(SUIT.fit(body), SUIT.weights(W), mats)), SUIT.m.uv, SUIT.m.tri, SUIT.m.uvi, sw)
    up = suit.uv[suit.uvi].mean(1)[:, 1] > 1 - .41; shirt, pants = suit.keep(up), suit.keep(~up)
    v = shirt.v; ii = np.unique(shirt.tri); arms = sw[:, [ARML, ARMR]].sum(1); move = {}
    ax, az = J['upperarm01.L'][0] + .012, J['upperarm01.L'][2] - .010
    for i in rim_of(shirt):
        x, y, z = v[i]
        if arms[i] > .35:
            t = np.arctan2(z - az, abs(x) - ax); move[i] = np.array([np.sign(x) * (ax + .058 * np.cos(t)), cuff, az + .066 * np.sin(t)]) - v[i]
        elif y < 1.2: move[i] = np.array([x * .985, .915, z * 1.04 + .004]) - v[i]
        else: move[i] = np.zeros(3)
    pin = np.zeros(len(v), bool); pin[ii] = (arms[ii] < .02) & (v[ii, 1] > 1.22)
    shirt.v = spread(shirt, pin, move)
    waist = np.exp(-((shirt.v[:, 1] - 1.12) / .07) ** 2) * (arms < .3); shirt.v[:, 0] *= 1 - .085 * waist; shirt.normals()   # belga yopishgan
    w = shirt.w.copy(); w[:, HIPS] += w[:, THL:].sum(1); w[:, THL:] = 0
    low = 1 - np.clip((shirt.v[:, 1] - .90) / .14, 0, 1); side = .5 + .5 * np.clip(shirt.v[:, 0] / .07, -1, 1); kk = .2 * low * (arms < .3)
    w *= (1 - kk)[:, None]; w[:, THL] += side * kk; w[:, THR] += (1 - side) * kk; shirt.w = w
    fa, fz = shirt.w[shirt.tri][:, :, [ARML, ARMR]].sum(2).mean(1), shirt.n[shirt.tri][:, :, 2].mean(1); sl = fa > .55
    x, y, z = shirt.v.T; a, b, lo, hi = TORSO; ty = (hi - y) / (hi - lo)
    old = planar(shirt, None, dict(front=(~sl & (fz >= 0), (x - a) / (b - a), ty), back=(~sl & (fz < 0), (b - x) / (b - a), ty), sleeve=(sl, (z - SLEEVE[0]) / (SLEEVE[1] - SLEEVE[0]), (SLEEVE[3] - y) / (SLEEVE[3] - SLEEVE[2]))))
    light = bake(shirt, old, LIGHT) if near else None
    out.append(simplify(shirt, n(1500, 330)))
    # shorti
    pv = pants.v.copy(); y0 = pv[:, 1]; pants = pants.keep(pants.v[pants.tri][:, :, 1].max(1) > hem)
    pv[:, 1] = np.maximum(y0, hem); tt = np.clip((.90 - pv[:, 1]) / (.90 - hem), 0, 1); lx = np.sign(pv[:, 0]) * .096
    pv[:, 0] = lx + (pv[:, 0] - lx) * (1 + .17 * tt); pv[:, 2] *= 1 + .22 * tt
    cr = np.abs(pv[:, 0]) < .012; pv[cr, 0] = np.sign(pv[cr, 0]) * .006
    pw = pants.w.copy(); hh = sm(.75, .90, pv[:, 1])[:, None]; pw = pw * (1 - hh); pw[:, HIPS] += hh[:, 0]; pants.w = pw; pants.v = pv; pants.normals()
    pants.v = pants.v - pants.n * np.clip((pants.v[:, 1] - .87) / .04, 0, 1)[:, None] * .014
    fz = pants.n[pants.tri][:, :, 2].mean(1); x, y, z = pants.v.T; a, b, lo, hi = SHORT; ty = (hi - y) / (hi - lo)
    old = planar(pants, None, dict(shortF=(fz >= 0, (x - a) / (b - a), ty), shortB=(fz < 0, (b - x) / (b - a), ty)))
    if near: light = np.maximum(light, bake(pants, old, LIGHT))
    out.append(simplify(pants, n(620, 150)))
    for i, m in enumerate(out):
        m.bias = np.zeros(len(m.v))
        if i == len(out) - 2: m.bias = np.clip((1.06 - m.v[:, 1]) / .1, 0, 1) * (m.w[:, [ARML, ARMR]].sum(1) < .3)
    return out, full, head, light


def b64(a, t): return base64.b64encode(np.ascontiguousarray(a).astype(t).tobytes()).decode()


def pack(parts):
    """Bir xil nuqta+uv birlashtiriladi. Yuz shakllari faqat siljiydigan nuqtalar uchun yoziladi."""
    P, N, T, BN, I, src, base = [], [], [], [], [], [], 0
    for m in parts:
        key = m.tri.reshape(-1).astype(np.int64) * (len(m.uv) + 1) + m.uvi.reshape(-1); u, first, inv = np.unique(key, return_index=True, return_inverse=True)
        p, q = m.tri.reshape(-1)[first], m.uvi.reshape(-1)[first]; a, b, k = two_bones(m.w[p])
        P.append(m.v[p]); N.append(m.n[p]); T.append(m.uv[q]); BN.append(np.c_[a, b, np.round(k * 255), np.round(getattr(m, 'bias', np.zeros(len(m.v)))[p] * 255)])
        I.append(inv.reshape(-1, 3) + base); src.append((getattr(m, 'D', None), p, base)); base += len(p)
    P, N, T, BN, I = map(np.concatenate, (P, N, T, BN, I)); morphs = []
    for t in range(len(MORPHS)):
        d = np.zeros_like(P)
        for Ds, p, b in src:
            if Ds: d[b:b + len(p)] = Ds[t][p]
        hit = np.where(np.abs(d).max(1) > .0006)[0]
        if not len(hit): morphs.append(None); continue
        s = np.abs(d).max(); morphs.append(dict(i=b64(hit, 'u2'), d=b64(np.round(d[hit] / s * 127), 'i1'), s=round(float(s), 5)))
    return dict(n=len(P), pos=b64(np.round(P * 16000), 'i2'), nor=b64(np.round(N * 127), 'i1'), uv=b64(np.round(T * 65535), 'u2'), bone=b64(BN, 'u1'), idx=b64(I, 'u2'), m=morphs)


def hairs(full, head, near):
    n = lambda a, b: a if near else b
    c0 = np.array([0, J['head'][1] + .09, .01]); q = full.v; cen = q[BASE.tri].mean(1); d = q - c0; l = np.linalg.norm(d, axis=1); out = {}
    def mesh(k, s, count):
        H = B.HAIR[k]; h = Mesh(fix(skin(H.fit(body), H.weights(W), mats)), B.hair_uv(H.m.uv, k), H.m.tri, H.m.uvi, H.weights(w13)).normals()
        h.v = c0 + (h.v - c0) * s; r = (h.v - c0) / np.linalg.norm(h.v - c0, axis=1, keepdims=True); h.n = h.n * .45 + .55 * r; h.n /= np.linalg.norm(h.n, axis=1, keepdims=True); h.D = clothD(H)
        return simplify(h, count)
    def sph(reg, rep):
        x, yy, ww, hh = HR[reg]; a = np.arctan2(d[:, 0], d[:, 2]) / (2 * np.pi) + .5; b = np.arccos(np.clip(d[:, 1] / l, -1, 1)) / np.pi
        at = lambda a: np.c_[(x + 3 + a / 1.3 * (ww - 6)) / HW, (yy + 3 + np.clip(b * rep, 0, 1) * (hh - 6)) / HH]
        return np.r_[at(a), at(np.minimum(a + 1, 1.3))], a
    x, z = np.abs(q[:, 0]), q[:, 2]; t = np.clip((z - f['ear']) / (f['eye'][2] - .01 - f['ear']), 0, 1)
    line = np.where(z > f['ear'], f['eye'][1] + .004 + .054 * sm(.12, .8, t), f['eye'][1] - .055 + .06 * sm(f['ear'] - .035, f['ear'], z)); up = q[:, 1] - line
    def shell(reg, rep, off, low=0., count=None, layers=1):
        m = full.keep(head & (up[BASE.tri].min(1) > low - .004) & ~((np.abs(cen[:, 0]) > .073) & (cen[:, 1] < f['eye'][1] + .014)))
        uv, a = sph(reg, rep); ta = a[m.tri]; seam = ta.max(1) - ta.min(1) > .5; r = []
        for i in range(layers):
            o = off * (i + 1) / layers; v = q + (.5 * full.n + .5 * d / l[:, None]) * o[:, None]
            h = Mesh(v, uv, m.tri, m.tri + len(q) * (seam[:, None] & (ta < .5)), full.w).normals(); h.D = bodyD; r.append(simplify(h, n(count or 1200, 200)))
        return r
    top = np.clip((q[:, 1] - f['eye'][1] - .03) / .07, 0, 1); rise = np.clip(up / .022, 0, 1) ** .6
    bump = np.sin(q[:, 0] * 330 + 2 * np.sin(q[:, 1] * 120)) * np.sin(q[:, 1] * 300 + 1) + np.sin(q[:, 2] * 310 + 2 * np.sin(q[:, 0] * 140))
    out['short'] = [mesh('short02', 1.01, n(1300, 240))]; out['messy'] = [mesh('short01', 1.01, n(1500, 260))]; out['slick'] = [mesh('short04', 1.03, n(1050, 250))]
    out['fade'] = shell('extra', .8, rise * (.002 + .013 * top) + .0012, .022, 900, 2 if near else 1)
    out['curl'] = shell('afro01', .5, rise * (.010 + .017 * top + .0030 * bump) + .001)
    out['afro'] = shell('afro01', .5, rise * (.030 + .022 * top + .004 * bump) + .001)
    # orqaga bog'langan tugun
    u, t2 = np.meshgrid(np.linspace(0, 1, n(11, 8)), np.linspace(0, 1, n(8, 6))); nu, nv = u.shape[1], u.shape[0]; a, b = u.ravel() * 2 * np.pi, t2.ravel() * np.pi
    dd = np.c_[np.sin(b) * np.cos(a), np.cos(b), np.sin(b) * np.sin(a)]; bz = out['slick'][0].v[np.unique(out['slick'][0].tri)][:, 2].min() - .010
    tri = [t for i in range(nv - 1) for j in range(nu - 1) for t in ([i * nu + j, i * nu + j + 1, i * nu + nu + j], [i * nu + j + 1, i * nu + nu + 1 + j, i * nu + nu + j])]
    X, Y, ww, hh = HR['short04']; w = np.zeros((nu * nv, 13)); w[:, HEAD] = 1
    m = Mesh(np.array([0, 1.715, bz]) + dd * [.036, .036, .032] * (1 + .06 * np.sin(5 * a))[:, None], np.c_[(X + ww * (.35 + .3 * u.ravel())) / HW, (Y + hh * (.22 + .22 * t2.ravel())) / HH], tri, tri, w); m.n = dd; out['bun'] = [m]
    # soqol qobig'i
    jaw = head & B.beard_mask(cen, J) & (full.n[BASE.tri].mean(1)[:, 1] < .55); X, Y, ww, hh = HR['extra']; g = []
    for o in ((.003, .006) if near else (.005,)):
        m = simplify(full.keep(jaw), n(800, 100)); m.v = m.v + m.n * o; r = m.v
        m.uv = np.c_[(X + 6 + (np.arctan2(r[:, 0], r[:, 2]) / np.pi + 1) / 2 * (ww - 12)) / HW, (Y + 6 + np.clip((1.68 - r[:, 1]) / .2, 0, 1) * (hh - 12)) / HH]; m.uvi = m.tri; m.D = bodyD; g.append(m)
    out['beard'] = g
    return {k: pack(v) for k, v in out.items()}


def uri(im, fmt='JPEG', **k):
    b = io.BytesIO(); im.save(b, fmt, **k); return f'data:image/{fmt.lower()};base64,' + base64.b64encode(b.getvalue()).decode()


if __name__ == '__main__':
    LIGHT = cloth_light(); data = {'morphs': [m[0] for m in MORPHS]}
    data['joints'] = [[round(float(x), 4) for x in J[n]] for n in ('spine05', 'spine03', 'neck03', 'upperarm01.L', 'lowerarm01.L', 'upperarm01.R', 'lowerarm01.R', 'upperleg01.L', 'lowerleg01.L', 'foot.L', 'upperleg01.R', 'lowerleg01.R', 'foot.R')]; print(data['joints'])
    for lod, near in (('near', True), ('far', False)):
        parts, full, head, light = men(near)
        data[lod] = dict(men=pack(parts), hair=hairs(full, head, near)); print(lod, [len(m.tri) for m in parts], {k: len(base64.b64decode(v['idx'])) // 6 for k, v in data[lod]['hair'].items()}, flush=True)
        if near:
            maps = B.head_maps(full, head, J, dict(brow=1.05)); L = Image.fromarray((np.clip(light, 0, 1) * 255).astype('uint8'))
            g = np.asarray(L, float); hole = g < 20; g[hole] = 205; data['cloth'] = uri(Image.fromarray(g.astype('uint8')).resize((CW, CH), Image.LANCZOS), quality=88)
    parts = men(False, True)[0]
    for m in parts: m.D = None
    data['shade'] = pack(parts); print('soya', sum(len(m.tri) for m in parts))
    hw, hh = RECT['head'][2:]; ch = lambda m, r: Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)).resize((hw, hh), Image.LANCZOS)
    data['mask'] = uri(Image.merge('RGB', [ch(maps['beard'], 2.6), ch(maps['brow'], .9), ch(maps['scalp'], 5)]), 'PNG', optimize=True)
    for k, p in (('light', 'young_caucasian_male/young_lightskinned_male_diffuse.png'), ('dark', 'young_african_male/young_darkskinned_male_diffuse.png')):
        im = Image.open(PACKS + 'skins/' + p).convert('RGB').resize((1024, 1024), Image.LANCZOS); a = np.asarray(im, float); ref = a[300:420, 180:330].reshape(-1, 3).mean(0); im = Image.fromarray(np.clip(a / ref * 150, 0, 255).astype('uint8'))
        data[k] = uri(im.crop(tuple(int(x * 1024) for x in B.S['head'])).resize((hw, hh), Image.LANCZOS), quality=90)
        if k == 'light': data['skin'] = uri(im.resize(RECT['skin'][2:], Image.LANCZOS), quality=88)
    data['eyes'] = {}
    for k in ('brown', 'lightblue', 'green', 'grey'):
        a = np.asarray(Image.open(PACKS + f'eyes/materials/{k}_eye.png').convert('RGB').resize((68, 68), Image.LANCZOS), float) * .78
        data['eyes'][k] = uri(Image.fromarray(a.astype('uint8')), quality=90)
    s = np.asarray(Image.open(PACKS + 'clothes/shoes05/shoes05_diffuse.png').convert('L').resize((144, 144), Image.LANCZOS), float); data['shoe'] = uri(Image.fromarray(np.clip(90 + s * .85, 0, 255).astype('uint8')), quality=88)
    h = B.hair_atlas().resize((768, 576), Image.LANCZOS); data['hair'] = uri(Image.merge('LA', [h.split()[0], h.split()[3]]), 'PNG', optimize=True)
    p = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/game3d/men.json')); json.dump(data, open(p, 'w'), separators=(',', ':'))
    print({k: len(json.dumps(v)) // 1024 for k, v in data.items()}, os.path.getsize(p) // 1024, 'KB')
