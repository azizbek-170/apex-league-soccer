// To'p bilan harakatlar: zarba, past pas, bo'sh joyga pas, oshirma pas, olib qo'yish.
import {
  GOAL_HEIGHT,
  airSpeed, airTime, clamp, depthOf, dist, fwd, type GameState, goalY, GOAL_HALF, H, type KickKind, liftFor, maxSpeed,
  offsideLine, other, predict, rand, rnd, type Sim, solveGround, type Team, W, yAt,
} from './core';

export type Dir = { x: number; y: number } | null;

export const oppsOf = (g: GameState, t: Team) => g.players.filter((o) => o.team !== t);
export const keeperOf = (g: GameState, t: Team) => g.players.find((p) => p.team === t && p.isGK)!;

export function nearestOppDist(g: GameState, team: Team, x: number, y: number) {
  let best = Infinity;
  for (const o of g.players) if (o.team !== team) best = Math.min(best, dist(o.x, o.y, x, y));
  return best;
}

export function gain(g: GameState, p: Sim) {
  const b = g.ball;
  b.owner = p.idx;
  g.offside = [];
  b.lastTouch = p.team;
  b.shot = false;
  b.curve = 0;
  b.vz = 0;
  p.holdT = 0;
  p.runT = 0;
  g.receiver = null;
  if (p.team !== 0) g.buffer = null;
  if (p.team === 0 && !g.auto) g.controlled = p.idx;
}

function release(g: GameState, p: Sim, vx: number, vy: number, vz: number, z0: number, animT: number) {
  const b = g.ball;
  b.owner = null;
  g.offside = [];
  b.vx = vx;
  b.vy = vy;
  b.vz = vz;
  b.z = z0;
  b.curve = 0;
  b.shot = false;
  b.gkTried = false;
  b.age = 0;
  b.lastTouch = p.team;
  b.lastKicker = p.idx;
  p.kickCooldown = 0.45;
  p.action = 'shoot';
  p.actionT = animT;
  g.receiver = null;
  g.charge = null;
  g.buffer = null;
  const v = Math.hypot(vx, vy) || 1;
  p.hx = vx / v;
  p.hy = vy / v;
  g.events.push({ type: 'kick' });
}

/** Zarba. power 0..1: past kuch = past va aniq, katta kuch = tez va baland, 0.9 dan oshsa darvoza ustidan ketishi mumkin. */
export function shoot(g: GameState, p: Sim, power = 0.55, dir: Dir = null, header = false) {
  const b = g.ball;
  const gy = goalY(p.team);
  const skill = clamp(p.stats.shooting / 120, 0.3, 1.1);
  const dy = Math.abs(gy - b.y);
  const gk = keeperOf(g, other(p.team));
  // yo'nalish: joystick darvozaga qaragan bo'lsa o'sha burchak, aks holda darvozabondan uzoq burchak
  let aim = gk.x > W / 2 ? -1 : 1;
  if (Math.abs(gk.x - W / 2) < 0.4) aim = rand() < 0.5 ? -1 : 1;
  aim *= rnd(0.7, 0.92);
  if (dir && dir.y * fwd(p.team) > 0.1) {
    const hit = b.x + (dir.x / Math.abs(dir.y)) * dy;
    aim = clamp((hit - W / 2) / (GOAL_HALF - 0.45), -0.95, 0.95);
  } else if (dir && Math.abs(dir.x) > 0.3) aim = Math.sign(dir.x) * 0.92;
  const d0 = Math.hypot(W / 2 - b.x, dy);
  const pressure = nearestOppDist(g, p.team, p.x, p.y) < 1.6 ? 0.45 : 0;
  const spread = (1.25 - skill) * (0.55 + d0 * 0.055) + pressure + Math.max(0, power - 0.85) * 3;
  const tx = W / 2 + aim * (GOAL_HALF - 0.45) + (rnd(-1, 1) + rnd(-1, 1)) * spread * 0.95;
  let tz = 0.2 + power * 1.75 + Math.max(0, power - 0.88) * 9 + rnd(-1, 1) * spread * 0.4;
  let speed = 16 + power * 12 + skill * 6;
  if (header) {
    speed *= 0.62;
    tz = rnd(0.2, 1.7);
  }
  tz = Math.max(0.12, tz);
  const dx = tx - b.x;
  const sy = gy - b.y;
  const d = Math.hypot(dx, sy) || 1;
  const t = Math.max(0.12, airTime(d, speed));
  // burab zarba: to'p tashqaridan ichkariga qayriladi
  const curve = header || d < 11 ? 0 : clamp((tx - W / 2) / GOAL_HALF, -1, 1) * fwd(p.team) * 0.32 * skill;
  const a = Math.atan2(sy, dx) - (curve * t) / 2;
  release(g, p, Math.cos(a) * speed, Math.sin(a) * speed, liftFor(b.z, tz, t), b.z, 0.4);
  if (header) p.action = 'header';
  b.curve = curve;
  b.shot = true;
  const st = g.stats[p.team];
  st.shots++;
  if (Math.abs(tx - W / 2) < GOAL_HALF && tz < GOAL_HEIGHT) st.onTarget++;
  predict(g);
}

export type PassOption = { mate: Sim; x: number; y: number; d: number; score: number; risk: number };

/** To'p yo'lini raqib kesib o'tishi ehtimoli (0 = ochiq, 1 = yopiq). */
export function laneRisk(g: GameState, team: Team, ax: number, ay: number, bx: number, by: number, time: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  let worst = 0;
  for (const o of g.players) {
    if (o.team === team) continue;
    const t = clamp(((o.x - ax) * dx + (o.y - ay) * dy) / len2, 0, 1);
    if (t < 0.06) continue;
    const off = dist(o.x, o.y, ax + dx * t, ay + dy * t);
    const cover = 0.9 + Math.max(0, t * time - 0.25) * 5.2;
    if (off < cover) worst = Math.max(worst, clamp(1.15 - off / cover, 0, 1));
  }
  return worst;
}

/** Eng yaxshi sherikni tanlaydi. dir berilsa (joystick) yo'nalish hal qiladi, bo'lmasa vaziyat. */
export function choosePass(g: GameState, p: Sim, kind: 'pass' | 'through' | 'lob', dir: Dir): PassOption | null {
  const f = fwd(p.team);
  const [min, max] = kind === 'lob' ? [11, 58] : kind === 'through' ? [6, 38] : [3.5, 40];
  let best: PassOption | null = null;
  const line = g.phase === 'play' ? offsideLine(g, p.team) + 0.002 : 2;
  for (const m of g.players) {
    if (m.team !== p.team || m === p || m.isGK || m.stunT > 0) continue;
    const off = depthOf(m.team, m.y) > line;
    if (off && !dir && rand() < 0.9) continue; // AI ofsayddagi sherikka deyarli bermaydi
    let x = m.x;
    let y = m.y;
    let d = dist(p.x, p.y, x, y);
    if (d < min || d > max) continue;
    let time = 0;
    for (let i = 0; i < 2; i++) {
      time = kind === 'lob' ? lobTime(d) : solveGround(d, 6).t;
      if (kind === 'through') {
        x = m.x + m.vx * 0.3 * time + (W / 2 - m.x) * 0.08;
        y = m.y + f * maxSpeed(m, g.time) * 0.8 * time;
      } else {
        x = m.x + m.vx * time * 0.8;
        y = m.y + m.vy * time * 0.8;
      }
      x = clamp(x, 1.5, W - 1.5);
      y = clamp(y, 2, H - 2);
      d = dist(p.x, p.y, x, y);
    }
    const open = Math.min(9, nearestOppDist(g, p.team, x, y));
    const progress = (y - p.y) * f;
    const risk = kind === 'lob' ? (open < 2 ? 0.6 : 0.15) : laneRisk(g, p.team, p.x, p.y, x, y, time);
    let score: number;
    if (dir) {
      const cos = ((x - p.x) * dir.x + (y - p.y) * dir.y) / (d || 1);
      if (cos < 0.6) continue;
      score = cos * 60 - Math.abs(d - (kind === 'lob' ? 30 : 15)) * 0.35 + open * 0.6 - risk * 7;
    } else {
      score = clamp(progress, -12, 25) * 0.8 + open * 1.4 - risk * 24 - Math.max(0, d - 22) * 0.4;
      if (kind === 'through') score += m.runT > 0 ? 6 : 0;
    }
    if (off) score -= 14;
    // markazdan uzatma: jarima maydonidagi sherik afzal
    if (kind === 'lob' && Math.abs(p.x - W / 2) > 13 && depthOf(p.team, p.y) > 0.72) {
      if (depthOf(p.team, m.y) > 0.83 && Math.abs(m.x - W / 2) < 13) score += 22;
    }
    if (!best || score > best.score) best = { mate: m, x, y, d, score, risk };
  }
  return best;
}

/** Pas paytida ofsaydda turganlarni belgilaydi (aut, burchak va boshqa standart holatlarda qoida ishlamaydi). */
function markOffside(g: GameState, p: Sim) {
  if (g.phase !== 'play') return;
  const line = offsideLine(g, p.team) + 0.003;
  g.offside = g.players.filter((m) => m.team === p.team && m !== p && !m.off && depthOf(m.team, m.y) > line).map((m) => m.idx);
}

const lobTime = (d: number) => clamp(0.75 + d / 38, 0.95, 2.1);

function setReceiver(g: GameState, p: Sim, mate: Sim | null) {
  g.receiver = mate ? mate.idx : null;
  if (mate && p.team === 0 && !g.auto) {
    g.controlled = mate.idx;
    g.switchLock = 0.5;
  }
  predict(g);
}

export function groundPass(g: GameState, p: Sim, kind: 'pass' | 'through', dir: Dir, option?: PassOption | null) {
  const b = g.ball;
  const opt = option ?? choosePass(g, p, kind, dir);
  let tx: number;
  let ty: number;
  if (opt) {
    tx = opt.x;
    ty = opt.y;
  } else {
    // sherik yo'q: qaragan tomonga itarib yuboramiz
    const h = dir ?? { x: p.hx, y: p.hy };
    tx = b.x + h.x * 15;
    ty = b.y + h.y * 15;
  }
  const d = Math.max(1, dist(b.x, b.y, tx, ty));
  const err = (1.15 - clamp(p.stats.passing / 120, 0.3, 1.1)) * 0.1 * (rnd(-1, 1) + rnd(-1, 1));
  const a = Math.atan2(ty - b.y, tx - b.x) + err;
  const v = Math.min(27, solveGround(d, kind === 'through' ? 4.5 : 6.5).v);
  release(g, p, Math.cos(a) * v, Math.sin(a) * v, 0, Math.min(b.z, 0.3), 0.26);
  markOffside(g, p);
  setReceiver(g, p, opt?.mate ?? null);
  return !!opt;
}

/** Oshirma pas yoki jarima maydoniga uzatma. */
export function lob(g: GameState, p: Sim, dir: Dir = null, option?: PassOption | null) {
  const b = g.ball;
  const opt = option ?? choosePass(g, p, 'lob', dir);
  const h = dir ?? { x: p.hx, y: p.hy };
  let tx = opt ? opt.x : b.x + h.x * 28;
  let ty = opt ? opt.y : b.y + h.y * 28;
  const d0 = dist(b.x, b.y, tx, ty);
  const err = (1.15 - clamp(p.stats.passing / 120, 0.3, 1.1)) * d0 * 0.09;
  tx = clamp(tx + rnd(-err, err), 1, W - 1);
  ty = clamp(ty + rnd(-err, err), 1.5, H - 1.5);
  const d = Math.max(2, dist(b.x, b.y, tx, ty));
  const t = lobTime(d);
  const v = airSpeed(d, t);
  release(g, p, ((tx - b.x) / d) * v, ((ty - b.y) / d) * v, liftFor(b.z, 0.5, t), b.z, 0.32);
  markOffside(g, p);
  setReceiver(g, p, opt?.mate ?? null);
  return !!opt;
}

/** Yon chiziqdan qo'l bilan tashlash. */
export function throwIn(g: GameState, p: Sim, dir: Dir) {
  const b = g.ball;
  let best: Sim | null = null;
  let score = -Infinity;
  for (const m of g.players) {
    if (m.team !== p.team || m === p || m.isGK || m.off) continue;
    const d = dist(p.x, p.y, m.x, m.y);
    if (d < 3 || d > 22) continue;
    let s = Math.min(6, nearestOppDist(g, p.team, m.x, m.y)) * 2 + (m.y - p.y) * fwd(p.team) * 0.15 - d * 0.2;
    if (dir) s += (((m.x - p.x) * dir.x + (m.y - p.y) * dir.y) / d) * 25;
    if (s > score) {
      score = s;
      best = m;
    }
  }
  const tx = best ? best.x + best.vx * 0.5 : W / 2;
  const ty = best ? best.y + best.vy * 0.5 : p.y + fwd(p.team) * 5;
  const d = clamp(dist(b.x, b.y, tx, ty), 2, 20);
  const a = Math.atan2(ty - b.y, tx - b.x);
  const t = 0.45 + d / 30;
  const v = airSpeed(d, t);
  release(g, p, Math.cos(a) * v, Math.sin(a) * v, liftFor(1.9, 0.4, t), 1.9, 0.45);
  p.action = 'throw';
  setReceiver(g, p, best);
}

export function kick(g: GameState, p: Sim, kind: KickKind, power: number, dir: Dir) {
  if (kind === 'shoot') shoot(g, p, power, dir);
  else if (kind === 'lob') lob(g, p, dir);
  else groundPass(g, p, kind, dir);
}

/** Tik turib olib qo'yish. true: urinish bo'ldi. */
export function standTackle(g: GameState, p: Sim, boost = 1) {
  const b = g.ball;
  const o = b.owner != null ? g.players[b.owner] : null;
  if (!o || o.team === p.team || o.isGK || p.tackleCd > 0 || p.stunT > 0) return false;
  if (dist(p.x, p.y, b.x, b.y) > 1.15 && dist(p.x, p.y, o.x, o.y) > 1.05) return false;
  const atk = o.stats.control * 0.6 + o.stats.strength * 0.4;
  const def = p.stats.tackling * 0.7 + p.stats.strength * 0.3;
  // orqadan olish qiyin
  const behind = (p.x - o.x) * o.hx + (p.y - o.y) * o.hy < -0.2 ? 0.55 : 1;
  const chance = clamp(0.42 + (def - atk) / 140, 0.12, 0.8) * boost * behind;
  p.action = 'tackle';
  p.actionT = 0.28;
  // foydalanuvchiga biroz yengillik: undan to'pni olish qiyinroq
  const ease = !g.auto && o.idx === g.controlled ? 0.8 : 1;
  if (rand() < chance * ease) {
    o.stunT = 0.35;
    o.kickCooldown = 0.5;
    if (rand() < 0.65) gain(g, p);
    else knock(g, p, p.hx * 5 + rnd(-2, 2), p.hy * 5 + rnd(-2, 2));
    p.tackleCd = 0.4;
  } else {
    p.tackleCd = 0.75;
    p.stunT = 0.28;
    if (rand() < (behind < 1 ? 0.1 : 0.035)) commitFoul(g, p, o, rand() < 0.15 ? 1 : 0);
  }
  return true;
}

/** Qoidabuzarlik: hushtakni dvigatel shu qadam oxirida chaladi. */
function commitFoul(g: GameState, p: Sim, o: Sim, card: 0 | 1 | 2) {
  if (g.phase !== 'play' || g.foul) return;
  o.stunT = Math.max(o.stunT, 0.8);
  g.foul = { by: p.idx, x: g.ball.x, y: g.ball.y, card };
}

/** To'pni urib bo'shatish. */
export function knock(g: GameState, p: Sim, vx: number, vy: number, vz = 0) {
  const b = g.ball;
  b.owner = null;
  g.offside = [];
  b.vx = vx;
  b.vy = vy;
  b.vz = vz;
  b.shot = false;
  b.curve = 0;
  b.age = 0;
  b.lastTouch = p.team;
  g.receiver = null;
  p.kickCooldown = Math.max(p.kickCooldown, 0.15);
  predict(g);
}

/** Sirpanib olish: oldinga otilish, natija `slideContact` da. */
export function slide(g: GameState, p: Sim) {
  if (p.slideT > 0 || p.stunT > 0 || p.isGK) return;
  const b = g.ball;
  const d = dist(p.x, p.y, b.x, b.y);
  let { hx, hy } = p;
  if (d < 6 && d > 0.1) {
    // to'p yaqin bo'lsa unga yo'naltiramiz
    const lead = 0.18;
    const tx = b.x + b.vx * lead - p.x;
    const ty = b.y + b.vy * lead - p.y;
    const l = Math.hypot(tx, ty) || 1;
    hx = tx / l;
    hy = ty / l;
  }
  p.hx = hx;
  p.hy = hy;
  const v = 9 + (p.stats.tackling / 150) * 1.5;
  p.vx = hx * v;
  p.vy = hy * v;
  p.slideT = 0.42;
  p.slideHit = false;
  p.action = 'tackle';
  p.actionT = 0.75;
}

export function slideContact(g: GameState, p: Sim) {
  const b = g.ball;
  if (p.slideHit || b.z > 0.8 || dist(p.x, p.y, b.x, b.y) > 1.15) return;
  const o = b.owner != null ? g.players[b.owner] : null;
  if (o && (o.team === p.team || o.isGK)) return;
  p.slideHit = true;
  if (o) {
    const def = p.stats.tackling;
    const atk = o.stats.control * 0.5 + o.stats.strength * 0.5;
    const behind = (p.x - o.x) * o.hx + (p.y - o.y) * o.hy < -0.2 ? 0.7 : 1;
    if (rand() > clamp(0.68 + (def - atk) / 160, 0.3, 0.92) * behind) {
      // to'pga emas, oyoqqa: orqadan sirpanish deyarli doim jarima, ba'zan kartochka
      const r = rand();
      if (behind < 1 ? r < 0.8 : r < 0.4) {
        const c = rand();
        commitFoul(g, p, o, behind < 1 ? (c < 0.06 ? 2 : c < 0.6 ? 1 : 0) : c < 0.25 ? 1 : 0);
      }
      return;
    }
    o.stunT = 0.55;
    o.kickCooldown = 0.6;
  }
  knock(g, p, p.hx * 7 + rnd(-1.5, 1.5), p.hy * 7 + rnd(-1.5, 1.5));
}

/** Xavfli joydan uzoqqa tepish. */
export function clear(g: GameState, p: Sim) {
  const side = p.x < W / 2 ? -1 : 1;
  const tx = clamp(p.x + side * rnd(2, 16), -3, W + 3);
  const ty = yAt(p.team, clamp(depthOf(p.team, p.y) + 0.4, 0, 0.85));
  const d = dist(g.ball.x, g.ball.y, tx, ty);
  const t = lobTime(d);
  const v = airSpeed(d, t);
  const b = g.ball;
  release(g, p, ((tx - b.x) / d) * v, ((ty - b.y) / d) * v, liftFor(b.z, 0.5, t), b.z, 0.32);
  predict(g);
}
