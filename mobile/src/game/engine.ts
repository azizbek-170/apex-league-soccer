// ALS 11x11 match engine (sof TypeScript, UI'ga bog'liq emas): o'yin oqimi, boshqaruv va to'p bilan aloqa.
// Fizika: core.ts, zarba/pas/olish: actions.ts, futbolchilar aqli: ai.ts.
import type { Player } from '@/api/types';
import { FORMATIONS } from '@/shared/rules';

import { choosePass, clear, type Dir, gain, groundPass, keeperOf, kick, knock, lob, shoot, slide, slideContact, standTackle, throwIn } from './actions';
import { aiSetPiece, possession, runAI } from './ai';
import {
  type Button, clamp, depthOf, dist, drive, face, fwd, type GameState, goalY, GOAL_HALF, GOAL_HEIGHT, H, intercept, keeperSkill, type KickKind, type Level,
  MATCH_SECONDS, maxSpeed, moveBall, newBall, other, type Pens, predict, rand, rnd, runTo, type SetPieceKind, type Sim, type Team, type TeamStats, W,
} from './core';

export * from './core';
export { lob, shoot } from './actions';
export { possession } from './ai';

export const CELEBRATION_COUNT = 6;
export const GOAL_PHASE = 4.2;
/** Zarba kuchi shu vaqtda to'liq to'ladi. */
export const CHARGE_TIME = 0.75;
const THROUGH_HOLD = 0.24;

const NUMBERS: Record<string, number[]> = {
  GK: [1], RB: [2], LB: [3], CB: [4, 5, 15], CDM: [6, 16], CM: [8, 10, 14], CAM: [10, 20], RW: [7], LW: [11], CF: [9, 19],
};

type Slot = { pos: string; x: number; y: number };

/** Formatsiya sloti (x %, y % o'z darvozasidan) -> dvigatel koordinatasi. Hamma o'z yarmidan boshlaydi. */
function slotHome(slot: Slot, team: Team) {
  const x = (slot.x / 100) * W;
  const y = H * (1 - 0.02 - (slot.y / 100) * 0.55);
  return team === 0 ? { x, y } : { x: W - x, y: H - y };
}

/** Futbolkadagi ism: "van Dijk", "De Bruyne", "Vinícius Jr." bo'linib qolmaydi. */
export function surname(full: string) {
  const w = full.split(' ');
  let i = w.length - 1;
  if (i > 0 && /^(jr\.?|junior)$/i.test(w[i])) i--;
  while (i > 0 && /^(van|von|de|di|da|der|den|ter|el|al|mac|le|la)$/i.test(w[i - 1])) i--;
  return w.slice(i).join(' ');
}

function makeSim(p: Player, team: Team, idx: number, slot: Slot, range: [number, number], used: Set<number>): Sim {
  const home = slotHome(slot, team);
  const number = (NUMBERS[slot.pos] ?? [17]).find((n) => !used.has(n)) ?? 12 + idx;
  used.add(number);
  return {
    team, idx, number,
    name: surname(p.name),
    full: p.name,
    position: p.position,
    rating: p.rating,
    stats: p.stats,
    x: home.x, y: home.y, vx: 0, vy: 0,
    hx: 0, hy: fwd(team),
    homeX: home.x, homeY: home.y,
    slotX: home.x / W,
    slotD: clamp((slot.y - range[0]) / Math.max(1, range[1] - range[0]), 0, 1),
    isGK: slot.pos === 'GK',
    tx: home.x, ty: home.y, mul: 0.7,
    runT: 0, kickCooldown: 0, tackleCd: 0, stunT: 0, slideT: 0, slideHit: false, diveT: 0, diveDir: 0,
    holdT: 0, stride: idx, action: null, actionT: 0, yellow: 0, off: false,
  };
}

/** minutes: o'yinning haqiqiy davomiyligi, level: raqib darajasi. */
export type MatchOptions = { minutes?: number; level?: Level; cup?: boolean };

const noStats = (): TeamStats => ({ shots: 0, onTarget: 0, corners: 0, fouls: 0, offsides: 0, ball: 0 });

/** home/away: formatsiya slotlari tartibida 11 futbolchi (GK birinchi). auto: ikkala jamoani ham AI boshqaradi. */
export function createGame(home: Player[], homeFormation: string, away: Player[], awayFormation: string, auto = false, opt: MatchOptions = {}): GameState {
  const players: Sim[] = [];
  const add = (list: Player[], formation: string, team: Team) => {
    const shape = FORMATIONS[formation] ?? FORMATIONS['4-3-3'];
    const ys = shape.filter((s) => s.pos !== 'GK').map((s) => s.y);
    const range: [number, number] = [Math.min(...ys), Math.max(...ys)];
    const used = new Set<number>();
    list.slice(0, shape.length).forEach((p, i) => players.push(makeSim(p, team, players.length, shape[i], range, used)));
  };
  add(home, homeFormation, 0);
  add(away, awayFormation, 1);
  const g: GameState = {
    cup: !!opt.cup, pens: null,
    pace: MATCH_SECONDS / 60 / (opt.minutes ?? MATCH_SECONDS / 60), level: opt.level ?? 1, stats: [noStats(), noStats()], log: [],
    energy: 1, burst: 0, skillCd: 0, subs: 0, used: [], celeb: 0,
    players, ball: newBall(), score: [0, 0], time: 0, clock: 0, controlled: -1, auto,
    phase: 'play', phaseT: 0, set: null, nextKick: 0, scorer: null, pausedFor: 1.2, half: 1, finished: false,
    events: [], aiTimer: 0, switchLock: 0, receiver: null, charge: null, buffer: null, offside: [], foul: null,
    prev: { a: false, b: false, c: false }, pred: [],
  };
  kickoff(g, 0);
  return g;
}

function kickoff(g: GameState, team: Team) {
  g.foul = null;
  g.offside = [];
  for (const p of g.players) {
    if (p.off) continue;
    p.x = p.homeX;
    p.y = p.team === 0 ? Math.max(p.homeY, H / 2 + 2) : Math.min(p.homeY, H / 2 - 2);
    // markaziy aylana: raqiblar 9 m uzoqda
    if (p.team !== team && dist(p.x, p.y, W / 2, H / 2) < 9.5) p.y = H / 2 - fwd(p.team) * 9.5;
    p.vx = p.vy = 0;
    p.hx = 0;
    p.hy = fwd(p.team);
    p.tx = p.x;
    p.ty = p.y;
    p.runT = p.kickCooldown = p.tackleCd = p.stunT = p.slideT = p.diveT = p.actionT = 0;
    p.action = null;
  }
  const striker = g.players
    .filter((p) => p.team === team && !p.isGK && !p.off)
    .reduce((a, b) => (Math.abs(a.homeY - H / 2) <= Math.abs(b.homeY - H / 2) ? a : b));
  striker.x = W / 2;
  striker.y = H / 2 - fwd(team) * 0.7;
  g.ball = newBall();
  g.phase = 'play';
  g.set = null;
  g.scorer = null;
  g.charge = g.buffer = null;
  g.aiTimer = 0;
  gain(g, striker);
  if (!g.auto && team !== 0) g.controlled = nearestMine(g, -1).idx;
}

/** To'pga (o'z darvozasi tomondan) eng yaqin futbolchimiz. */
function nearestMine(g: GameState, except: number) {
  const b = g.ball;
  const score = (p: Sim) => dist(p.x, p.y, b.x, b.y + 1.5) + (p.stunT > 0.2 ? 5 : 0);
  return g.players.filter((p) => p.team === 0 && !p.isGK && !p.off && p.idx !== except).reduce((a, c) => (score(a) <= score(c) ? a : c));
}

/**
 * Boshqaruv. Tugmalar ushlab turilgan holatda beriladi, bosish/qo'yib yuborishni dvigatel o'zi aniqlaydi.
 * To'p bizda: A ushlab kuch yig'ish va qo'yib yuborib zarba; B qisqa = oyoqqa pas, ushlansa = bo'sh joyga pas; C = oshirma pas.
 * To'p raqibda: A = sirpanib olish, B ushlansa = pressing, C = futbolchini almashtirish.
 */
export type Input = { jx: number; jy: number; a?: boolean; b?: boolean; c?: boolean; d?: boolean; run?: boolean };

/** Tugma yozuvlari uchun: hozir hujum tugmalari ishlaydimi. */
export function attackingButtons(g: GameState) {
  if (g.pens) return g.pens.turn === 0;
  if (g.set) return g.set.team === 0;
  const o = g.ball.owner;
  return o != null ? g.players[o].team === 0 : g.receiver != null && g.receiver === g.controlled;
}

/** Fint: yaqindagi himoyachi aldanib qolsa, bir lahza to'xtaydi, biz esa tezlanamiz. */
function trick(g: GameState, me: Sim) {
  g.skillCd = 1.6;
  me.action = 'tackle'; // to'pni oyoq bilan aylantirish harakati
  me.actionT = 0.25;
  let ok = true;
  for (const o of g.players) {
    if (o.team === me.team || o.isGK || o.off || dist(o.x, o.y, me.x, me.y) > 2.8) continue;
    if (rand() < clamp(0.62 + (me.stats.control - o.stats.tackling) / 130, 0.25, 0.9)) {
      o.stunT = Math.max(o.stunT, 0.6);
      o.tackleCd = Math.max(o.tackleCd, 0.8);
    } else ok = false;
  }
  if (ok) g.burst = 0.7;
}

/** Futbolchi almashtirish: o'rni va vazifasi o'sha, odam yangi. */
export function substitute(g: GameState, idx: number, p: Player) {
  const s = g.players[idx];
  if (s.off || g.subs >= MAX_SUBS) return false;
  const used = new Set(g.players.filter((q) => q.team === s.team).map((q) => q.number));
  let number = 12;
  while (used.has(number)) number++;
  Object.assign(s, { name: surname(p.name), full: p.name, position: p.position, rating: p.rating, stats: p.stats, number, yellow: 0 });
  g.subs++;
  g.used.push(p.id);
  return true;
}
export const MAX_SUBS = 5;

function control(g: GameState, dt: number, input: Input) {
  const b = g.ball;
  const held = { a: !!input.a, b: !!input.b, c: !!input.c };
  const down = (k: Button) => held[k] && !g.prev[k];
  const jm = Math.min(1, Math.hypot(input.jx, input.jy));
  const dir: Dir = jm > 0.25 ? { x: input.jx / Math.hypot(input.jx, input.jy), y: input.jy / Math.hypot(input.jx, input.jy) } : null;

  // futbolchini almashtirish (himoyada)
  g.switchLock = Math.max(0, g.switchLock - dt);
  const mineBall = possession(g) === 0;
  if (b.owner == null || g.players[b.owner].team !== 0) {
    if (g.receiver !== g.controlled || g.receiver == null) {
      if (down('c') && !mineBall) {
        g.controlled = nearestMine(g, g.controlled).idx;
        g.switchLock = 1.2;
      } else if (g.switchLock === 0) {
        const cur = g.players[g.controlled];
        const near = nearestMine(g, -1);
        const gap = jm > 0.3 ? 4.5 : 2.5;
        if (cur.isGK || dist(near.x, near.y, b.x, b.y) + gap < dist(cur.x, cur.y, b.x, b.y)) {
          g.controlled = near.idx;
          g.switchLock = 0.35;
        }
      }
    }
  }
  const me = g.players[g.controlled];
  const own = b.owner === me.idx;
  const incoming = b.owner == null && g.receiver === me.idx;

  // tugmalar
  if (own || incoming) {
    const act = (kind: KickKind, power: number) => {
      g.charge = null;
      if (own) kick(g, me, kind, power, dir);
      else g.buffer = { kind, power, t: 2.6 };
    };
    if (g.charge) {
      const c = g.charge;
      c.t += dt;
      if (c.btn === 'a' && (!held.a || c.t > CHARGE_TIME * 1.35)) act('shoot', clamp(c.t / CHARGE_TIME, 0.12, 1));
      else if (c.btn === 'b' && c.t >= THROUGH_HOLD) act('through', 0);
      else if (c.btn === 'b' && !held.b) act('pass', 0);
    } else if (down('a')) g.charge = { btn: 'a', t: 0 };
    else if (down('b')) g.charge = { btn: 'b', t: 0 };
    else if (down('c')) act('lob', 0);
  } else {
    g.charge = null;
    if (down('a')) slide(g, me);
  }

  // harakat
  if (me.stunT <= 0 && me.slideT <= 0 && me.diveT <= 0) {
    const ms = maxSpeed(me, g.time);
    const press = held.b && !own && !incoming && !mineBall;
    const sprint = !!input.run && jm > 0.9 && g.energy > 0.02;
    g.energy = clamp(g.energy + dt * (sprint ? -0.2 : 0.1), 0, 1);
    g.burst = Math.max(0, g.burst - dt);
    g.skillCd = Math.max(0, g.skillCd - dt);
    if (input.d && own && !me.isGK && g.skillCd === 0) trick(g, me);
    const boost = g.burst > 0 && own ? 1.24 : sprint ? 1.13 : 1;
    if (incoming) {
      // pasni kutib olish: to'pga o'zi yuradi, joystick yo'nalishni to'g'rilaydi
      const q = intercept(g, me);
      const d = dist(me.x, me.y, q.x, q.y);
      const far = clamp(d / 3, 0, 1);
      const sx = d > 0.2 ? ((q.x - me.x) / d) * far : 0;
      const sy = d > 0.2 ? ((q.y - me.y) / d) * far : 0;
      const mix = dir ? 0.3 : 0;
      drive(me, (sx * (1 - mix) + (dir?.x ?? 0) * mix) * ms, (sy * (1 - mix) + (dir?.y ?? 0) * mix) * ms, dt, 1.25);
    } else if (dir) {
      const v = ms * (own ? 0.93 : 1.02) * clamp(jm * 1.1, 0.35, 1) * boost;
      drive(me, dir.x * v, dir.y * v, dt, 1.35);
    } else if (press) {
      runTo(me, b.x + b.vx * 0.18, b.y + b.vy * 0.18, dt, g.time, 1, false);
    } else {
      drive(me, 0, 0, dt, 1.2);
      const l = dist(me.x, me.y, b.x, b.y);
      if (!own && l > 1) face(me, (b.x - me.x) / l, (b.y - me.y) / l, dt, 7);
    }
    if (press) standTackle(g, me, 1.1);
    else if (!own && b.owner != null && dir && dist(me.x, me.y, b.x, b.y) < 0.95) standTackle(g, me, 0.8);
  }
  // darvozabon qo'lida to'pni uzoq ushlab turolmaydi
  if (own && me.isGK && me.holdT > 5 && b.owner === me.idx) lob(g, me, null);
  return held;
}

// ---------------------------------------------------------------- standart holatlar

function beginSet(g: GameState, kind: SetPieceKind, team: Team, x: number, y: number) {
  const b = g.ball;
  const near = kind === 'penalty' || (kind === 'freeKick' && dist(x, y, W / 2, goalY(team)) < 30);
  const men = g.players.filter((p) => p.team === team && !p.isGK && !p.off);
  Object.assign(b, { x, y, z: 0, vx: 0, vy: 0, vz: 0, curve: 0, owner: null, shot: false });
  g.receiver = null;
  g.charge = g.buffer = null;
  const taker =
    kind === 'goalKick'
      ? keeperOf(g, team)
      : near
        ? men.reduce((a, c) => (a.stats.shooting >= c.stats.shooting ? a : c)) // eng yaxshi zarbachi tepadi
        : men.reduce((a, c) => (dist(a.x, a.y, x, y) <= dist(c.x, c.y, x, y) ? a : c));
  g.offside = [];
  g.foul = null;
  g.phase = 'set';
  g.phaseT = 0;
  if (kind === 'corner') g.stats[team].corners++;
  g.set = { kind, team, taker: taker.idx, x, y, ready: false, readyT: 0 };
  for (const p of g.players) if (!p.off) p.runT = p.slideT = p.stunT = 0;
  if (team === 0 && !g.auto) g.controlled = taker.idx;
  else if (!g.auto && g.players[g.controlled].isGK) g.controlled = nearestMine(g, -1).idx;
  b.lastTouch = team;
  g.aiTimer = 0;
  g.events.push({ type: 'set', kind, team });
}

function stepSet(g: GameState, dt: number, input: Input) {
  const s = g.set!;
  const p = g.players[s.taker];
  const b = g.ball;
  g.phaseT += dt;
  const back = s.kind === 'throwIn' ? 0 : 0.8;
  const inX = Math.sign(W / 2 - s.x) || 1;
  const direct = s.kind === 'freeKick' || s.kind === 'penalty';
  const gd = dist(s.x, s.y, W / 2, goalY(s.team)) || 1;
  const gx = (W / 2 - s.x) / gd;
  const gy = (goalY(s.team) - s.y) / gd;
  const px = direct ? s.x - gx * 0.9 : s.kind === 'goalKick' ? s.x : s.x - inX * back * 0.5;
  const py = direct ? s.y - gy * 0.9 : s.y - fwd(s.team) * (s.kind === 'goalKick' ? back : 0);
  const settle = s.kind === 'penalty' ? (g.pens ? 1.2 : 3) : direct ? 1.8 : 0.9; // devor va boshqalar joylashguncha
  const user = !g.auto && s.team === 0;
  if (!s.ready) {
    const d = dist(p.x, p.y, px, py);
    if (d < 0.5 || g.phaseT > settle + 1.5) {
      if (g.phaseT > settle) {
        p.x = px;
        p.y = py;
        p.vx = p.vy = 0;
        s.ready = true;
      } else drive(p, 0, 0, dt);
    } else runTo(p, px, py, dt, g.time, Math.max(1.5, d / 9));
    p.hx = direct ? gx : s.kind === 'goalKick' ? 0 : inX;
    p.hy = direct ? gy : s.kind === 'goalKick' ? fwd(s.team) : 0;
  } else {
    s.readyT += dt;
    p.vx = p.vy = 0;
    if (s.kind === 'throwIn') b.z = 1.9;
    const jm = Math.hypot(input.jx, input.jy);
    const dir: Dir = user && jm > 0.25 ? { x: input.jx / jm, y: input.jy / jm } : null;
    if (dir && !direct) face(p, dir.x, dir.y, dt);
    const pressed = (k: Button) => user && !!input[k] && !g.prev[k];
    if (direct && user) {
      // A ushlab kuch yig'iladi, joystick burchakni tanlaydi; B = pas, C = oshirma
      let shot = s.readyT > 9 ? 0.5 : 0;
      if (g.charge) {
        g.charge.t += dt;
        if (!input.a || g.charge.t > CHARGE_TIME * 1.35) shot = clamp(g.charge.t / CHARGE_TIME, 0.15, 1);
      } else if (pressed('a')) g.charge = { btn: 'a', t: 0 };
      if (shot) shoot(g, p, shot, dir);
      else if (s.kind === 'freeKick' && pressed('b')) kick(g, p, 'pass', 0, dir);
      else if (s.kind === 'freeKick' && pressed('c')) lob(g, p, dir);
      else return;
      return kicked(g, p);
    }
    const go = user ? pressed('a') || pressed('b') || pressed('c') || s.readyT > 5 : s.readyT > (direct ? 1.1 : 0.7);
    if (go) {
      if (!user) aiSetPiece(g, p);
      else if (s.kind === 'throwIn') throwIn(g, p, dir);
      else if (pressed('b')) kick(g, p, 'pass', 0, dir);
      else lob(g, p, dir);
      kicked(g, p);
    }
  }
}

/** Standart zarba tepildi: o'yin davom etadi. Penaltida darvozabon bir tomonni oldindan tanlaydi. */
function kicked(g: GameState, p: Sim) {
  // seriyada raqib tepsa, darvozabonni foydalanuvchi boshqaradi (stepPens)
  if (g.set!.kind === 'penalty' && !(g.pens && !g.auto && p.team === 1)) {
    const gk = keeperOf(g, other(p.team));
    const r = rand();
    if (r > 0.15) {
      const guess = rand() < 0.42 + keeperSkill(gk) * 0.12;
      const right = Math.sign(g.ball.vx) || 1;
      gk.diveDir = guess ? right : -right;
      gk.vx = gk.diveDir * rnd(3.2, 5.6);
      gk.vy = 0;
      gk.diveT = 0.75;
      gk.action = 'dive';
      gk.actionT = 0.85;
    }
  }
  p.kickCooldown = 0.8;
  g.phase = 'play';
  g.set = null;
}

/** Hakam: qoidabuzarlikdan keyin jarima zarbasi yoki penalti, kerak bo'lsa kartochka. */
function whistleFoul(g: GameState) {
  const f = g.foul!;
  const by = g.players[f.by];
  const team = other(by.team);
  const gy = goalY(team);
  const inBox = Math.abs(f.y - gy) < 16.5 && Math.abs(f.x - W / 2) < 20.15;
  g.events.push({ type: 'foul', team: by.team });
  g.stats[by.team].fouls++;
  let red = f.card === 2;
  if (f.card === 1 && ++by.yellow >= 2) red = true;
  if (f.card) g.log.push({ min: minuteOf(g), team: by.team, name: by.name, kind: red ? 'red' : 'yellow' });
  if (red) {
    by.off = true;
    by.x = by.tx = by.homeX = -400;
    by.vx = by.vy = by.slideT = by.actionT = 0;
    by.action = null;
    by.stunT = by.kickCooldown = 1e9;
  }
  if (inBox) beginSet(g, 'penalty', team, W / 2, gy - fwd(team) * 11);
  else beginSet(g, 'freeKick', team, clamp(f.x, 0.5, W - 0.5), clamp(f.y, 1, H - 1));
  if (g.controlled === by.idx) g.controlled = nearestMine(g, by.idx).idx;
  if (f.card) g.events.push({ type: 'card', red, team: by.team, name: by.name });
}

/** Raqiblar standart holatda to'pdan uzoq turadi. */
function keepAway(g: GameState) {
  const s = g.set!;
  const r = s.kind === 'throwIn' ? 3 : 9;
  for (const p of g.players) {
    if (p.team === s.team || p.off || (p.isGK && s.kind === 'penalty')) continue;
    const d = dist(p.x, p.y, s.x, s.y);
    if (d >= r || d === 0) continue;
    p.x += ((p.x - s.x) / d) * Math.min(0.15, r - d);
    p.y += ((p.y - s.y) / d) * Math.min(0.15, r - d);
  }
}

// ---------------------------------------------------------------- to'p

function scoreGoal(g: GameState, team: Team) {
  const b = g.ball;
  g.score[team] += 1;
  if (!b.shot) {
    g.stats[team].shots++;
    g.stats[team].onTarget++;
  }
  let who = b.lastKicker != null ? g.players[b.lastKicker] : null;
  if (!who || who.team !== team) {
    who = g.players.filter((p) => p.team === team && !p.isGK && !p.off).reduce((a, c) => (dist(a.x, a.y, b.x, b.y) <= dist(c.x, c.y, b.x, b.y) ? a : c));
  }
  if (b.owner != null) {
    b.vx = g.players[b.owner].vx;
    b.vy = g.players[b.owner].vy;
  }
  b.owner = null;
  b.shot = false;
  b.curve = 0;
  g.phase = 'goal';
  g.phaseT = 0;
  g.scorer = who.idx;
  g.nextKick = other(team);
  g.receiver = null;
  g.charge = g.buffer = null;
  g.log.push({ min: minuteOf(g), team, name: who.name, kind: 'goal' });
  g.celeb = Math.floor(Math.random() * CELEBRATION_COUNT);
  g.events.push({ type: 'goal', team, scorer: who.name, celebration: g.celeb });
}

/** Gol bo'ldi: to'p to'rda, muallif burchak bayrog'iga yuguradi, sheriklar quvib boradi. */
function stepGoal(g: GameState, dt: number) {
  const b = g.ball;
  g.phaseT += dt;
  moveBall(b, dt);
  const end = b.y < H / 2 ? 0 : H;
  const depth = Math.abs(b.y - end);
  if (depth > 1.9) {
    b.y = end + (end === 0 ? -1.9 : 1.9);
    b.vy *= -0.12;
    b.vx *= 0.3;
  }
  if (Math.abs(b.x - W / 2) > GOAL_HALF - 0.2) {
    b.x = W / 2 + Math.sign(b.x - W / 2) * (GOAL_HALF - 0.2);
    b.vx *= -0.15;
  }
  if (b.z > 2.1) {
    b.z = 2.1;
    b.vz = Math.min(0, b.vz);
  }
  const hero = g.players[g.scorer!];
  for (const p of g.players) {
    if (p.off) continue;
    p.actionT = Math.max(0, p.actionT - dt);
    if (p.actionT === 0) p.action = null;
    if (p.diveT > 0 || p.slideT > 0) {
      p.diveT = Math.max(0, p.diveT - dt);
      p.slideT = Math.max(0, p.slideT - dt);
      drive(p, 0, 0, dt);
    } else if (p === hero) runTo(p, hero.x < W / 2 ? 5 : W - 5, end + (end === 0 ? 5 : -5), dt, g.time, 0.95);
    else if (p.team === hero.team && !p.isGK && depthOf(p.team, p.y) > 0.45) {
      const d = dist(p.x, p.y, hero.x, hero.y);
      if (d > 2.2) runTo(p, hero.x, hero.y, dt, g.time, 0.9);
      else drive(p, 0, 0, dt);
    } else drive(p, 0, 0, dt);
  }
  integrate(g, dt);
  if (g.phaseT >= GOAL_PHASE) {
    kickoff(g, g.nextKick);
    g.pausedFor = 0.6;
  }
}

function integrate(g: GameState, dt: number) {
  const ps = g.players;
  for (const p of ps) {
    if (p.off) continue;
    p.stride += Math.hypot(p.vx, p.vy) * dt;
    p.x = clamp(p.x + p.vx * dt, -1, W + 1);
    p.y = clamp(p.y + p.vy * dt, -1.2, H + 1.2);
  }
  // gavdalar bir-biridan o'tib ketmaydi, kuchlisi ko'proq joyida qoladi
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i];
      const c = ps[j];
      const dx = c.x - a.x;
      const dy = c.y - a.y;
      if (Math.abs(dx) > 0.75 || Math.abs(dy) > 0.75) continue;
      const d = Math.hypot(dx, dy);
      if (d >= 0.75 || d < 1e-6) continue;
      const push = (0.75 - d) * 0.5;
      const share = c.stats.strength / (a.stats.strength + c.stats.strength);
      a.x -= (dx / d) * push * share;
      a.y -= (dy / d) * push * share;
      c.x += (dx / d) * push * (1 - share);
      c.y += (dy / d) * push * (1 - share);
    }
  }
}

/** To'pni olib yurish: to'p oyoq oldida, har qadamda oldinga itariladi; burilganda gavda atrofida aylanadi. */
function dribble(g: GameState, o: Sim, dt: number) {
  const b = g.ball;
  o.holdT += dt;
  if (o.isGK) {
    b.x = o.x + o.hx * 0.35;
    b.y = o.y + o.hy * 0.35;
    b.z = 1.1;
    b.vx = o.vx;
    b.vy = o.vy;
    return false;
  }
  const sp = Math.hypot(o.vx, o.vy);
  const lead = 0.5 + sp * 0.055 + (sp > 2 ? 0.05 * sp * (0.5 + 0.5 * Math.sin(o.stride * 1.9)) : 0);
  let tx = clamp(o.x + o.hx * lead, 0.15, W - 0.15);
  let ty = o.y + o.hy * lead;
  const mouth = Math.abs(tx - W / 2) < GOAL_HALF - 0.15;
  if (!mouth) ty = clamp(ty, 0.15, H - 0.15);
  if (!mouth) o.y = clamp(o.y, 0.2, H - 0.2);
  const dx = tx - b.x;
  const dy = ty - b.y;
  const d = Math.hypot(dx, dy);
  const m = (sp + 6.5) * dt;
  if (d > m) {
    tx = b.x + (dx / d) * m;
    ty = b.y + (dy / d) * m;
  }
  b.vx = o.vx;
  b.vy = o.vy;
  b.x = tx;
  b.y = ty;
  b.z = Math.max(0, b.z - 5 * dt);
  if (b.y < -0.1 || b.y > H + 0.1) {
    b.lastKicker = o.idx;
    scoreGoal(g, b.y < 0 ? 0 : 1);
    return true;
  }
  return false;
}

function keeperContact(g: GameState, p: Sim) {
  const b = g.ball;
  if (p.kickCooldown > 0) return false;
  const boxY = Math.abs(b.y - goalY(other(p.team)));
  if (boxY > 16.5 || Math.abs(b.x - W / 2) > 20.15) return false;
  const skill = keeperSkill(p);
  const speed = Math.hypot(b.vx, b.vy);
  if (b.shot) {
    if (b.gkTried || Math.abs(b.y - p.y) > 0.45) return false;
    const reach = p.diveT > 0 ? 1.35 : 0.8;
    const off = Math.abs(b.x - p.x);
    if (off > reach || b.z > (p.diveT > 0 ? 2.15 : 2.5)) return false;
    b.gkTried = true;
    const q = off / reach;
    const saveP = clamp(1 - q * 0.36 - Math.max(0, speed - 19) * 0.022 + (skill - 0.7) * 0.3, 0.15, 0.97);
    if (rand() > saveP) {
      b.vx *= 0.9;
      b.vy *= 0.9;
      return false;
    }
    g.events.push({ type: 'save' });
    if (speed < 17 || (q < 0.35 && rand() < 0.4)) {
      gain(g, p);
      return true;
    }
    // qaytaradi: yon tomonga yoki burchakka
    const side = Math.sign(b.x - p.x) || 1;
    const away = fwd(p.team);
    knock(g, p, side * rnd(4, 10), away * rnd(-34, 0), rnd(0.5, 3.5));
    p.kickCooldown = 0.5;
    return true;
  }
  if (b.z < 2.5 && dist(p.x, p.y, b.x, b.y) < 1.15) {
    const from = b.lastKicker != null ? g.players[b.lastKicker] : null;
    if (from && from !== p && from.team === p.team && b.lastTouch === p.team && b.z < 0.8) {
      // sherik ataylab bergan pasni qo'l bilan olish mumkin emas: oyog'i bilan o'ynaydi
      const opt = choosePass(g, p, 'pass', null);
      if (opt && opt.risk < 0.2) groundPass(g, p, 'pass', null, opt);
      else clear(g, p);
      return true;
    }
    gain(g, p);
    return true;
  }
  return false;
}

/** Bo'sh to'pga tegish: qabul qilish, to'sish, bosh bilan urish. */
function contacts(g: GameState) {
  const b = g.ball;
  const speed = Math.hypot(b.vx, b.vy);
  let best: Sim | null = null;
  let bd = 0.95;
  for (const p of g.players) {
    if (p.isGK && keeperContact(g, p)) return;
    if (p.kickCooldown > 0 || p.stunT > 0 || p.slideT > 0 || p.diveT > 0) continue;
    if (b.shot && b.lastTouch === p.team) continue; // o'z jamoasining zarbasini to'smaydi
    // tez o'tayotgan pasni kesib olish qiyin: yetib borish masofasi qisqaradi
    const passing = g.receiver != null && g.players[g.receiver].team !== p.team;
    const d = dist(p.x, p.y, b.x, b.y) + (g.receiver === p.idx ? -0.2 : passing ? clamp((speed - 7) * 0.045, 0, 0.45) : 0);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  if (!best || b.z > 2.25) return;
  const p = best;
  if (g.offside.includes(p.idx)) {
    const at = [clamp(p.x, 1, W - 1), clamp(p.y, 1, H - 1)];
    beginSet(g, 'freeKick', other(p.team), at[0], at[1]);
    g.events.push({ type: 'offside', team: p.team });
    g.stats[p.team].offsides++;
    return;
  }
  const inc = Math.hypot(b.vx - p.vx, b.vy - p.vy);
  const isUser = p.idx === g.controlled;

  if (b.shot) {
    // gavda bilan to'sish
    p.kickCooldown = 0.35;
    if (b.z < 1.8 && bd < 0.6 && rand() < 0.65) knock(g, p, rnd(-7, 7), b.vy * rnd(-0.2, 0.85), rnd(1, 5));
    return;
  }

  if (b.z > 1.25) {
    const dGoal = dist(p.x, p.y, W / 2, goalY(p.team));
    const want = isUser ? g.buffer?.kind === 'shoot' : dGoal < 13;
    if (want && dGoal < 20) {
      shoot(g, p, 0.5, null, true);
      return;
    }
    if (depthOf(p.team, p.y) < 0.3 && g.receiver !== p.idx) {
      knock(g, p, rnd(-6, 6), fwd(p.team) * rnd(9, 14), rnd(3, 5));
      p.action = 'header';
      p.actionT = 0.4;
      p.kickCooldown = 0.5;
      return;
    }
    if (b.z > 1.75) return; // hali baland: tushishini kutadi
  }

  // birinchi tegishda pas yoki zarba
  if (isUser && g.buffer && inc < 26) {
    const buf = g.buffer;
    gain(g, p);
    g.buffer = null;
    b.z = Math.min(b.z, 0.6);
    const dir = userDir;
    kick(g, p, buf.kind, buf.power, dir);
    return;
  }

  const limit = 12 + (p.stats.control / 150) * 16 + (g.receiver === p.idx ? 6 : 0);
  if (inc > limit * rnd(0.85, 1.25)) {
    // og'ir qabul: to'p oyoqdan qochadi
    knock(g, p, b.vx * 0.3 + p.vx * 0.6 + rnd(-1.5, 1.5), b.vy * 0.3 + p.vy * 0.6 + rnd(-1.5, 1.5));
    p.kickCooldown = 0.22;
    return;
  }
  const charge = g.charge;
  gain(g, p);
  if (isUser) g.charge = charge; // kuch yig'ish davom etadi
}

let userDir: Dir = null;

function stepBall(g: GameState, dt: number) {
  const b = g.ball;
  if (b.owner != null) {
    const o = g.players[b.owner];
    dribble(g, o, dt);
    return;
  }
  const px = b.x;
  const py = b.y;
  const pz = b.z;
  b.age += dt;
  moveBall(b, dt);

  // darvoza chizig'i
  if ((b.y <= 0 && py > 0) || (b.y >= H && py < H)) {
    const end = b.y <= 0 ? 0 : H;
    const t = (end - py) / (b.y - py || 1);
    const x = px + (b.x - px) * t;
    const z = pz + (b.z - pz) * t;
    const off = Math.abs(x - W / 2);
    const R = 0.17;
    const post = Math.abs(off - GOAL_HALF) < R && z < GOAL_HEIGHT + R;
    const bar = Math.abs(z - GOAL_HEIGHT) < R && off < GOAL_HALF + R;
    if (post || bar) {
      b.x = x;
      b.y = end === 0 ? 0.05 : H - 0.05;
      b.vy *= -0.55;
      if (post) b.vx = Math.sign(x - W / 2) * Math.sign(off - GOAL_HALF || 1) * rnd(1, 5);
      if (bar) b.vz = z > GOAL_HEIGHT ? 3 : -2;
      b.shot = false;
      b.curve = 0;
      g.receiver = null;
      predict(g);
      g.events.push({ type: 'post' });
      return;
    }
    if (off < GOAL_HALF && z < GOAL_HEIGHT) return scoreGoal(g, end === 0 ? 0 : 1);
  }
  if (b.y < -0.11 || b.y > H + 0.11) {
    const defending: Team = b.y < 0 ? 1 : 0;
    const end = b.y < 0 ? 0 : H;
    const inn = end === 0 ? 1 : -1;
    const side = b.x < W / 2 ? 0 : 1;
    if (b.lastTouch === defending) beginSet(g, 'corner', other(defending), side ? W - 0.4 : 0.4, end + inn * 0.4);
    else beginSet(g, 'goalKick', defending, W / 2 + (side ? 5 : -5), end + inn * 5.2);
    return;
  }
  if (b.x < -0.11 || b.x > W + 0.11) {
    beginSet(g, 'throwIn', other(b.lastTouch), b.x < 0 ? 0.1 : W - 0.1, clamp(b.y, 1, H - 1));
    return;
  }
  contacts(g);
}

// ---------------------------------------------------------------- penaltilar seriyasi

const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);

/** G'olib aniqlangan bo'lsa jamoa, aks holda null: 5 tadan, keyin birinchi farqqacha. */
export function pensWinner([a, b]: Pens['marks']): Team | null {
  const rounds = Math.max(5, a.length, b.length);
  if (sum(a) > sum(b) + rounds - b.length) return 0;
  if (sum(b) > sum(a) + rounds - a.length) return 1;
  return null;
}

function startPens(g: GameState) {
  g.pens = {
    marks: [[], []], turn: rand() < 0.5 ? 0 : 1, live: 0, wait: 0, scored: false,
    score: [...g.score], log: g.log.length, stats: JSON.parse(JSON.stringify(g.stats)),
  };
  g.events.push({ type: 'pens' });
  g.pausedFor = 1.5;
  nextPen(g);
}

/** Keyingi zarba: hamma markazda, tepuvchi va darvozabon joyida. Chizishda ikkala jamoa bitta darvozaga tepadi. */
function nextPen(g: GameState) {
  const P = g.pens!;
  const team = P.turn;
  const m = team === 0 ? 1 : -1;
  const own = goalY(team);
  const f = fwd(team);
  P.live = P.wait = 0;
  const order = g.players.filter((p) => p.team === team && !p.isGK && !p.off).sort((a, b) => b.stats.shooting - a.stats.shooting);
  const taker = order[P.marks[team].length % order.length];
  const gk = keeperOf(g, other(team));
  const spot = own - f * 11;
  const line = [0, 0];
  for (const p of g.players) {
    if (p.off) continue;
    const k = line[p.team]++;
    p.x = W / 2 + m * (p.team === 0 ? -1 : 1) * (4 + k * 1.1);
    p.y = H / 2;
    p.vx = p.vy = p.runT = p.kickCooldown = p.tackleCd = p.stunT = p.slideT = p.diveT = p.actionT = 0;
    p.action = null;
    p.hx = 0;
    p.hy = f;
  }
  const others = keeperOf(g, team);
  others.x = W / 2 + m * 21;
  others.y = own - f * 15;
  taker.x = W / 2 - m * 0.8;
  taker.y = spot - f * 3.2;
  gk.x = W / 2;
  gk.y = own - f * 0.35;
  gk.hy = -f;
  beginSet(g, 'penalty', team, W / 2, spot);
  g.events.pop(); // har zarbada "Penalti" yozuvi chiqmaydi
  g.ball.gkTried = false;
  g.set!.taker = taker.idx;
  if (!g.auto) g.controlled = team === 0 ? taker.idx : gk.idx;
}

function stepPens(g: GameState, dt: number, input: Input) {
  const P = g.pens!;
  const b = g.ball;
  const gk = keeperOf(g, other(P.turn));
  for (const p of g.players) {
    if (p.off) continue;
    p.actionT = Math.max(0, p.actionT - dt);
    if (p.actionT === 0) p.action = null;
    if (p.diveT > 0) {
      p.diveT = Math.max(0, p.diveT - dt);
      if (p.diveT < 0.35) p.vx *= Math.exp(-6 * dt);
    } else if (p.idx !== g.set?.taker) drive(p, 0, 0, dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  if (g.phase === 'set') {
    const taker = g.set!.taker;
    stepSet(g, dt, input);
    if (!g.set) g.scorer = taker;
    g.prev = { a: !!input.a, b: !!input.b, c: !!input.c };
    return;
  }
  if (P.wait > 0) {
    if (b.owner != null) dribble(g, g.players[b.owner], dt);
    else {
      moveBall(b, dt);
      const end = goalY(P.turn);
      if (P.scored && Math.abs(b.y - end) > 1.9) {
        b.y = end + fwd(P.turn) * 1.9;
        b.vy *= -0.12;
        b.vx *= 0.3;
      }
      if (P.scored) b.x = clamp(b.x, W / 2 - GOAL_HALF + 0.2, W / 2 + GOAL_HALF - 0.2);
    }
    if ((P.wait -= dt) > 0) return;
    if (pensWinner(P.marks) != null) {
      g.stats = P.stats;
      g.finished = true;
      g.events.push({ type: 'full' });
      return;
    }
    P.turn = other(P.turn);
    return nextPen(g);
  }
  P.live += dt;
  if (P.turn === 1 && !g.auto && P.live < 0.35 && gk.action !== 'dive' && Math.abs(input.jx) > 0.3) {
    gk.diveDir = Math.sign(input.jx);
    gk.vx = gk.diveDir * (4.9 + keeperSkill(gk));
    gk.diveT = 0.75;
    gk.action = 'dive';
    gk.actionT = 0.85;
  }
  const was = { ...b };
  const n = g.events.length;
  stepBall(g, dt);
  g.events.push(...g.events.splice(n).filter((e) => e.type === 'save' || e.type === 'post'));
  const scored = (g.phase as string) === 'goal';
  const over = scored || (g.phase as string) === 'set' || b.owner != null || P.live > 2 || (b.lastTouch !== P.turn && P.live > 0.9);
  if (!over) return;
  // chiziqdan chiqqan to'p burchakka "sakramasin"; gol hisobga emas, seriyaga yoziladi
  if (!scored && b.owner == null) Object.assign(b, was);
  g.phase = 'play';
  g.set = null;
  g.score = [...P.score];
  g.log.length = P.log;
  P.scored = scored;
  P.marks[P.turn].push(scored ? 1 : 0);
  P.wait = 2.4;
  g.celeb = 5;
  g.events.push({ type: 'pen', team: P.turn, scored });
}

export function step(g: GameState, dt: number, input: Input) {
  if (!(dt > 0)) return;
  if (g.finished) return;
  g.clock += dt;
  if (g.pausedFor > 0) {
    g.pausedFor -= dt;
    return;
  }
  if (g.pens) return stepPens(g, dt, input);
  if (g.phase === 'goal') return stepGoal(g, dt);

  if (g.phase === 'play') {
    g.time += dt * g.pace;
    g.stats[possession(g)].ball += dt;
    // muhim hujum paytida hushtak chalinmaydi (ko'pi bilan 4 soniya)
    const hot = depthOf(possession(g), g.ball.y) > 0.72 || g.ball.shot;
    const over = (limit: number) => g.time >= limit && (!hot || g.time >= limit + 4 * g.pace);
    if (g.half === 1 && over(MATCH_SECONDS / 2)) {
      g.half = 2;
      g.events.push({ type: 'half' });
      g.pausedFor = 2;
      kickoff(g, 1);
      return;
    }
    if (g.half === 2 && over(MATCH_SECONDS)) {
      if (g.cup && g.score[0] === g.score[1]) return startPens(g);
      g.finished = true;
      g.events.push({ type: 'full' });
      return;
    }
  }

  for (const p of g.players) {
    p.kickCooldown = Math.max(0, p.kickCooldown - dt);
    p.tackleCd = Math.max(0, p.tackleCd - dt);
    p.runT = Math.max(0, p.runT - dt);
    p.actionT = Math.max(0, p.actionT - dt);
    if (p.actionT === 0) p.action = null;
    if (p.stunT > 0) {
      p.stunT = Math.max(0, p.stunT - dt);
      drive(p, 0, 0, dt, 0.7);
    }
    if (p.diveT > 0) {
      p.diveT = Math.max(0, p.diveT - dt);
      if (p.diveT < 0.35) p.vx *= Math.exp(-6 * dt);
      if (p.diveT === 0) p.stunT = 0.3;
    }
    if (p.slideT > 0) {
      p.slideT = Math.max(0, p.slideT - dt);
      p.vx *= Math.exp(-2 * dt);
      p.vy *= Math.exp(-2 * dt);
      if (g.phase === 'play') slideContact(g, p);
      if (p.slideT === 0) {
        p.stunT = p.slideHit ? 0.2 : 0.45;
        p.tackleCd = 0.6;
      }
    }
  }
  if (g.buffer) {
    g.buffer.t -= dt;
    if (g.buffer.t <= 0) g.buffer = null;
  }

  const jm = Math.hypot(input.jx, input.jy);
  userDir = jm > 0.25 ? { x: input.jx / jm, y: input.jy / jm } : null;
  let held = { a: false, b: false, c: false };
  if (g.phase === 'set') {
    runAI(g, dt, held);
    stepSet(g, dt, input);
    if (g.set) keepAway(g);
    if (!g.auto && g.set && g.set.team !== 0) {
      // raqib to'pni o'yinga kiritguncha ham yurish mumkin
      const me = g.players[g.controlled];
      const v = maxSpeed(me, g.time);
      drive(me, (userDir?.x ?? 0) * v, (userDir?.y ?? 0) * v, dt);
    }
  } else {
    if (g.ball.owner == null && g.aiTimer - dt <= 0) predict(g);
    if (!g.auto) held = control(g, dt, input);
    runAI(g, dt, held);
  }
  g.prev = { a: !!input.a, b: !!input.b, c: !!input.c };
  integrate(g, dt);
  if (g.phase === 'play') stepBall(g, dt);
  if (g.foul) {
    if (g.phase === 'play') whistleFoul(g);
    else g.foul = null;
  }
}

export function minuteOf(g: GameState) {
  return Math.min(90, Math.floor((g.time / MATCH_SECONDS) * 90));
}
