"""MakeHuman (CC0) modelini o'qish, yuz shakllarini qo'llash, o'yin pozasiga keltirish va soddalashtirish."""
import heapq, json, os
import numpy as np

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '../../../external/makehuman'))
DATA = ROOT + '/src/makehuman-master/makehuman/data/'
PACKS = ROOT + '/packs/'
# o'yindagi suyaklar
HIPS, CHEST, HEAD, ARML, FOREL, ARMR, FORER, THL, SHL, FTL, THR, SHR, FTR = range(13)


class Mesh:
    """v: nuqtalar, tri/uvi: uchburchaklar (nuqta va uv indeksi), uv: 0..1 (v pastdan), n: normallar, w: suyak ulushlari."""
    def __init__(s, v, uv, tri, uvi, w=None):
        s.v, s.uv, s.tri, s.uvi, s.w, s.n = np.asarray(v, float), np.asarray(uv, float), np.asarray(tri, int), np.asarray(uvi, int), w, None

    def keep(s, mask):
        m = Mesh(s.v, s.uv, s.tri[mask], s.uvi[mask], s.w); m.n = s.n
        return m

    def normals(s):
        a, b, c = (s.v[s.tri[:, i]] for i in range(3))
        fn = np.cross(b - a, c - a)
        n = np.zeros_like(s.v)
        for i in range(3): np.add.at(n, s.tri[:, i], fn)
        s.n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        return s


def load_obj(path):
    v, t, tri, uvi, grp, cur = [], [], [], [], [], ''
    for l in open(path, encoding='utf8', errors='ignore'):
        a = l.split()
        if not a: continue
        if a[0] == 'v': v.append([float(x) for x in a[1:4]])
        elif a[0] == 'vt': t.append([float(x) for x in a[1:3]])
        elif a[0] == 'g': cur = a[1] if len(a) > 1 else ''
        elif a[0] == 'f':
            c = [(x.split('/') + ['0'])[:2] for x in a[1:]]
            c = [(int(p) - 1, int(q or 1) - 1) for p, q in c]
            for i in range(1, len(c) - 1):
                tri.append([c[0][0], c[i][0], c[i + 1][0]]); uvi.append([c[0][1], c[i][1], c[i + 1][1]]); grp.append(cur)
    m = Mesh(v, t or [[0, 0]], tri, np.maximum(uvi, 0)); m.grp = np.array(grp)
    return m


def target(name):
    a = np.array([[float(x) for x in l.split()] for l in open(DATA + 'targets/' + name + '.target') if l.strip() and l[0] != '#'])
    a = a.reshape(-1, 4)
    return a[:, 0].astype(int), a[:, 1:4]


BASE = load_obj(DATA + '3dobjs/base.obj')


def shape(race, muscle=.4, face=None):
    v = BASE.v.copy()
    def add(n, k):
        i, d = target(n); v[i] += d * k
    for r, k in race.items():
        if k: add(f'macrodetails/{r}-male-young', k)
    U = 'macrodetails/universal-male-young-'
    add(U + 'averagemuscle-averageweight', 1 - muscle); add(U + 'maxmuscle-averageweight', muscle)
    add('macrodetails/height/male-young-averagemuscle-averageweight-maxheight', .35)
    for n, k in (face or {}).items():
        part, _, rest = n.partition('/')
        for s in (['l-' + rest, 'r-' + rest] if part in ('eyes', 'cheek', 'ears') else [rest]): add(part + '/' + s, k)
    return v


class Clothes:
    """.mhclo: har nuqta tananing uchta nuqtasiga bog'langan."""
    def __init__(s, folder):
        d = PACKS + folder + '/'
        f = next(x for x in os.listdir(d) if x.endswith('.mhclo'))
        s.scale, s.ref, s.wt, s.off, on = {}, [], [], [], False
        obj = None
        for l in open(d + f, encoding='utf8'):
            a = l.split()
            if not a or a[0][0] == '#': continue
            if a[0] == 'obj_file': obj = a[1]
            elif a[0] in ('x_scale', 'y_scale', 'z_scale'): s.scale['xyz'.index(a[0][0])] = (int(a[1]), int(a[2]), float(a[3]))
            elif a[0] == 'verts': on = True
            elif on and a[0].lstrip('-').isdigit() and len(a) in (1, 6, 9):
                if len(a) == 1: s.ref.append([int(a[0])] * 3); s.wt.append([1, 0, 0]); s.off.append([0, 0, 0])
                elif len(a) >= 6: s.ref.append([int(x) for x in a[:3]]); s.wt.append([float(x) for x in a[3:6]]); s.off.append([float(x) for x in a[6:9]] if len(a) >= 9 else [0, 0, 0])
            elif on and s.ref: on = False
        s.m = load_obj(d + obj)
        s.ref, s.wt, s.off = np.array(s.ref), np.array(s.wt), np.array(s.off)
        assert len(s.ref) == len(s.m.v), (folder, len(s.ref), len(s.m.v))

    def fit(s, body):
        k = np.array([abs(body[s.scale[i][0], i] - body[s.scale[i][1], i]) / s.scale[i][2] if i in s.scale else 1 for i in range(3)])
        return (body[s.ref] * s.wt[..., None]).sum(1) + s.off * k

    def weights(s, w):
        r = (w[s.ref] * np.abs(s.wt)[..., None]).sum(1)
        return r / np.maximum(r.sum(1, keepdims=True), 1e-9)


SKEL = json.load(open(DATA + 'rigs/default.mhskel'))
NAMES = list(SKEL['bones'])
W = np.zeros((len(BASE.v), len(NAMES)))
for b, l in json.load(open(DATA + 'rigs/default_weights.mhw'))['weights'].items():
    for i, k in l: W[int(i), NAMES.index(b)] = k
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)


def game_bone(n):
    s = n.endswith('.L')
    p = n.split('.')[0]
    if p in ('root', 'pelvis', 'spine05'): return HIPS
    if p.startswith(('spine', 'clavicle', 'breast', 'shoulder')) or p == 'neck01': return CHEST
    if p.startswith('upperarm'): return ARML if s else ARMR
    if p.startswith(('lowerarm', 'wrist', 'finger', 'metacarpal')): return FOREL if s else FORER
    if p.startswith('upperleg'): return THL if s else THR
    if p.startswith('lowerleg'): return SHL if s else SHR
    if p.startswith(('foot', 'toe')): return FTL if s else FTR
    return HEAD


MAP = np.zeros((len(NAMES), 13))
for i, n in enumerate(NAMES): MAP[i, game_bone(n)] = 1


def rot(a, b):
    """a yo'nalishini b ga buruvchi matritsa."""
    a, b = a / np.linalg.norm(a), np.asarray(b, float) / np.linalg.norm(b)
    v, c = np.cross(a, b), a @ b
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def axis_rot(ax, t):
    ax = ax / np.linalg.norm(ax)
    k = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
    return np.eye(3) + np.sin(t) * k + (1 - np.cos(t)) * k @ k


def pose_matrices(body):
    """Qo'l va oyoqlar tik pastga: o'yindagi tinch holat."""
    J = lambda b, e='head': body[SKEL['joints'][f'{b}____{e}']].mean(0)
    M = {}
    def mat(n):
        if n in M: return M[n]
        par = SKEL['bones'][n]['parent']
        P = mat(par) if par else np.eye(4)
        R, s, h = np.eye(3), 1 if n.endswith('.L') else -1, J(n)
        inv = P[:3, :3].T
        if n[:-2] == 'upperarm01': R = inv @ rot(P[:3, :3] @ (J('lowerarm01' + n[-2:]) - h), [.07 * s, -1, -.02])
        elif n[:-2] == 'lowerarm01':
            R = inv @ rot(P[:3, :3] @ (J('wrist' + n[-2:]) - h), [.0 * s, -1, .1]) @ axis_rot(P[:3, :3] @ (J('wrist' + n[-2:]) - h), -.55 * s) @ P[:3, :3]
        elif n[:-2] == 'upperleg01': R = inv @ rot(P[:3, :3] @ (J('foot' + n[-2:]) - h), [.012 * s, -1, 0])
        elif n.startswith('finger') and not n.startswith('finger1'):
            d = J(n, 'tail') - h
            palm = np.cross(J('finger2-1' + n[-2:]) - J('finger5-1' + n[-2:]), J('finger3-1' + n[-2:]) - J('wrist' + n[-2:]))
            R = axis_rot(np.cross(d, palm * s), -.55)
        if n[:-2] == 'upperarm01': R = R if par is None else R @ P[:3, :3]
        if n[:-2] == 'upperleg01': R = R @ P[:3, :3]
        T = np.eye(4); T[:3, :3] = R; T[:3, 3] = h - R @ h
        M[n] = P @ T
        return M[n]
    for n in NAMES: mat(n)
    joints = {n: (M[n] @ np.append(J(n), 1))[:3] for n in NAMES}
    return np.array([M[n] for n in NAMES]), joints


def skin(v, w, mats):
    h = np.c_[v, np.ones(len(v))]
    out = np.zeros_like(v)
    for i in np.where(w.any(0))[0]: out += w[:, i:i + 1] * (h @ mats[i].T)[:, :3]
    return out


def spread(m, pin, move, rounds=400):
    """pin: qo'zg'almas nuqtalar, move: {nuqta: siljish}. Oradagilar silliq ergashadi."""
    d = np.zeros_like(m.v); fixed = pin.copy()
    for i, x in move.items(): d[i] = x; fixed[i] = True
    e = np.concatenate([m.tri[:, [0, 1]], m.tri[:, [1, 2]], m.tri[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
    deg = np.maximum(np.bincount(e[:, 0], minlength=len(m.v)), 1)[:, None]
    for _ in range(rounds):
        s = np.zeros_like(d); np.add.at(s, e[:, 0], d[e[:, 1]]); d = np.where(fixed[:, None], d, s / deg)
    return m.v + d


def rim_of(m):
    e = {}
    for f in m.tri:
        for i in range(3):
            k = tuple(sorted((int(f[i]), int(f[(i + 1) % 3])))); e[k] = e.get(k, 0) + 1
    return {p for k, c in e.items() if c == 1 for p in k}


def two_bones(w13):
    o = np.argsort(-w13, 1)[:, :2]
    a, b = w13[np.arange(len(o)), o[:, 0]], w13[np.arange(len(o)), o[:, 1]]
    return o[:, 0], o[:, 1], b / np.maximum(a + b, 1e-9)


def simplify(m, count, lock=None):
    """Kerakli songacha: tiqilib qolsa, yumshoqroq shart bilan qayta urinadi."""
    for flip in (.25, .05, -.2, -.5):
        m = _simplify(m, count, lock, flip)
        if len(m.tri) <= count * 1.03: break
    return m


def _simplify(m, count, lock, flip):
    """Yarim qirra yig'ish (kvadrik xato). uv choklari va chetlari saqlanadi, normallar asl modeldan qoladi."""
    tri, uvi, v = m.tri.copy(), m.uvi.copy(), m.v
    alive = np.ones(len(tri), bool)
    of = {}
    for t, f in enumerate(tri):
        for p in f: of.setdefault(int(p), set()).add(t)
    Q = np.zeros((len(v), 4, 4))
    for f in tri:
        a, b, c = v[f]; n = np.cross(b - a, c - a); l = np.linalg.norm(n)
        if l < 1e-12: continue
        q = np.append(n / l, -(n / l) @ a); q = np.outer(q, q) * l
        for p in f: Q[p] += q
    uvs, edges = {}, {}
    for f, u in zip(tri, uvi):
        for p, q in zip(f, u): uvs.setdefault(int(p), set()).add(int(q))
        for i in range(3):
            e = tuple(sorted((int(f[i]), int(f[(i + 1) % 3])))); edges[e] = edges.get(e, 0) + 1
    rim = {p for e, k in edges.items() if k == 1 for p in e}
    free = {p for p in of if len(uvs[p]) == 1 and p not in rim and not (lock is not None and lock[p])}
    rimfree = {p for p in of if len(uvs[p]) == 1 and p in rim and not (lock is not None and lock[p])}
    border = {e for e, k in edges.items() if k == 1}
    def cost(a, b):
        h = np.append(v[b], 1); d = v[a] - v[b]
        return float(h @ (Q[a] + Q[b]) @ h) + 1e-6 * float(d @ d) + (float(d @ d) * .2 if a in rimfree else 0)
    def nb(a): return {int(p) for t in of[a] for p in tri[t]} - {a}
    heap, ver = [], {}
    def push(a):
        if a not in free and a not in rimfree: return
        ver[a] = ver.get(a, 0) + 1
        for b in nb(a):
            if a in rimfree and tuple(sorted((a, b))) not in border: continue
            heapq.heappush(heap, (cost(a, b), a, b, ver[a]))
    for a in list(of): push(a)
    left = len(tri)
    while heap and left > count:
        _, a, b, k = heapq.heappop(heap)
        if ver.get(a) != k or not of.get(a) or b not in nb(a): continue
        if len(nb(a) & nb(b)) > 2: continue
        shared = of[a] & of[b]
        if not shared: continue
        ub = {int(uvi[t][list(tri[t]).index(b)]) for t in shared}
        if len(ub) != 1: continue
        ok = True
        for t in of[a] - shared:
            p = v[tri[t]].copy(); o = np.cross(p[1] - p[0], p[2] - p[0]); p[list(tri[t]).index(a)] = v[b]; n = np.cross(p[1] - p[0], p[2] - p[0])
            if n @ o < flip * np.linalg.norm(n) * np.linalg.norm(o) or np.linalg.norm(n) < 1e-10: ok = False; break
        if not ok: continue
        around = nb(a)
        for t in shared:
            alive[t] = False; left -= 1
            for p in tri[t]: of[int(p)].discard(t)
        ub = ub.pop()
        if a in rimfree:
            for e in [e for e in ((min(a, x), max(a, x)) for x in around) if e in border]:
                border.discard(e); x = e[0] + e[1] - a
                if x != b: border.add((min(b, x), max(b, x)))
        for t in list(of[a]):
            i = list(tri[t]).index(a); tri[t][i] = b; uvi[t][i] = ub; of[b].add(t)
        of[a] = set(); Q[b] += Q[a]
        for p in around:
            if of.get(p): push(p)
    r = Mesh(m.v, m.uv, tri[alive], uvi[alive], m.w); r.n = m.n
    if hasattr(m, 'D'): r.D = m.D
    return r


def join(parts):
    """Bo'laklarni bitta (pos, normal, uv, suyak) ro'yxatiga yig'adi: bir xil nuqta+uv takrorlanmaydi."""
    P, N, T, B1, B2, BW, I, base = [], [], [], [], [], [], [], 0
    for m in parts:
        key = m.tri.reshape(-1).astype(np.int64) * (len(m.uv) + 1) + m.uvi.reshape(-1)
        u, first, inv = np.unique(key, return_index=True, return_inverse=True)
        p, q = m.tri.reshape(-1)[first], m.uvi.reshape(-1)[first]
        a, b, k = two_bones(m.w[p])
        P.append(m.v[p]); N.append(m.n[p]); T.append(m.uv[q]); B1.append(a); B2.append(b); BW.append(k)
        I.append(inv.reshape(-1, 3) + base); base += len(p)
    return dict(pos=np.concatenate(P), nor=np.concatenate(N), uv=np.concatenate(T), b1=np.concatenate(B1), b2=np.concatenate(B2), w=np.concatenate(BW), idx=np.concatenate(I))
