// ALS 11x11 match engine (sof TypeScript, UI'ga bog'liq emas).
// Koordinatalar metrda: maydon 68 x 105. Bizning jamoa (team 0) yuqoriga (y -> 0) hujum qiladi.
import type { Player, StatKey } from '@/api/types';
import { FORMATIONS } from '@/shared/rules';

export const W = 68;
export const H = 105;
export const GOAL_HALF = 3.66;
export const MATCH_SECONDS = 180; // real vaqt: 3 daqiqa = 90 o'yin daqiqasi

export type Team = 0 | 1;

export type Sim = {
  team: Team;
  idx: number;
  name: string;
  number: number;
  position: string;
  rating: number;
  stats: Record<StatKey, number>;
  x: number;
  y: number;
  vx: number;
  vy: number;
  homeX: number; // formatsiya pozitsiyasi (o'z yarmi nisbatida)
  homeY: number;
  isGK: boolean;
  kickCooldown: number;
  /** Sprite animatsiyasi uchun qisqa harakat holati. */
  action: 'shoot' | 'tackle' | null;
  actionT: number;
};

export type Ball = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: number | null;
  lastTouch: Team;
  /** Uzoq (oshirma) pas: havoda qolgan vaqt (s). Havodagi to'pni hech kim ushlay olmaydi. */
  air: number;
  airTotal: number;
  /** Chizish uchun balandlik (m). */
  z: number;
};

export type GameEvent =
  | { type: 'goal'; team: Team; scorer: string; celebration: number }
  | { type: 'half' }
  | { type: 'full' }
  | { type: 'kick' };

export type GameState = {
  players: Sim[];
  ball: Ball;
  score: [number, number];
  time: number; // real soniya
  controlled: number;
  pausedFor: number; // gol/tanaffusdan keyin to'xtash
  half: 1 | 2;
  finished: boolean;
  events: GameEvent[];
  aiTimer: number;
  /** Qo'lda o'yinchi almashtirilgandan keyin avtomatik almashtirish to'xtab turadi. */
  switchLock: number;
  /** Pressing paytida avtomatik olish urinishi oralig'i. */
  pressTimer: number;
};

export const CELEBRATION_COUNT = 6;

const NUMBERS: Record<string, number[]> = {
  GK: [1], RB: [2], LB: [3], CB: [4, 5, 15], CDM: [6, 16], CM: [8, 10, 14], CAM: [10, 20], RW: [7], LW: [11], CF: [9, 19],
};

/** Formatsiya sloti (x %, y % o'z darvozasidan) -> dvigatel koordinatasi. Hamma o'z yarmidan boshlaydi. */
function slotHome(slot: { x: number; y: number }, team: Team) {
  const x = (slot.x / 100) * W;
  const y = H * (1 - 0.02 - (slot.y / 100) * 0.55);
  return team === 0 ? { x, y } : { x: W - x, y: H - y };
}

function makeSim(p: Player, team: Team, idx: number, slot: { pos: string; x: number; y: number }, used: Set<number>): Sim {
  const home = slotHome(slot, team);
  const number = (NUMBERS[slot.pos] ?? [17]).find((n) => !used.has(n)) ?? 12 + idx;
  used.add(number);
  return {
    team,
    idx,
    name: p.name.split(' ').slice(-1)[0],
    number,
    position: p.position,
    rating: p.rating,
    stats: p.stats,
    x: home.x,
    y: home.y,
    vx: 0,
    vy: 0,
    homeX: home.x,
    homeY: home.y,
    isGK: slot.pos === 'GK',
    kickCooldown: 0,
    action: null,
    actionT: 0,
  };
}

/** home/away: formatsiya slotlari tartibida 11 futbolchi (GK birinchi). */
export function createGame(home: Player[], homeFormation: string, away: Player[], awayFormation: string): GameState {
  const players: Sim[] = [];
  const add = (list: Player[], formation: string, team: Team) => {
    const shape = FORMATIONS[formation] ?? FORMATIONS['4-3-3'];
    const used = new Set<number>();
    list.slice(0, shape.length).forEach((p, i) => players.push(makeSim(p, team, players.length, shape[i], used)));
  };
  add(home, homeFormation, 0);
  add(away, awayFormation, 1);
  const g: GameState = {
    players,
    ball: newBall(),
    score: [0, 0],
    time: 0,
    controlled: 0,
    pausedFor: 1.2,
    half: 1,
    finished: false,
    events: [],
    aiTimer: 0,
    switchLock: 0,
    pressTimer: 0,
  };
  kickoff(g, 0);
  return g;
}

function newBall(): Ball {
  return { x: W / 2, y: H / 2, vx: 0, vy: 0, owner: null, lastTouch: 0, air: 0, airTotal: 0, z: 0 };
}

function kickoff(g: GameState, team: Team) {
  for (const p of g.players) {
    // kickoff paytida har kim o'z yarmida
    p.x = p.homeX;
    p.y = p.team === 0 ? Math.max(p.homeY, H / 2 + 2) : Math.min(p.homeY, H / 2 - 2);
    p.vx = p.vy = 0;
  }
  // markazga eng yaqin (eng oldingi) o'yinchi boshlaydi
  const striker = g.players
    .filter((p) => p.team === team && !p.isGK)
    .reduce((a, b) => (Math.abs(a.homeY - H / 2) <= Math.abs(b.homeY - H / 2) ? a : b));
  striker.x = W / 2;
  striker.y = H / 2 + (team === 0 ? 1 : -1);
  g.ball = { ...newBall(), owner: striker.idx, lastTouch: team };
  if (team === 0) g.controlled = striker.idx;
}

const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function maxSpeed(p: Sim, time: number) {
  // stamina o'yin oxirida tezlik pasayishini kamaytiradi
  const fatigue = 1 - (time / MATCH_SECONDS) * (0.15 - Math.min(0.13, p.stats.stamina / 1000));
  return (5.2 + (p.stats.speed / 150) * 4.2) * fatigue;
}

function steer(p: Sim, tx: number, ty: number, dt: number, time: number, speedMul = 1) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  const ms = maxSpeed(p, time) * speedMul;
  const want = d < 0.4 ? 0 : Math.min(ms, d * 2.5);
  const dvx = d > 0 ? (dx / d) * want : 0;
  const dvy = d > 0 ? (dy / d) * want : 0;
  const acc = 4 + (p.stats.acceleration / 150) * 8;
  const k = Math.min(1, acc * dt * 0.35);
  p.vx += (dvx - p.vx) * k;
  p.vy += (dvy - p.vy) * k;
}

function goalY(team: Team) {
  return team === 0 ? 0 : H; // shu jamoa hujum qiladigan darvoza
}

export function shoot(g: GameState, p: Sim, aimX = 0) {
  const accuracy = p.stats.shooting / 150;
  // joystick yo'nalishi bo'lmasa, tasodifiy burchakka
  const aim = Math.abs(aimX) > 0.15 ? clamp(aimX, -1, 1) : (Math.random() < 0.5 ? -1 : 1) * rnd(0.5, 1);
  const target = W / 2 + aim * 3.1 + rnd(-1, 1) * (1 - accuracy) * 5;
  const ty = goalY(p.team);
  const dx = target - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  const power = 20 + (p.stats.shooting / 150) * 14;
  g.ball.owner = null;
  g.ball.vx = (dx / d) * power;
  g.ball.vy = (dy / d) * power;
  g.ball.lastTouch = p.team;
  p.kickCooldown = 0.4;
  p.action = 'shoot';
  p.actionT = 0.4;
  g.events.push({ type: 'kick' });
}

export function pass(g: GameState, p: Sim, dirX = 0, dirY = 0) {
  const mates = g.players.filter((m) => m.team === p.team && m.idx !== p.idx && !m.isGK);
  const forward = p.team === 0 ? -1 : 1;
  const hasDir = Math.hypot(dirX, dirY) > 0.3;
  let best: Sim | null = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const dx = m.x - p.x;
    const dy = m.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 4 || d > 45) continue;
    let score = hasDir ? ((dx * dirX + dy * dirY) / d) * 30 : (dy * forward) * 0.6;
    // ochiq bo'lganini afzal ko'ramiz
    const pressure = Math.min(
      ...g.players.filter((o) => o.team !== p.team).map((o) => dist(o.x, o.y, m.x, m.y)),
    );
    score += Math.min(pressure, 8) * 1.5 - d * 0.15;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  if (!best) return false;
  const err = (1 - p.stats.passing / 150) * 3;
  const lead = 0.35;
  const tx = best.x + best.vx * lead + rnd(-err, err);
  const ty = best.y + best.vy * lead + rnd(-err, err);
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  const speed = clamp(9 + d * 0.55, 10, 26);
  g.ball.owner = null;
  g.ball.vx = (dx / d) * speed;
  g.ball.vy = (dy / d) * speed;
  g.ball.lastTouch = p.team;
  p.kickCooldown = 0.35;
  p.action = 'shoot';
  p.actionT = 0.25;
  if (p.team === 0) g.controlled = best.idx;
  g.events.push({ type: 'kick' });
  return true;
}

/** C tugmasi: oshirma (uzoq) pas. To'p havoda uchadi va yo'lda ushlab bo'lmaydi. */
export function lob(g: GameState, p: Sim, dirX = 0, dirY = 0) {
  const mates = g.players.filter((m) => m.team === p.team && m.idx !== p.idx && !m.isGK);
  const forward = p.team === 0 ? -1 : 1;
  const hasDir = Math.hypot(dirX, dirY) > 0.3;
  let best: Sim | null = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const dx = m.x - p.x;
    const dy = m.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 12 || d > 62) continue;
    let score = hasDir ? ((dx * dirX + dy * dirY) / d) * 40 : dy * forward * 0.8;
    const pressure = Math.min(...g.players.filter((o) => o.team !== p.team).map((o) => dist(o.x, o.y, m.x, m.y)));
    score += Math.min(pressure, 10) * 1.2 + d * 0.1;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  if (!best) {
    // sherik topilmasa: darvozaga oshirma zarba (chip)
    shoot(g, p, dirX);
    return false;
  }
  const err = (1 - p.stats.passing / 150) * 4;
  const flight = clamp(Math.hypot(best.x - p.x, best.y - p.y) / 24, 0.7, 1.7);
  const tx = clamp(best.x + best.vx * flight * 0.8 + rnd(-err, err), 1, W - 1);
  const ty = clamp(best.y + best.vy * flight * 0.8 + rnd(-err, err), 1, H - 1);
  g.ball.owner = null;
  g.ball.vx = (tx - p.x) / flight;
  g.ball.vy = (ty - p.y) / flight;
  g.ball.air = flight;
  g.ball.airTotal = flight;
  g.ball.lastTouch = p.team;
  p.kickCooldown = 0.45;
  p.action = 'shoot';
  p.actionT = 0.3;
  if (p.team === 0) {
    g.controlled = best.idx;
    g.switchLock = flight;
  }
  g.events.push({ type: 'kick' });
  return true;
}

export function tryTackle(g: GameState, p: Sim, boost = 1) {
  const owner = g.ball.owner != null ? g.players[g.ball.owner] : null;
  if (!owner || owner.team === p.team || p.kickCooldown > 0) return;
  if (dist(p.x, p.y, owner.x, owner.y) > 2.2) return;
  p.action = 'tackle';
  p.actionT = 0.45;
  const atk = owner.stats.control * 0.6 + owner.stats.strength * 0.4;
  const def = p.stats.tackling * 0.7 + p.stats.strength * 0.3;
  const chance = clamp(0.35 + (def - atk) / 120, 0.1, 0.85) * boost;
  if (Math.random() < chance) {
    g.ball.owner = p.idx;
    g.ball.lastTouch = p.team;
    owner.kickCooldown = 0.6;
    if (p.team === 0) g.controlled = p.idx;
  } else {
    p.kickCooldown = 0.7;
  }
}

/**
 * Boshqaruv. A = shoot (to'psiz: sirpanib olish), B = pass (to'psiz: ushlab tursa pressing),
 * C = lob (to'psiz: o'yinchini almashtirish). shoot/pass/lob bir martalik bosish, press ushlab turish.
 */
export type Input = { jx: number; jy: number; pass: boolean; shoot: boolean; lob?: boolean; press?: boolean };

function switchPlayer(g: GameState) {
  const ball = g.ball;
  const options = g.players.filter((p) => p.team === 0 && !p.isGK && p.idx !== g.controlled);
  const next = options.reduce((a, b) => (dist(a.x, a.y, ball.x, ball.y) < dist(b.x, b.y, ball.x, ball.y) ? a : b));
  g.controlled = next.idx;
  g.switchLock = 0.9;
}

export function step(g: GameState, dt: number, input: Input) {
  if (g.finished) return;
  if (g.pausedFor > 0) {
    g.pausedFor -= dt;
    return;
  }
  g.time += dt;

  // tanaffus va o'yin oxiri
  if (g.half === 1 && g.time >= MATCH_SECONDS / 2) {
    g.half = 2;
    g.events.push({ type: 'half' });
    g.pausedFor = 2;
    kickoff(g, 1);
    return;
  }
  if (g.time >= MATCH_SECONDS) {
    g.finished = true;
    g.events.push({ type: 'full' });
    return;
  }

  const ball = g.ball;
  const owner = ball.owner != null ? g.players[ball.owner] : null;

  // boshqariladigan o'yinchini avtomatik almashtirish
  g.switchLock = Math.max(0, g.switchLock - dt);
  if (owner?.team === 0) g.controlled = owner.idx;
  else if (input.lob) switchPlayer(g);
  else if (g.switchLock === 0 && ball.air <= 0) {
    const cur = g.players[g.controlled];
    const nearest = g.players
      .filter((p) => p.team === 0 && !p.isGK)
      .reduce((a, b) => (dist(a.x, a.y, ball.x, ball.y) < dist(b.x, b.y, ball.x, ball.y) ? a : b));
    if (dist(nearest.x, nearest.y, ball.x, ball.y) + 3 < dist(cur.x, cur.y, ball.x, ball.y)) g.controlled = nearest.idx;
  }
  const me = g.players[g.controlled];

  // foydalanuvchi harakati
  const jm = Math.hypot(input.jx, input.jy);
  const pressing = !!input.press && owner !== me && owner?.team !== 0;
  if (jm > 0.05) {
    const ms = maxSpeed(me, g.time) * (owner === me ? 0.88 : 1) * Math.min(1, jm);
    steer(me, me.x + (input.jx / jm) * 10, me.y + (input.jy / jm) * 10, dt, g.time, ms / maxSpeed(me, g.time));
  } else if (pressing) {
    // B ushlab turilsa: to'p tomon avtomatik yugurish (pressing)
    steer(me, ball.x + ball.vx * 0.15, ball.y + ball.vy * 0.15, dt, g.time, 1);
  } else {
    me.vx *= 0.8;
    me.vy *= 0.8;
  }
  g.pressTimer = Math.max(0, g.pressTimer - dt);
  if (owner === me) {
    if (input.shoot) shoot(g, me, input.jx);
    else if (input.pass) pass(g, me, input.jx, input.jy);
    else if (input.lob) lob(g, me, input.jx, input.jy);
  } else if (input.shoot) {
    tryTackle(g, me, 1.25);
  } else if (pressing && owner && g.pressTimer === 0) {
    g.pressTimer = 0.35;
    tryTackle(g, me, 1.0);
  }

  // AI
  g.aiTimer -= dt;
  const thinkNow = g.aiTimer <= 0;
  if (thinkNow) g.aiTimer = 0.25;
  const attackingTeam: Team | null = owner ? owner.team : null;

  for (const p of g.players) {
    p.kickCooldown = Math.max(0, p.kickCooldown - dt);
    p.actionT = Math.max(0, p.actionT - dt);
    if (p.actionT === 0) p.action = null;
    if (p.idx === g.controlled) continue;

    if (p.isGK) {
      const gy = p.team === 0 ? H - 1.5 : 1.5;
      const tx = clamp(W / 2 + (ball.x - W / 2) * 0.25, W / 2 - GOAL_HALF + 0.5, W / 2 + GOAL_HALF - 0.5);
      const near = Math.abs(ball.y - gy) < 16 && !owner;
      steer(p, near ? clamp(ball.x, W / 2 - 6, W / 2 + 6) : tx, near ? gy + (p.team === 0 ? -3 : 3) : gy, dt, g.time, 0.95);
      if (owner === p && thinkNow) {
        if (!pass(g, p)) shoot(g, p, 0);
      }
      continue;
    }

    if (owner === p) {
      // AI hujum qilayotgan o'yinchi (raqib yoki bizning jamoa)
      const gy = goalY(p.team);
      const dGoal = dist(p.x, p.y, W / 2, gy);
      const wobble = Math.sin(g.time * 1.7 + p.idx) * 8;
      steer(p, W / 2 + wobble, gy, dt, g.time, 0.85);
      if (thinkNow) {
        const pressured = g.players.some((o) => o.team !== p.team && dist(o.x, o.y, p.x, p.y) < 3.2);
        if (dGoal < 32 && Math.random() < 0.7) shoot(g, p, 0);
        else if (pressured && Math.random() < 0.45) pass(g, p);
        else if (Math.random() < 0.08) pass(g, p);
      }
      continue;
    }

    // to'psiz harakat: formatsiya + to'pga siljish
    const forward = p.team === 0 ? -1 : 1;
    const ballShift = (ball.y - H / 2) * 0.55;
    let tx = p.homeX + (ball.x - W / 2) * 0.3;
    let ty = p.homeY + ballShift;
    if (attackingTeam === p.team) ty += forward * 14;
    ty = clamp(ty, 3, H - 3);

    // eng yaqin 1-2 himoyachi to'pga bosim qiladi
    const sameTeam = g.players.filter((o) => o.team === p.team && !o.isGK && o.idx !== g.controlled);
    const ranked = sameTeam.sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
    // pressing: bizning jamoadan yana bitta o'yinchi to'pga bosim qiladi
    const chasers = attackingTeam === p.team ? 0 : p.team === 1 ? 2 : input.press ? 2 : 1;
    const isChaser = ranked.slice(0, chasers).some((o) => o.idx === p.idx);
    if (isChaser || (!owner && ranked[0]?.idx === p.idx)) {
      tx = ball.x + ball.vx * 0.2;
      ty = ball.y + ball.vy * 0.2;
    }
    steer(p, tx, ty, dt, g.time, isChaser ? 0.92 : 0.8);
    if (isChaser && thinkNow && owner && owner.team !== p.team && p.kickCooldown === 0) {
      tryTackle(g, p, p.team === 1 ? 0.7 : 0.45);
    }
  }

  // integratsiya va to'qnashuvlarni yumshatish
  for (const p of g.players) {
    p.x = clamp(p.x + p.vx * dt, 1, W - 1);
    p.y = clamp(p.y + p.vy * dt, 1, H - 1);
  }

  // to'p
  if (ball.owner != null) {
    const o = g.players[ball.owner];
    const sp = Math.hypot(o.vx, o.vy);
    const ahead = 0.9;
    const dirX = sp > 0.3 ? o.vx / sp : 0;
    const dirY = sp > 0.3 ? o.vy / sp : o.team === 0 ? -1 : 1;
    ball.x = o.x + dirX * ahead;
    ball.y = o.y + dirY * ahead;
    ball.vx = o.vx;
    ball.vy = o.vy;
  } else {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.air > 0) {
      ball.air = Math.max(0, ball.air - dt);
      const t = 1 - ball.air / ball.airTotal;
      ball.z = Math.sin(Math.PI * t) * (2 + ball.airTotal * 3);
      if (ball.air === 0) {
        // yerga tushganda sekinlashadi
        ball.vx *= 0.35;
        ball.vy *= 0.35;
        ball.z = 0;
      }
    } else {
      const fr = Math.exp(-0.9 * dt);
      ball.vx *= fr;
      ball.vy *= fr;
    }

    // gol / aut
    if (ball.y < 0 || ball.y > H) {
      ball.air = 0;
      ball.z = 0;
      const inGoal = Math.abs(ball.x - W / 2) < GOAL_HALF;
      const scoringTeam: Team = ball.y < 0 ? 0 : 1;
      if (inGoal) {
        g.score[scoringTeam] += 1;
        const scorer = g.players
          .filter((p) => p.team === scoringTeam)
          .reduce((a, b) => (dist(a.x, a.y, ball.x, ball.y) < dist(b.x, b.y, ball.x, ball.y) ? a : b));
        g.events.push({ type: 'goal', team: scoringTeam, scorer: scorer.name, celebration: Math.floor(Math.random() * CELEBRATION_COUNT) });
        g.pausedFor = 3.4;
        kickoff(g, scoringTeam === 0 ? 1 : 0);
        return;
      }
      // darvoza zarbasi: himoyalanuvchi GK'ga
      const defending: Team = ball.y < 0 ? 1 : 0;
      const gk = g.players.find((p) => p.team === defending && p.isGK)!;
      ball.owner = gk.idx;
      ball.vx = ball.vy = 0;
      gk.x = W / 2;
      gk.y = defending === 0 ? H - 5 : 5;
      g.pausedFor = 0.5;
      return;
    }
    if (ball.x < 0 || ball.x > W) {
      ball.air = 0;
      ball.z = 0;
      // aut: qarama-qarshi jamoaning eng yaqin o'yinchisiga
      const team: Team = ball.lastTouch === 0 ? 1 : 0;
      ball.x = clamp(ball.x, 1, W - 1);
      const taker = g.players
        .filter((p) => p.team === team && !p.isGK)
        .reduce((a, b) => (dist(a.x, a.y, ball.x, ball.y) < dist(b.x, b.y, ball.x, ball.y) ? a : b));
      taker.x = ball.x;
      taker.y = ball.y;
      ball.owner = taker.idx;
      ball.vx = ball.vy = 0;
      g.pausedFor = 0.4;
      return;
    }

    // to'pni ilib olish (GK'lar uzoqroqdan ushlaydi). Havodagi to'pni hech kim ololmaydi.
    if (ball.air > 0) return;
    const speed = Math.hypot(ball.vx, ball.vy);
    let bestP: Sim | null = null;
    let bestD = Infinity;
    for (const p of g.players) {
      if (p.kickCooldown > 0) continue;
      const reach = p.isGK ? 1.0 + (p.stats.tackling / 150) * 1.3 : 1.3;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < reach && d < bestD) {
        // tez to'pni ushlash qiyinroq
        if (!p.isGK && speed > 18 && Math.random() < 0.6) continue;
        if (p.isGK && speed > 15 && Math.random() > 0.3 + (p.stats.tackling - 60) / 250) continue;
        bestD = d;
        bestP = p;
      }
    }
    if (bestP) {
      ball.owner = bestP.idx;
      ball.lastTouch = bestP.team;
    }
  }
}

export function minuteOf(g: GameState) {
  return Math.min(90, Math.floor((g.time / MATCH_SECONDS) * 90));
}
