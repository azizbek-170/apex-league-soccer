'use no memo';
// "Teleko'rsatuv" kamerasi: maydon tribunadan, yuqoridan va qiya burchakdan ko'rinadi (psevdo-3D).
// Hamma narsa bitta perspektiv proyeksiya bilan chiziladi:
//  - maydon, chiziqlar, darvozalar va tribunalar SVG'da bir marta quriladi; kamera harakati faqat viewBox'ni siljitadi;
//  - futbolchilar (sprite), soyalar va to'p har kadrda chuqurlikka qarab kattalashtirib/kichraytirib joylanadi.
// Dvigatel koordinatalari: x = 0 (uzoq chiziq, tribuna tomoni) .. W (yaqin chiziq), y = 0 .. H (bizning jamoa y=0 tomonga hujum qiladi).
import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Line, Path, Pattern, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { animInfo, SpriteFrame } from '@/components/PlayerSpriteAnimator';
import { C } from '@/theme/colors';

import { CHARGE_TIME, type GameState, GOAL_HALF, H, PRED_DT, type Sim, W } from './engine';

export type Cam = { F: number; h: number; dist: number; sin: number; cos: number };

/** Kamera: yaqin chiziqdan `dist` m orqada, `h` m balandlikda, maydon markaziga qaragan. */
export function makeCam(viewW: number, viewH: number): Cam {
  const h = 16;
  const dist = 22;
  const dMid = dist + W / 2;
  const zMid = Math.hypot(h, dMid);
  // markazda ekran eniga ~30 m sig'adi: futbolchilar katta, maydon ekranni to'ldiradi
  const F = Math.min(viewW / 30, viewH / 14) * zMid;
  return { F, h, dist, sin: h / zMid, cos: dMid / zMid };
}

/** Dunyo nuqtasi (x, y, balandlik z) -> rasm koordinatasi (maydon markazi = 0,0) va metrga piksel (k). */
export function project(c: Cam, x: number, y: number, z = 0) {
  const u = H / 2 - y; // o'ngga musbat
  const d = c.dist + (W - x); // kameradan chuqurlik
  const rz = z - c.h;
  const zc = d * c.cos - rz * c.sin;
  const yc = d * c.sin + rz * c.cos;
  return { X: (c.F * u) / zc, Y: (-c.F * yc) / zc, k: c.F / zc };
}

const pt = (c: Cam, x: number, y: number, z = 0) => {
  const p = project(c, x, y, z);
  return `${p.X.toFixed(1)},${p.Y.toFixed(1)}`;
};
const poly = (c: Cam, pts: [number, number, number?][]) =>
  'M' + pts.map(([x, y, z]) => pt(c, x, y, z ?? 0)).join('L') + 'Z';

/** Yerdagi chiziq: perspektivada to'g'ri qalinlikdagi to'rtburchak. */
function groundLine(c: Cam, x1: number, y1: number, x2: number, y2: number, w = 0.12) {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = (-(y2 - y1) / len) * (w / 2);
  const ny = ((x2 - x1) / len) * (w / 2);
  return poly(c, [
    [x1 + nx, y1 + ny],
    [x2 + nx, y2 + ny],
    [x2 - nx, y2 - ny],
    [x1 - nx, y1 - ny],
  ]);
}

/** Yoy/aylana chizig'i (halqa bo'lagi). */
function groundArc(c: Cam, cx: number, cy: number, r: number, a0: number, a1: number, w = 0.12) {
  const n = Math.max(8, Math.round(Math.abs(a1 - a0) * 12));
  const out: [number, number][] = [];
  const inn: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + Math.cos(a) * (r + w / 2), cy + Math.sin(a) * (r + w / 2)]);
    inn.push([cx + Math.cos(a) * (r - w / 2), cy + Math.sin(a) * (r - w / 2)]);
  }
  return poly(c, [...out, ...inn.reverse()]);
}

function buildPitch(c: Cam) {
  const lines: string[] = [];
  const L = (x1: number, y1: number, x2: number, y2: number) => lines.push(groundLine(c, x1, y1, x2, y2));
  // tashqi chiziqlar va o'rta chiziq
  L(0, 0, 0, H);
  L(W, 0, W, H);
  L(0, 0, W, 0);
  L(0, H, W, H);
  L(0, H / 2, W, H / 2);
  lines.push(groundArc(c, W / 2, H / 2, 9.15, 0, Math.PI * 2));
  for (const end of [0, H]) {
    const dir = end === 0 ? 1 : -1;
    const box = (half: number, depth: number) => {
      L(W / 2 - half, end, W / 2 - half, end + dir * depth);
      L(W / 2 + half, end, W / 2 + half, end + dir * depth);
      L(W / 2 - half, end + dir * depth, W / 2 + half, end + dir * depth);
    };
    box(20.15, 16.5);
    box(9.16, 5.5);
    // penalti yoyi (jarima maydonidan tashqaridagi qismi)
    const spot = end + dir * 11;
    const a = Math.acos(5.5 / 9.15);
    const base = dir > 0 ? Math.PI / 2 : -Math.PI / 2; // x o'qi bo'yicha (cos -> x, sin -> y)
    lines.push(groundArc(c, W / 2, spot, 9.15, base - a, base + a));
    lines.push(groundArc(c, W / 2, spot, 0.2, 0, Math.PI * 2, 0.4));
  }
  lines.push(groundArc(c, W / 2, H / 2, 0.2, 0, Math.PI * 2, 0.4));

  // o't yo'laklari (uzunlik bo'ylab almashinadi)
  const stripes: string[] = [];
  const N = 18;
  for (let i = 0; i < N; i++) {
    if (i % 2) continue;
    const y0 = -6 + ((H + 12) * i) / N;
    const y1 = -6 + ((H + 12) * (i + 1)) / N;
    stripes.push(poly(c, [[-4, y0], [-4, y1], [W + 5, y1], [W + 5, y0]]));
  }
  return { lines: lines.join(''), stripes: stripes.join('') };
}

/** Darvoza: ustunlar, to'sin va to'r (3D). `end` = 0 yoki H. */
function Goal({ c, end }: { c: Cam; end: number }) {
  const dir = end === 0 ? -1 : 1; // to'r maydondan tashqariga
  const g0 = W / 2 - GOAL_HALF;
  const g1 = W / 2 + GOAL_HALF;
  const hgt = 2.44;
  const depth = 2.2;
  const back = end + dir * depth;
  const k = project(c, W / 2, end).k;
  const post = Math.max(1.5, k * 0.13);
  const P = (x: number, y: number, z: number) => project(c, x, y, z);
  const net: string[] = [];
  // to'r: orqa devor va yon devorlar bo'ylab ingichka chiziqlar
  for (let i = 0; i <= 8; i++) {
    const x = g0 + ((g1 - g0) * i) / 8;
    const a = P(x, back, 0);
    const b = P(x, back, hgt * 0.85);
    const t = P(x, end, hgt);
    net.push(`M${a.X},${a.Y}L${b.X},${b.Y}L${t.X},${t.Y}`);
  }
  for (let j = 0; j <= 4; j++) {
    const z = (hgt * 0.85 * j) / 4;
    const a = P(g0, end, Math.min(hgt, z * 1.18));
    const b = P(g0, back, z);
    const d = P(g1, back, z);
    const e = P(g1, end, Math.min(hgt, z * 1.18));
    net.push(`M${a.X},${a.Y}L${b.X},${b.Y}L${d.X},${d.Y}L${e.X},${e.Y}`);
  }
  const p00 = P(g0, end, 0);
  const p01 = P(g0, end, hgt);
  const p10 = P(g1, end, 0);
  const p11 = P(g1, end, hgt);
  return (
    <G>
      <Path
        d={poly(c, [[g0, end, hgt], [g0, back, hgt * 0.85], [g1, back, hgt * 0.85], [g1, end, hgt]])}
        fill="#ffffff12"
      />
      <Path d={poly(c, [[g0, back, 0], [g0, back, hgt * 0.85], [g1, back, hgt * 0.85], [g1, back, 0]])} fill="#ffffff1c" />
      <Path d={net.join('')} stroke="#ffffff70" strokeWidth={0.7} fill="none" />
      <Line x1={p00.X} y1={p00.Y} x2={p01.X} y2={p01.Y} stroke="#fff" strokeWidth={post} strokeLinecap="round" />
      <Line x1={p10.X} y1={p10.Y} x2={p11.X} y2={p11.Y} stroke="#fff" strokeWidth={post} strokeLinecap="round" />
      <Line x1={p01.X} y1={p01.Y} x2={p11.X} y2={p11.Y} stroke="#fff" strokeWidth={post} strokeLinecap="round" />
    </G>
  );
}

/** Tribuna bloki: pastki chet (x0, z0) dan yuqori chet (x1, z1) gacha, y0..y1 bo'ylab. */
const standSide = (c: Cam, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) =>
  poly(c, [[x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0]]);
const standEnd = (c: Cam, y0: number, z0: number, y1: number, z1: number, xa: number, xb: number) =>
  poly(c, [[xa, y0, z0], [xa, y1, z1], [xb, y1, z1], [xb, y0, z0]]);

export type Bounds = { minX: number; maxX: number; minY: number; maxY: number };

/** Kamera chegaralari: yaqin chiziq pastdan, tribunalar tepadan chiqib ketmasin. */
export function camBounds(c: Cam): Bounds {
  return {
    // eng chekkada darvoza ekranning o'ng/chap uchdan birida turadi
    minX: project(c, W / 2, H - 8).X,
    maxX: project(c, W / 2, 8).X,
    minY: project(c, -30, H / 2, 20).Y,
    maxY: project(c, W + 7, H / 2).Y,
  };
}

/** Fon shu zichlikda chiziladi va kattalashtiriladi: xotira tejaladi, ko'zga sezilmaydi. */
const BG_SCALE = 0.7;

/**
 * Statik stadion. Bir marta bo'laklarga (kafel) chiziladi, kamera harakatida faqat tayyor rasm siljiydi:
 * har kadrda SVG qayta chizilmaydi, shuning uchun telefonda ham silliq ishlaydi.
 */
export const StadiumBackground = memo(function StadiumBackground({
  c,
  viewW,
  viewH,
  camX,
  camY,
}: {
  c: Cam;
  viewW: number;
  viewH: number;
  camX: number;
  camY: number;
}) {
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, top: 0, transform: [{ translateX: viewW / 2 - camX }, { translateY: viewH / 2 - camY }] }}>
      <StadiumTiles c={c} viewW={viewW} viewH={viewH} />
    </View>
  );
});

const StadiumTiles = memo(function StadiumTiles({ c, viewW, viewH }: { c: Cam; viewW: number; viewH: number }) {
  const b = camBounds(c);
  const x0 = Math.floor(b.minX - viewW / 2) - 2;
  const x1 = Math.ceil(b.maxX + viewW / 2) + 2;
  // kichik ekranda vertikal chegaralar o'rtaga yig'ilishi mumkin
  const mid = (b.minY + b.maxY) / 2;
  const y0 = Math.floor(Math.min(b.minY, mid - viewH / 2)) - 2;
  const y1 = Math.ceil(Math.max(b.maxY, mid + viewH / 2)) + 2;
  const n = Math.max(1, Math.round((x1 - x0) / viewW));
  // 10 ga karrali o'lcham va ustma-ust tushish: bo'laklar orasida chok ko'rinmaydi
  const tw = Math.ceil((x1 - x0) / n / 10) * 10;
  const lap = 10;
  const th = Math.ceil((y1 - y0) / 10) * 10;
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <Svg
          key={i}
          width={(tw + lap) * BG_SCALE}
          height={th * BG_SCALE}
          viewBox={`${x0 + i * tw} ${y0} ${tw + lap} ${th}`}
          style={{
            position: 'absolute',
            left: x0 + i * tw,
            top: y0,
            transformOrigin: '0 0',
            transform: [{ scale: 1 / BG_SCALE }],
          }}>
          <StadiumShapes c={c} />
        </Svg>
      ))}
    </>
  );
});

const StadiumShapes = memo(function StadiumShapes({ c }: { c: Cam }) {
  const pitch = useMemo(() => buildPitch(c), [c]);
  const farBoard = project(c, -3, H / 2, 0);
  const farBoardTop = project(c, -3, H / 2, 0.9);
  const boardFont = Math.max(6, (farBoard.Y - farBoardTop.Y) * 0.72);
  const boards: { x: number; label: string; color: string }[] = [];
  const labels = ['APEX LEAGUE', 'ALS', 'PLAY FAIR', 'APEX LEAGUE', 'ALS 2026', 'GOAL!'];
  const colors = ['#0f3d91', '#b81d3a', '#0f766e', '#6d28d9', '#c2410c', '#0f3d91'];
  for (let i = 0; i < 20; i++) {
    const y = -28 + i * ((H + 56) / 20);
    const a = project(c, -3, y + (H + 56) / 20, 0);
    boards.push({ x: a.X, label: labels[i % labels.length], color: colors[i % colors.length] });
  }
  const boardW = project(c, -3, 0, 0).X - project(c, -3, (H + 56) / 20, 0).X;
  // tunnel / o'rtadagi yo'lak
  const tun = [project(c, -5.2, H / 2 + 4, 1.4), project(c, -5.2, H / 2 - 4, 1.4)];
  const tunTop = project(c, -5.2, H / 2, 4.2);
  return (
    <G>
      <Defs>
        <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#060a16" />
          <Stop offset="1" stopColor="#16213d" />
        </LinearGradient>
        <LinearGradient id="grass" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#2f7d34" />
          <Stop offset="1" stopColor="#3e9a3f" />
        </LinearGradient>
        <LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#000" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#000" stopOpacity="0.05" />
        </LinearGradient>
        <Pattern id="crowd" patternUnits="userSpaceOnUse" width="14" height="9">
          <Rect width="14" height="9" fill="#1d2536" />
          <Circle cx="2.5" cy="3" r="1.7" fill="#d64545" />
          <Circle cx="7" cy="2.6" r="1.6" fill="#e8e1d2" />
          <Circle cx="11.5" cy="3.2" r="1.7" fill="#3f6fd1" />
          <Circle cx="4.8" cy="7.2" r="1.6" fill="#f2c94c" />
          <Circle cx="9.5" cy="7.4" r="1.7" fill="#c75c2c" />
          <Circle cx="13.5" cy="7" r="1.4" fill="#e8e1d2" />
        </Pattern>
      </Defs>
      <Rect x={-20000} y={-20000} width={40000} height={40000} fill="url(#sky)" />

      {/* tribunalar: uzoq tomon va darvozalar ortida */}
      <Path d={standSide(c, -6, 1.6, -34, 22, -30, H + 30)} fill="url(#crowd)" />
      <Path d={standSide(c, -6, 1.6, -34, 22, -30, H + 30)} fill="url(#shade)" />
      <Path d={standSide(c, -34, 22, -36, 25, -32, H + 32)} fill="#0b1120" />
      <Path d={standEnd(c, -7, 1.6, -30, 16, -34, W + 14)} fill="url(#crowd)" />
      <Path d={standEnd(c, H + 7, 1.6, H + 30, 16, -34, W + 14)} fill="url(#crowd)" />
      <Path d={standSide(c, -5.5, 0, -6, 1.6, -30, H + 30)} fill="#2a3346" />
      <Path d={tun.length ? `M${tun[0].X},${tun[0].Y}L${tunTop.X},${tunTop.Y}L${tun[1].X},${tun[1].Y}Z` : ''} fill="#0b1120" />

      {/* maydon atrofi va o't */}
      <Path d={poly(c, [[-5.5, -9], [-5.5, H + 9], [W + 12, H + 9], [W + 12, -9]])} fill="#235f2a" />
      <Path d={poly(c, [[-4, -6], [-4, H + 6], [W + 5, H + 6], [W + 5, -6]])} fill="url(#grass)" />
      <Path d={pitch.stripes} fill="#ffffff10" />

      {/* reklama bortlari (o'zimizning original yozuvlar) */}
      {boards.map((b, i) => (
        <G key={i}>
          <Rect x={b.x} y={farBoardTop.Y} width={boardW - 1} height={farBoard.Y - farBoardTop.Y} fill={b.color} />
          <SvgText
            x={b.x + boardW / 2}
            y={farBoard.Y - (farBoard.Y - farBoardTop.Y) * 0.25}
            fontSize={boardFont}
            fontWeight="bold"
            fill="#fff"
            textAnchor="middle">
            {b.label}
          </SvgText>
        </G>
      ))}

      <Path d={pitch.lines} fill="#ffffffe0" />
      <Goal c={c} end={0} />
      <Goal c={c} end={H} />
    </G>
  );
});

type Look = { phase: number; t: number; stride: number; anim: string; face: number };
/** Har futbolchining animatsiya fazasi: qadam bosib o'tilgan masofaga bog'liq, shuning uchun oyoq sirg'anmaydi. */
const looks = new WeakMap<Sim, Look>();

/** Bir martalik harakatlar davomiyligi (s) va siklik harakatlarda bir metrga to'g'ri keladigan sikl ulushi. */
const ONCE: Record<string, number> = { shoot: 0.42, tackle: 0.75, dive: 0.85, header: 0.4, throw: 0.45 };

function animOf(g: GameState, p: Sim, prev: string): { anim: string; perS: number; perM: number } {
  if (p.action) return { anim: p.action, perS: 1 / ONCE[p.action], perM: 0 };
  const sp = Math.hypot(p.vx, p.vy);
  if (g.phase === 'goal' && g.scorer != null && g.players[g.scorer].team === p.team && !p.isGK && g.phaseT > 0.5) {
    return { anim: 'cheer', perS: sp > 1 ? 0 : 1.4, perM: 0.26 };
  }
  // gisterezis: yurish/yugurish/turish o'rtasida titramaydi
  const sprintAt = prev === 'sprint' ? 3.6 : 4.4;
  const walkAt = prev === 'idle' ? 0.9 : 0.5;
  if (sp <= walkAt) return { anim: 'idle', perS: 0.8, perM: 0 };
  if (sp > sprintAt) return { anim: 'sprint', perS: 0, perM: 0.25 };
  return { anim: 'walk', perS: 0.15, perM: 0.38 };
}

function lookOf(g: GameState, p: Sim) {
  let l = looks.get(p);
  if (!l) {
    l = { phase: p.idx * 1.7, t: g.clock, stride: p.stride, anim: 'idle', face: p.team === 0 ? 1 : -1 };
    looks.set(p, l);
  }
  const dt = Math.max(0, Math.min(0.1, g.clock - l.t));
  const moved = Math.max(0, Math.min(1, p.stride - l.stride));
  l.t = g.clock;
  l.stride = p.stride;
  const { anim, perS, perM } = animOf(g, p, l.anim);
  const once = anim in ONCE;
  const frames = animInfo('match', anim).frames;
  if (anim !== l.anim && once) l.phase = 0;
  l.anim = anim;
  l.phase += dt * perS + moved * perM; // 1 = to'liq sikl
  if (once) l.phase = Math.min(l.phase, 0.99); // bir martalik harakat oxirgi kadrda to'xtaydi
  // ekranda o'ng = -y; qaragan tomoni bo'yicha buriladi
  if (p.hy < -0.25) l.face = 1;
  else if (p.hy > 0.25) l.face = -1;
  return { anim, frame: Math.floor((l.phase % 1) * frames), face: l.face };
}

/** Futbolchilar, soyalar va to'p: chuqurlik bo'yicha tartiblangan, ekran koordinatalarida. */
export function StadiumEntities({
  g,
  c,
  ox,
  oy,
}: {
  g: GameState;
  c: Cam;
  /** rasm koordinatasidan ekranga siljish */
  ox: number;
  oy: number;
}) {
  const ball = g.ball;
  const bg = project(c, ball.x, ball.y);
  const bz = project(c, ball.x, ball.y, ball.z + 0.11);
  const order = [...g.players].sort((a, b) => a.x - b.x);
  const ballDrawn = { v: false };
  const spin = (ball.x - ball.y) * 2.2;
  const items: React.ReactNode[] = [];
  // oshirma pas tushadigan joy belgisi
  if (ball.owner == null && ball.z > 1.2 && !ball.shot && g.pred.length) {
    const i = g.pred.findIndex((q, n) => n > 0 && q.z <= 0.15);
    if (i * PRED_DT > 0.15) {
      const q = project(c, g.pred[i].x, g.pred[i].y);
      items.push(
        <View
          key="land"
          style={[styles.abs, styles.landing, { left: q.X + ox - q.k * 0.9, top: q.Y + oy - q.k * 0.9, width: q.k * 1.8, height: q.k * 1.8, borderRadius: q.k * 0.9 }]}
        />,
      );
    }
  }
  const drawBall = () => {
    ballDrawn.v = true;
    const r = Math.max(3.2, bg.k * 0.24);
    items.push(
      <View
        key="bs"
        style={[styles.abs, styles.shadow, { left: bg.X + ox - r * 1.2, top: bg.Y + oy - r * 0.45, width: r * 2.4, height: r * 0.9, borderRadius: r }]}
      />,
      <View
        key="b"
        style={[styles.abs, styles.ball, { left: bz.X + ox - r, top: bz.Y + oy - r * 2, width: r * 2, height: r * 2, borderRadius: r }]}>
        {/* aylanayotgan to'p: dog'lar yurilgan yo'lga qarab siljiydi */}
        <View style={[styles.ballPatch, { width: r * 0.8, height: r * 0.8, borderRadius: r, left: r * (0.6 + 0.9 * Math.sin(spin)), top: r * (0.6 + 0.5 * Math.cos(spin * 0.8)) }]} />
        <View style={[styles.ballPatch, { width: r * 0.6, height: r * 0.6, borderRadius: r, left: r * (0.7 - 0.9 * Math.sin(spin)), top: r * (0.7 - 0.6 * Math.cos(spin * 0.8)) }]} />
      </View>,
    );
  };
  for (const p of order) {
    if (!ballDrawn.v && p.x > ball.x) drawBall();
    const isMe = p.idx === g.controlled;
    const q = project(c, p.x, p.y);
    const X = q.X + ox;
    const Y = q.Y + oy;
    const spr = q.k * 3.9;
    const { anim, frame, face } = lookOf(g, p);
    // darvozabon sakrashi: gavda yerdan ko'tariladi
    const air = p.action === 'dive' ? Math.sin(Math.PI * Math.min(1, 1 - p.diveT / 0.75)) : 0;
    items.push(
      <View key={p.idx} style={[styles.abs, { left: X, top: Y }]} pointerEvents="none">
        {/* yumshoq soya (projektorlardan qiya) */}
        <View
          style={[
            styles.abs,
            styles.shadow,
            {
              left: -q.k * 0.2,
              top: -q.k * 0.28,
              width: q.k * 1.9,
              height: q.k * 0.55,
              borderRadius: q.k,
              transform: [{ rotate: '-12deg' }],
            },
          ]}
        />
        {isMe ? (
          <View
            style={[
              styles.abs,
              styles.ring,
              { left: -q.k * 0.85, top: -q.k * 0.85, width: q.k * 1.7, height: q.k * 1.7, borderRadius: q.k * 0.85 },
            ]}
          />
        ) : null}
        <SpriteFrame
          sheet="match"
          kit={p.isGK ? 'legend' : p.team === 0 ? 'home' : 'away'}
          anim={anim}
          frame={frame}
          size={spr}
          flip={face < 0}
          style={{ position: 'absolute', left: -spr / 2, top: -spr * 0.96 - air * q.k * 0.7 }}
        />
        {isMe ? (
          <>
            {g.charge?.btn === 'a' ? (
              <View style={[styles.power, { top: -spr * 0.98 - 36 }]}>
                <View
                  style={{
                    height: '100%',
                    width: `${Math.min(1, g.charge.t / CHARGE_TIME) * 100}%`,
                    backgroundColor: g.charge.t / CHARGE_TIME > 0.88 ? C.danger : g.charge.t / CHARGE_TIME > 0.5 ? C.gold : C.accent,
                  }}
                />
              </View>
            ) : null}
            <View style={[styles.marker, { top: -spr * 0.98 - 10, left: -6 }]} />
            <Text numberOfLines={1} style={[styles.name, { top: -spr * 0.98 - 26 }]}>
              {p.number} {p.name}
            </Text>
          </>
        ) : null}
      </View>,
    );
  }
  if (!ballDrawn.v) drawBall();
  return <>{items}</>;
}

/** Mini-xarita: maydon tepadan, futbolchilar nuqtalar. */
export function MiniMap({ g, homeColor, awayColor }: { g: GameState; homeColor: string; awayColor: string }) {
  const mw = 132;
  const mh = (mw * W) / H;
  const sx = (y: number) => ((H - y) / H) * mw;
  const sy = (x: number) => (x / W) * mh;
  return (
    <View style={[styles.mini, { width: mw, height: mh }]} pointerEvents="none">
      <View style={[styles.abs, styles.miniHalf, { left: mw / 2 - 0.5, height: mh }]} />
      <View style={[styles.abs, styles.miniBox, { left: -1, top: mh / 2 - mh * 0.3, height: mh * 0.6, width: mw * 0.16 }]} />
      <View style={[styles.abs, styles.miniBox, { right: -1, top: mh / 2 - mh * 0.3, height: mh * 0.6, width: mw * 0.16 }]} />
      {g.players.map((p) => (
        <View
          key={p.idx}
          style={[
            styles.abs,
            styles.dot,
            {
              left: sx(p.y) - 3,
              top: sy(p.x) - 3,
              backgroundColor: p.team === 0 ? homeColor : awayColor,
              borderColor: p.idx === g.controlled ? '#fff' : '#0008',
              transform: [{ scale: p.idx === g.controlled ? 1.35 : 1 }],
            },
          ]}
        />
      ))}
      <View style={[styles.abs, styles.miniBall, { left: sx(g.ball.y) - 2.5, top: sy(g.ball.x) - 2.5 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  shadow: { backgroundColor: '#00000048' },
  // yerdagi aylana: tik doira perspektivada yassilanadi
  ring: { transform: [{ scaleY: 0.36 }], borderWidth: 3, borderColor: C.accent, backgroundColor: '#3DF5A030' },
  ball: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#1f2937', overflow: 'hidden' },
  ballPatch: { position: 'absolute', backgroundColor: '#1f2937' },
  landing: { transform: [{ scaleY: 0.36 }], borderWidth: 3, borderColor: '#ffffffcc', backgroundColor: '#ffffff26' },
  power: {
    position: 'absolute',
    left: -30,
    width: 60,
    height: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#fff',
    backgroundColor: '#000a',
    overflow: 'hidden',
  },
  marker: {
    position: 'absolute',
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: C.accent,
  },
  name: {
    position: 'absolute',
    width: 120,
    left: -60,
    color: '#fff',
    fontSize: 11,
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: '#000',
    textShadowRadius: 3,
  },
  mini: {
    position: 'absolute',
    bottom: 6,
    opacity: 0.85,
    alignSelf: 'center',
    backgroundColor: '#14532dcc',
    borderWidth: 1.5,
    borderColor: '#ffffffaa',
    borderRadius: 4,
  },
  miniHalf: { top: 0, width: 1, backgroundColor: '#ffffff99' },
  miniBox: { borderWidth: 1, borderColor: '#ffffff99' },
  dot: { width: 6, height: 6, borderRadius: 3, borderWidth: 1 },
  miniBall: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#fff', borderWidth: 1, borderColor: '#000' },
});
