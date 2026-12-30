// O'yin dvigatelining asosi: turlar, o'lchamlar, harakat va to'p fizikasi (UI'ga bog'liq emas).
// Koordinatalar metrda: maydon 68 x 105. Bizning jamoa (team 0) y -> 0 tomonga hujum qiladi.
import type { StatKey } from '@/api/types';

export const W = 68;
export const H = 105;
export const GOAL_HALF = 3.66;
export const GOAL_HEIGHT = 2.44;
export const MATCH_SECONDS = 180; // pace = 1 da 3 daqiqa = 90 o'yin daqiqasi

export type Team = 0 | 1;

export type Sim = {
  team: Team;
  idx: number;
  name: string;
  /** To'liq ism: tashqi ko'rinish shunga bog'langan (eski saqlangan o'yinda yo'q). */
  full?: string;
  number: number;
  position: string;
  rating: number;
  stats: Record<StatKey, number>;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Qaragan tomoni (birlik vektor). */
  hx: number;
  hy: number;
  /** O'yin boshlanishidagi joyi. */
  homeX: number;
  homeY: number;
  /** Sxemadagi o'rni: eni (0..1, dvigatel x bo'yicha) va chuqurligi (0 = himoya, 1 = hujum). */
  slotX: number;
  slotD: number;
  isGK: boolean;
  /** AI maqsadi. */
  tx: number;
  ty: number;
  mul: number;
  /** Himoyachi orqasiga yugurish vaqti. */
  runT: number;
  /** To'pga qayta tegmaslik vaqti. */
  kickCooldown: number;
  tackleCd: number;
  /** Muvozanatni yo'qotgan vaqt (harakatlana olmaydi). */
  stunT: number;
  slideT: number;
  slideHit: boolean;
  /** Darvozabon sakrashi: qolgan vaqt va yo'nalish (x bo'yicha -1 / 1). */
  diveT: number;
  diveDir: number;
  /** To'p oyog'ida turgan vaqt. */
  holdT: number;
  stride: number;
  action: 'shoot' | 'tackle' | 'dive' | 'header' | 'throw' | null;
  actionT: number;
  yellow: number;
  /** Qizil kartochka: maydondan chiqarilgan. */
  off: boolean;
};

export type Ball = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Aylanish: tezlik vektorining burilishi (rad/s). */
  curve: number;
  owner: number | null;
  lastTouch: Team;
  lastKicker: number | null;
  /** Darvozaga zarba uchayapti. */
  shot: boolean;
  /** Oxirgi tepilgandan beri o'tgan vaqt. */
  age: number;
  /** Darvozabon bu zarbaga qo'l tekkizib bo'ldi. */
  gkTried: boolean;
};

export type SetPieceKind = 'throwIn' | 'corner' | 'goalKick' | 'freeKick' | 'penalty';
export type SetPiece = { kind: SetPieceKind; team: Team; taker: number; x: number; y: number; ready: boolean; readyT: number };

export type GameEvent =
  | { type: 'goal'; team: Team; scorer: string; celebration: number }
  | { type: 'half' }
  | { type: 'full' }
  | { type: 'kick' }
  | { type: 'post' }
  | { type: 'save' }
  | { type: 'offside'; team: Team }
  | { type: 'foul'; team: Team }
  | { type: 'card'; red: boolean; team: Team; name: string }
  | { type: 'pens' }
  | { type: 'pen'; team: Team; scored: boolean }
  | { type: 'set'; kind: SetPieceKind; team: Team };

export type Button = 'a' | 'b' | 'c';
export type KickKind = 'shoot' | 'pass' | 'through' | 'lob';

export type TeamStats = { shots: number; onTarget: number; corners: number; fouls: number; offsides: number; ball: number };
export type LogEntry = { min: number; team: Team; name: string; kind: 'goal' | 'yellow' | 'red' };
export type Level = 0 | 1 | 2;

/** Kubokdagi penaltilar seriyasi. marks: 1 = gol, 0 = kirmadi. */
export type Pens = {
  marks: [number[], number[]];
  turn: Team;
  /** Zarbadan keyingi vaqt va keyingi zarbagacha kutish. */
  live: number;
  wait: number;
  scored: boolean;
  /** Seriya boshlangandagi hisob, bayonnoma uzunligi va statistika: penaltilar ularga qo'shilmaydi. */
  score: [number, number];
  log: number;
  stats: [TeamStats, TeamStats];
};

export type GameState = {
  /** Durang bo'lsa penaltilar seriyasi o'ynaladi. */
  cup: boolean;
  pens: Pens | null;
  /** O'yin vaqti necha barobar tez yuradi: 1 = 3 daqiqalik o'yin. */
  pace: number;
  /** Raqib darajasi: 0 oson, 1 o'rta, 2 qiyin. */
  level: Level;
  stats: [TeamStats, TeamStats];
  log: LogEntry[];
  /** Foydalanuvchi sprinti: quvvat 0..1 */
  energy: number;
  /** Fintdan keyingi tezlanish (soniya) va fint oralig'i. */
  burst: number;
  skillCd: number;
  subs: number;
  /** Zaxiradan kirgan futbolchilar (id). */
  used: number[];
  /** Oxirgi gol nishonlash turi. */
  celeb: number;
  players: Sim[];
  ball: Ball;
  score: [number, number];
  time: number; // real soniya
  /** Animatsiya soati: gol va standart holatlarda ham yuradi. */
  clock: number;
  /** Boshqarilayotgan futbolchi (-1: hammasi AI). */
  controlled: number;
  auto: boolean;
  phase: 'play' | 'set' | 'goal';
  phaseT: number;
  set: SetPiece | null;
  /** Goldan keyin kim boshlaydi. */
  nextKick: Team;
  scorer: number | null;
  pausedFor: number;
  half: 1 | 2;
  finished: boolean;
  events: GameEvent[];
  aiTimer: number;
  switchLock: number;
  /** Pas kimga ketayapti. */
  receiver: number | null;
  /** Tugma ushlab turilgan vaqt (zarba kuchi). */
  charge: { btn: Button; t: number } | null;
  /** To'p kelguncha bosilgan harakat: birinchi tegishdayoq bajariladi. */
  buffer: { kind: KickKind; power: number; t: number } | null;
  /** Oxirgi pas paytida ofsaydda turgan futbolchilar. */
  offside: number[];
  /** Hakam hali hushtak chalmagan qoidabuzarlik. */
  foul: { by: number; x: number; y: number; card: 0 | 1 | 2 } | null;
  prev: Record<Button, boolean>;
  /** Bo'sh to'pning kelajakdagi yo'li (PRED_DT qadam bilan). */
  pred: { x: number; y: number; z: number }[];
};

/** Tasodif manbai: testlarda takrorlanadigan qilish mumkin. */
let random: () => number = Math.random;
export const setRandom = (fn: () => number) => {
  random = fn;
};
export const rand = () => random();
export const rnd = (a: number, b: number) => a + random() * (b - a);

export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const other = (t: Team): Team => (t === 0 ? 1 : 0);
/** Hujum yo'nalishi (y bo'yicha). */
export const fwd = (t: Team) => (t === 0 ? -1 : 1);
/** Jamoa hujum qiladigan darvoza chizig'i. */
export const goalY = (t: Team) => (t === 0 ? 0 : H);
/** O'z darvozasidan masofa (0..1). */
export const depthOf = (t: Team, y: number) => (t === 0 ? (H - y) / H : y / H);
export const yAt = (t: Team, depth: number) => (t === 0 ? H * (1 - depth) : H * depth);

export function newBall(): Ball {
  return {
    x: W / 2, y: H / 2, z: 0, vx: 0, vy: 0, vz: 0, curve: 0,
    owner: null, lastTouch: 0, lastKicker: null, shot: false, age: 0, gkTried: false,
  };
}

/** Ofsayd chizig'i (hujum chuqurligida): raqibning oxiridan ikkinchisi, to'p yoki maydon o'rtasi. */
export function offsideLine(g: GameState, team: Team) {
  const d = g.players.filter((o) => o.team !== team && !o.off).map((o) => depthOf(team, o.y)).sort((a, b) => b - a);
  return Math.max(0.5, d[1] ?? 1, depthOf(team, g.ball.y));
}

/** Darvozabon mahorati: umumiy reyting. Boshqa pozitsiyadagi odam darvozada ancha kuchsiz. */
export const keeperSkill = (p: Sim) => clamp(((p.position === 'GK' ? 1 : 0.55) * p.rating) / 100, 0.35, 1.1);

// ---------------------------------------------------------------- futbolchi harakati

export function maxSpeed(p: Sim, time: number) {
  // stamina o'yin oxirida tezlik pasayishini kamaytiradi
  const fatigue = 1 - (time / MATCH_SECONDS) * (0.15 - Math.min(0.13, p.stats.stamina / 1000));
  return (5.2 + (p.stats.speed / 150) * 4.2) * fatigue;
}

/** Tezlikni kerakli vektorga cheklangan tezlanish bilan yaqinlashtiradi; gavda silliq buriladi. */
export function drive(p: Sim, wantX: number, wantY: number, dt: number, boost = 1) {
  const acc = (13 + (p.stats.acceleration / 150) * 11) * boost;
  const dx = wantX - p.vx;
  const dy = wantY - p.vy;
  const d = Math.hypot(dx, dy);
  const m = acc * dt;
  if (d <= m) {
    p.vx = wantX;
    p.vy = wantY;
  } else {
    p.vx += (dx / d) * m;
    p.vy += (dy / d) * m;
  }
  const w = Math.hypot(wantX, wantY);
  if (w > 0.5) face(p, wantX / w, wantY / w, dt);
}

export function face(p: Sim, dx: number, dy: number, dt: number, rate = 11) {
  const cur = Math.atan2(p.hy, p.hx);
  let diff = Math.atan2(dy, dx) - cur;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const a = cur + clamp(diff, -rate * dt, rate * dt);
  p.hx = Math.cos(a);
  p.hy = Math.sin(a);
}

/** Nuqtaga yugurish: yaqinlashganda sekinlashadi. */
export function runTo(p: Sim, tx: number, ty: number, dt: number, time: number, mul = 1, arrive = true) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.25) return drive(p, 0, 0, dt);
  const ms = maxSpeed(p, time) * mul;
  const v = arrive ? Math.min(ms, d * 3) : ms;
  drive(p, (dx / d) * v, (dy / d) * v, dt);
}

// ---------------------------------------------------------------- to'p fizikasi

const G = 9.81;
const ROLL_A = 2.0; // o't qarshiligi
const ROLL_B = 0.25;
const AIR_K = 0.12;
export const PRED_DT = 0.1;

type Body = { x: number; y: number; z: number; vx: number; vy: number; vz: number; curve: number };

export function moveBall(b: Body, dt: number) {
  if (b.z > 0 || b.vz > 0) {
    const k = Math.exp(-AIR_K * dt);
    const a = b.curve * dt;
    const c = Math.cos(a) * k;
    const s = Math.sin(a) * k;
    const vx = b.vx * c - b.vy * s;
    b.vy = b.vx * s + b.vy * c;
    b.vx = vx;
    b.z += b.vz * dt - 0.5 * G * dt * dt;
    b.vz -= G * dt;
    if (b.z <= 0) {
      b.z = 0;
      b.curve *= 0.3;
      if (b.vz < -1.5) {
        b.vz *= -0.5;
        b.vx *= 0.68;
        b.vy *= 0.68;
      } else {
        b.vz = 0;
        b.vx *= 0.92;
        b.vy *= 0.92;
      }
    }
  } else {
    const v = Math.hypot(b.vx, b.vy);
    if (v > 0) {
      const nv = Math.max(0, v - (ROLL_A + ROLL_B * v) * dt);
      b.vx *= nv / v;
      b.vy *= nv / v;
    }
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
}

/** Past pas: `d` metrga `arrive` tezlikda yetib borishi uchun boshlang'ich tezlik va vaqt. */
export function solveGround(d: number, arrive: number) {
  let v = arrive;
  let t = 0;
  const n = Math.max(1, Math.ceil(d));
  const s = d / n;
  for (let i = 0; i < n; i++) {
    v += (ROLL_A / v + ROLL_B) * s;
    t += s / v;
  }
  return { v, t };
}

/** Havodagi to'p: `d` metrni `t` soniyada bosib o'tish uchun gorizontal tezlik. */
export const airSpeed = (d: number, t: number) => (d * AIR_K) / (1 - Math.exp(-AIR_K * t));
export const airTime = (d: number, v: number) => -Math.log(Math.max(0.05, 1 - (d * AIR_K) / v)) / AIR_K;
/** `t` soniyadan keyin `zt` balandlikda bo'lish uchun vertikal tezlik. */
export const liftFor = (z0: number, zt: number, t: number) => (zt - z0) / t + 0.5 * G * t;

export function predict(g: GameState) {
  const { x, y, z, vx, vy, vz, curve } = g.ball;
  const b: Body = { x, y, z, vx, vy, vz, curve };
  const out = g.pred;
  out.length = 0;
  for (let i = 0; i <= 30; i++) {
    out.push({ x: b.x, y: b.y, z: b.z });
    moveBall(b, PRED_DT / 2);
    moveBall(b, PRED_DT / 2);
  }
}

/** Futbolchi bo'sh to'pga eng erta qayerda yetib boradi. */
export function intercept(g: GameState, p: Sim) {
  const ms = maxSpeed(p, g.time);
  for (let i = 0; i < g.pred.length; i++) {
    const q = g.pred[i];
    if (q.z > 1.6) continue;
    const need = Math.max(0, dist(p.x, p.y, q.x, q.y) - 0.7) / ms + 0.08;
    if (need <= i * PRED_DT) return { x: q.x, y: q.y, t: i * PRED_DT };
  }
  const q = g.pred[g.pred.length - 1] ?? g.ball;
  return { x: q.x, y: q.y, t: 3 + dist(p.x, p.y, q.x, q.y) / ms };
}
