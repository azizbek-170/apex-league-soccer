// Futbolchilar aqli: jamoa shakli, ochilish, pressing, qarorlar va darvozabon.
import {
  choosePass, clear, gain, groundPass, lob, nearestOppDist, shoot, slide, standTackle, throwIn,
} from './actions';
import {
  type Button, clamp, depthOf, dist, face, fwd, type GameState, goalY, GOAL_HALF, H, intercept, keeperSkill, lerp, maxSpeed, offsideLine, other, rand,
  rnd, runTo, type Sim, type Team, W, yAt,
} from './core';

export const THINK = 0.12;

/** To'p hozir qaysi jamoaniki (uchayotgan pas ham hisobga olinadi). */
export function possession(g: GameState): Team {
  if (g.ball.owner != null) return g.players[g.ball.owner].team;
  if (g.receiver != null) return g.players[g.receiver].team;
  return g.ball.lastTouch;
}

/** Ofsayd chizig'i: raqibning oxiridan ikkinchi futbolchisi yoki to'p (hujum chuqurligida). */
function onsideDepth(g: GameState, team: Team) {
  return offsideLine(g, team) - 0.008;
}

function planTeam(g: GameState, team: Team, held: Record<Button, boolean>) {
  const b = g.ball;
  const owner = b.owner != null ? g.players[b.owner] : null;
  const atk = possession(g) === team;
  const f = fwd(team);
  const ballD = depthOf(team, b.y);
  const line = atk ? clamp(ballD - 0.26, 0.18, 0.6) : clamp(ballD - 0.27, 0.09, 0.4);
  const len = atk ? 0.5 : 0.35;
  const wide = atk ? 1 : 0.7;
  const cx = W / 2 + (b.x - W / 2) * (atk ? 0.15 : 0.36);
  const onside = onsideDepth(g, team);
  const mine = g.players.filter((p) => p.team === team && !p.isGK && !p.off && p.idx !== g.controlled && p.idx !== b.owner);
  const opps = g.players.filter((o) => o.team !== team && !o.isGK && !o.off);
  const user = team === 0 && g.controlled >= 0 ? g.players[g.controlled] : null;

  // 1) asosiy joy: sxema + to'pga siljish
  for (const p of mine) {
    p.tx = clamp(cx + (p.slotX - 0.5) * W * wide, 2, W - 2);
    let depth = line + p.slotD * len;
    if (atk && p.runT <= 0 && p.slotD > 0.55 && owner?.team === team && !owner.isGK && ballD > 0.3 && rand() < 0.16) {
      p.runT = rnd(1.2, 2.2);
    }
    if (atk && p.runT > 0) {
      depth = onside + 0.004;
      p.tx = lerp(p.x, W / 2 + (p.slotX - 0.5) * 34, 0.35);
    }
    if (atk) depth = Math.min(depth, onside);
    p.ty = yAt(team, clamp(depth, 0.04, 0.95));
    p.mul = p.runT > 0 ? 1 : dist(p.x, p.y, p.tx, p.ty) > 9 ? 0.95 : 0.72;
  }
  if (g.set?.kind === 'corner') return planCorner(g, team, mine);
  if (g.set?.kind === 'penalty') return planPenalty(g, mine);
  if (g.set?.kind === 'freeKick' && g.set.team !== team) planWall(g, mine);
  if (g.set?.kind === 'freeKick') return;

  const byBall = [...mine].sort((p, q) => dist(p.x, p.y, b.x, b.y) - dist(q.x, q.y, b.x, b.y));

  if (atk) {
    // 2) yordam: ikki yaqin sherik pas uchun qulay masofada ochiladi
    if (owner && !owner.isGK) {
      for (const p of byBall.filter((q) => q.runT <= 0).slice(0, 2)) {
        const d = dist(p.x, p.y, b.x, b.y) || 1;
        const want = clamp(d, 8, 13);
        p.tx = lerp(p.tx, b.x + ((p.x - b.x) / d) * want, 0.55);
        p.ty = lerp(p.ty, b.y + ((p.y - b.y) / d) * want + f * 2, 0.55);
        if (depthOf(team, p.ty) > onside) p.ty = yAt(team, onside);
        p.mul = 0.85;
      }
    }
    // qopqoqdan chiqish
    for (const p of mine) {
      if (p.runT > 0) continue;
      let near: Sim | null = null;
      let nd = 3.5;
      for (const o of opps) {
        const d = dist(o.x, o.y, p.x, p.y);
        if (d < nd) {
          nd = d;
          near = o;
        }
      }
      if (near) p.tx = clamp(p.tx + (Math.sign(p.x - near.x) || 1) * (3.5 - nd) * 1.4, 2, W - 2);
    }
  } else if (owner && !owner.isGK) {
    // 3) himoya: biri bosim qiladi, biri orqani yopadi, qolganlari odam oladi
    const gy = goalY(other(team));
    const toGoal = Math.hypot(W / 2 - b.x, gy - b.y) || 1;
    const ux = (W / 2 - b.x) / toGoal;
    const uy = (gy - b.y) / toGoal;
    const userNear = user != null && dist(user.x, user.y, b.x, b.y) < 9;
    const rank = [...mine].sort(
      (p, q) => dist(p.x, p.y, b.x + ux * 2, b.y + uy * 2) - dist(q.x, q.y, b.x + ux * 2, b.y + uy * 2),
    );
    const press = userNear && !held.b ? null : rank[0];
    const cover = press ? rank[1] : rank[0];
    // raqib o'z yarmida bo'lsa shoshilmaymiz: masofa saqlab yo'lini to'samiz
    const engage = ballD < 0.6 || (team === 0 && held.b);
    if (press && !engage) {
      press.tx = b.x + ux * 4;
      press.ty = b.y + uy * 4;
      press.mul = 0.85;
    } else if (press) {
      press.tx = b.x + owner.vx * 0.22 + ux * 0.5;
      press.ty = b.y + owner.vy * 0.22 + uy * 0.5;
      press.mul = 1;
    }
    if (cover) {
      cover.tx = b.x + ux * 5.5;
      cover.ty = b.y + uy * 5.5;
      cover.mul = 0.95;
    }
    const taken = new Set<number>();
    for (const p of rank) {
      if (p === press || p === cover || p.slotD > 0.75) continue;
      let mark: Sim | null = null;
      let md = 10;
      for (const o of opps) {
        if (o === owner || taken.has(o.idx)) continue;
        const d = dist(o.x, o.y, p.tx, p.ty);
        if (d < md) {
          md = d;
          mark = o;
        }
      }
      if (!mark) continue;
      taken.add(mark.idx);
      const danger = depthOf(team, mark.y) < 0.35 ? 0.62 : 0.35;
      const gd = dist(mark.x, mark.y, W / 2, gy) || 1;
      p.tx = lerp(p.tx, mark.x + ((W / 2 - mark.x) / gd) * 1.5, danger);
      p.ty = lerp(p.ty, mark.y + ((gy - mark.y) / gd) * 1.5, danger);
      if (danger > 0.6) p.mul = Math.max(p.mul, 0.9);
    }
  }

  // 4) bo'sh to'p: eng tez yetadigan futbolchi boradi
  if (!owner && !(b.shot && atk)) {
    let best: Sim | null = null;
    let bt = Infinity;
    let at = { x: 0, y: 0, t: 0 };
    for (const p of mine) {
      if (p.stunT > 0.3 || p.kickCooldown > 0.3) continue;
      const q = intercept(g, p);
      const t = q.t - (p.idx === g.receiver ? 0.5 : 0);
      if (t < bt) {
        bt = t;
        best = p;
        at = q;
      }
    }
    const userT = user && !user.isGK ? intercept(g, user).t : Infinity;
    const recv = user != null && g.receiver === user.idx;
    if (best && !recv && bt < userT + 0.15) {
      best.tx = at.x;
      best.ty = at.y;
      best.mul = 1;
    }
  }
}

/** Burchak zarbasi: hujumchilar jarima maydoniga kiradi, himoya ularni oladi. */
const BOX: [number, number][] = [[-4, 7], [2, 6], [6, 9], [-1, 11], [9, 13], [-9, 15]];
function planCorner(g: GameState, team: Team, mine: Sim[]) {
  const set = g.set!;
  const attack = set.team;
  const gy = goalY(attack);
  const inn = -fwd(attack);
  const list = mine.filter((p) => p.idx !== set.taker);
  if (team === attack) {
    list.sort((p, q) => q.slotD - p.slotD);
    list.slice(0, BOX.length).forEach((p, i) => {
      p.tx = W / 2 + BOX[i][0];
      p.ty = gy + inn * (BOX[i][1] + 2);
      p.mul = 1;
    });
  } else {
    list.sort((p, q) => p.slotD - q.slotD);
    list.slice(0, 8).forEach((p, i) => {
      const s = BOX[i] ?? [i === 6 ? -3 : 3, 2.5];
      p.tx = W / 2 + s[0] * 0.92;
      p.ty = gy + inn * (s[1] + 0.6);
      p.mul = 1;
    });
  }
}

/** Penalti: hamma jarima maydonidan tashqarida, yoy atrofida kutadi. */
function planPenalty(g: GameState, mine: Sim[]) {
  const set = g.set!;
  const inn = -fwd(set.team);
  mine.filter((p) => p.idx !== set.taker).forEach((p, i) => {
    const side = p.team === set.team ? 1 : -1;
    p.tx = clamp(W / 2 + (i - 4) * 4.6 + side * 1.1, 4, W - 4);
    p.ty = goalY(set.team) + inn * (19 + (i % 3) * 2.5 + (side > 0 ? 0 : 1.2));
    p.mul = 1;
  });
}

/** Jarima zarbasi darvozaga yaqin bo'lsa himoyachilar devor quradi. */
function planWall(g: GameState, mine: Sim[]) {
  const set = g.set!;
  const gy = goalY(set.team);
  const d = dist(set.x, set.y, W / 2, gy);
  if (d > 32) return;
  const ux = (W / 2 - set.x) / d;
  const uy = (gy - set.y) / d;
  const cx = set.x + ux * 9.3;
  const cy = set.y + uy * 9.3;
  const n = d < 25 ? 4 : 3;
  [...mine].sort((p, q) => dist(p.x, p.y, cx, cy) - dist(q.x, q.y, cx, cy)).slice(0, n).forEach((p, i) => {
    const k = (i - (n - 1) / 2) * 0.78;
    p.tx = cx - uy * k;
    p.ty = cy + ux * k;
    p.mul = 1;
  });
}

/** To'pli AI: zarba, pas yoki olib yurish. */
function decide(g: GameState, p: Sim) {
  const b = g.ball;
  const f = fwd(p.team);
  const gy = goalY(p.team);
  const gx = clamp(b.x, W / 2 - 2, W / 2 + 2);
  const dGoal = dist(p.x, p.y, W / 2, gy);
  const near = nearestOppDist(g, p.team, p.x, p.y);
  const depth = depthOf(p.team, p.y);
  const settled = p.holdT > 0.3;
  const iq = clamp(p.rating / 100, 0.5, 1.1);

  // zarba
  const angle = Math.abs(Math.atan2(W / 2 + GOAL_HALF - p.x, Math.abs(gy - p.y)) - Math.atan2(W / 2 - GOAL_HALF - p.x, Math.abs(gy - p.y)));
  if (dGoal < 31 && p.holdT > 0.08) {
    let blocked = 0;
    for (const o of g.players) {
      if (o.team === p.team || o.isGK) continue;
      const t = ((o.x - p.x) * (gx - p.x) + (o.y - p.y) * (gy - p.y)) / (dGoal * dGoal);
      if (t > 0.03 && t < 0.8 && dist(o.x, o.y, p.x + (gx - p.x) * t, p.y + (gy - p.y) * t) < 0.9) blocked++;
    }
    const chance = clamp(angle * 2.4 - 0.2 - blocked * 0.1, 0, 1) + (dGoal < 11 ? 0.35 : 0) + (dGoal < 24 && !blocked ? 0.1 : 0);
    // raqibning zarbaga ishtiyoqi qiyinlik darajasiga bog'liq
    const eager = p.team === 1 && !g.auto ? [0.18, 0.32, 0.52][g.level] : 0.65;
    if (rand() < chance * eager) return shoot(g, p, clamp(0.3 + dGoal / 55 + rnd(-0.12, 0.16), 0.2, 0.92));
  }

  // himoyada siqilib qolsa: uzoqqa
  const pass = settled || near < 2 ? choosePass(g, p, 'pass', null) : null;
  if (depth < 0.2 && near < 2.2 && (!pass || pass.risk > 0.45)) return clear(g, p);

  if (settled || near < 1.8) {
    const through = depth > 0.45 ? choosePass(g, p, 'through', null) : null;
    if (through && through.mate.runT > 0 && through.risk < 0.34 && rand() < 0.6 * iq) return void groundPass(g, p, 'through', null, through);
    // qanotdan uzatma
    if (depth > 0.8 && Math.abs(p.x - W / 2) > 14) {
      const cross = choosePass(g, p, 'lob', null);
      if (cross && depthOf(p.team, cross.y) > 0.8 && rand() < 0.35) return void lob(g, p, null, cross);
    }
    if (pass && pass.risk < (near < 1.8 ? 0.42 : 0.24)) {
      const gainM = (pass.y - p.y) * f;
      // bosim bo'lmasa faqat foydali (oldinga) pas; aks holda to'p bilan oldinga yuradi
      const need = near < 2.2 ? 0.45 : near < 4 ? 0.12 + clamp(gainM / 60, -0.08, 0.2) : clamp(gainM / 70, 0.01, 0.3);
      if (rand() < need) return void groundPass(g, p, 'pass', null, pass);
    }
    if (near < 1.6 && depth < 0.5 && rand() < 0.1) {
      const long = choosePass(g, p, 'lob', null);
      if (long) return void lob(g, p, null, long);
    }
  }

  // olib yurish: raqibdan bo'sh va darvozaga yaqin yo'nalish
  const wing = Math.abs(p.slotX - 0.5) > 0.3 && depth < 0.8;
  const ax = wing ? p.x : gx;
  const ay = depth > 0.93 ? gy - f * 6 : gy;
  const base = Math.atan2(ay - p.y, ax - p.x);
  let best = -Infinity;
  for (let i = -4; i <= 4; i++) {
    const a = base + i * 0.38;
    const x = p.x + Math.cos(a) * 5;
    const y = p.y + Math.sin(a) * 5;
    if (x < 1.5 || x > W - 1.5 || y < 1 || y > H - 1) continue;
    const free = Math.min(nearestOppDist(g, p.team, x, y), nearestOppDist(g, p.team, p.x + Math.cos(a) * 2, p.y + Math.sin(a) * 2) + 1);
    const turn = 1 - (Math.cos(a) * p.hx + Math.sin(a) * p.hy);
    const s = Math.cos(i * 0.38) * 4 + Math.min(free, 5) * 0.8 - turn * 0.5;
    if (s > best) {
      best = s;
      p.tx = p.x + Math.cos(a) * 8;
      p.ty = p.y + Math.sin(a) * 8;
    }
  }
}

function keeper(g: GameState, p: Sim, dt: number, think: boolean) {
  const b = g.ball;
  const own = goalY(other(p.team));
  const out = fwd(p.team); // darvozadan maydonga
  if (p.diveT > 0) return; // sakrashda: tezlik saqlanadi
  if (b.owner === p.idx) {
    if (p.idx === g.controlled) return;
    p.tx = lerp(p.x, W / 2, 0.2);
    p.ty = own + out * 9;
    runTo(p, p.tx, p.ty, dt, g.time, 0.5);
    if (think && p.holdT > 1.1) {
      const opt = choosePass(g, p, 'pass', null);
      if (opt && opt.risk < 0.25) groundPass(g, p, 'pass', null, opt);
      else if (!lob(g, p)) clear(g, p);
    }
    return;
  }
  if (g.set?.kind === 'penalty' && g.set.team !== p.team) {
    runTo(p, W / 2, own + out * 0.35, dt, g.time, 1);
    return face(p, 0, out, dt);
  }
  const skill = keeperSkill(p);

  if (b.shot && b.owner == null && b.vy * out < -3) {
    // zarba: reaksiyadan keyin to'p o'tadigan nuqtaga siljiydi yoki sakraydi
    if (b.age < 0.24 - skill * 0.1) return runTo(p, p.x, p.y, dt, g.time);
    const t = (p.y - b.y) / b.vy;
    if (t > 0 && t < 2) {
      const at = b.x + b.vx * t;
      const dx = clamp(at, W / 2 - 3.4, W / 2 + 3.4) - p.x;
      if (Math.abs(at - W / 2) < GOAL_HALF + 0.7 && Math.abs(dx) > 0.65 && t < 0.42) {
        p.diveT = 0.75;
        p.diveDir = Math.sign(dx);
        p.action = 'dive';
        p.actionT = 0.85;
        p.vx = Math.sign(dx) * Math.min(3.9 + skill * 2.3, Math.abs(dx) / Math.max(t, 0.08));
        p.vy = 0;
        return;
      }
      runTo(p, p.x + dx, p.y, dt, g.time, 0.85);
      face(p, 0, out, dt);
    }
    return;
  }

  // bo'sh to'p yaqinda: chiqib oladi
  const boxD = Math.abs(b.y - own);
  if (b.owner == null && boxD < 17 && Math.abs(b.x - W / 2) < 19) {
    const me = intercept(g, p);
    let opp = Infinity;
    for (const o of g.players) if (o.team !== p.team) opp = Math.min(opp, intercept(g, o).t);
    if (me.t < opp + 0.1 && Math.abs(me.y - own) < 16) return runTo(p, me.x, me.y, dt, g.time, 1, false);
  }
  // yakkama-yakka: burchakni kichraytiradi
  const o = b.owner != null ? g.players[b.owner] : null;
  let off = clamp(boxD * 0.1, 0.7, 5);
  if (o && o.team !== p.team && boxD < 20 && Math.abs(b.x - W / 2) < 16) {
    const guarded = g.players.some(
      (d) => d.team === p.team && !d.isGK && dist(d.x, d.y, W / 2, own) < dist(b.x, b.y, W / 2, own) && dist(d.x, d.y, b.x, b.y) < 5,
    );
    off = guarded ? 1.8 : clamp(boxD * 0.42, 1.5, 6);
    if (think && dist(p.x, p.y, b.x, b.y) < 1.3 && rand() < 0.4 * skill) {
      o.stunT = 0.4;
      gain(g, p);
      g.events.push({ type: 'save' });
      return;
    }
  }
  const dx = b.x - W / 2;
  const dy = b.y - own;
  const d = Math.hypot(dx, dy) || 1;
  runTo(p, W / 2 + clamp((dx / d) * off * 1.15, -3, 3), own + out * Math.max(0.6, Math.abs(dy / d) * off), dt, g.time, 0.85);
  if (Math.hypot(p.vx, p.vy) < 1) face(p, dx / d, (b.y - p.y) / d, dt);
}

export function runAI(g: GameState, dt: number, held: Record<Button, boolean>) {
  g.aiTimer -= dt;
  const think = g.aiTimer <= 0;
  if (think) {
    g.aiTimer = THINK;
    planTeam(g, 0, held);
    planTeam(g, 1, held);
  }
  const b = g.ball;
  for (const p of g.players) {
    if (p.stunT > 0 || p.slideT > 0) continue;
    if (p.isGK && !(g.set && g.set.taker === p.idx)) {
      keeper(g, p, dt, think);
      continue;
    }
    if (p.idx === g.controlled || (g.set && g.set.taker === p.idx)) continue;
    if (b.owner === p.idx) {
      if (think) decide(g, p);
      if (b.owner === p.idx) runTo(p, p.tx, p.ty, dt, g.time, 0.93, false);
      continue;
    }
    const d = dist(p.x, p.y, p.tx, p.ty);
    runTo(p, p.tx, p.ty, dt, g.time, p.mul);
    if (d < 1) {
      const l = dist(b.x, b.y, p.x, p.y) || 1;
      face(p, (b.x - p.x) / l, (b.y - p.y) / l, dt, 6);
    }
    if (think && g.phase === 'play' && b.owner != null && g.players[b.owner].team !== p.team) {
      const db = dist(p.x, p.y, b.x, b.y);
      const eager = p.team === 1 ? (g.auto ? 0.1 : [0.06, 0.1, 0.15][g.level]) : 0.1;
      if (db < 1.3 && rand() < eager) standTackle(g, p);
      else if (db < 2.6 && db > 1.4 && p.tackleCd <= 0 && maxSpeed(p, g.time) < Math.hypot(b.vx, b.vy) + 0.5 && rand() < 0.02) slide(g, p);
    }
  }
}

/** AI standart holatni o'zi bajaradi. */
export function aiSetPiece(g: GameState, p: Sim) {
  const kind = g.set!.kind;
  if (kind === 'penalty' || (kind === 'freeKick' && dist(p.x, p.y, W / 2, goalY(p.team)) < 27)) return shoot(g, p, rnd(0.45, 0.72));
  if (kind === 'throwIn') return throwIn(g, p, null);
  if (kind === 'corner') {
    const opt = choosePass(g, p, 'lob', null);
    return void lob(g, p, null, opt);
  }
  const opt = choosePass(g, p, 'pass', null);
  if (opt && opt.risk < 0.2) groundPass(g, p, 'pass', null, opt);
  else if (!lob(g, p)) clear(g, p);
}

