// Dvigatel holatidan chizish uchun kerakli "kadr": sahna faqat shuni biladi.
// Shu tufayli gol takrori ham oddiy: yozib olingan kadrlar qayta ko'rsatiladi.
import { type GameState, H, W } from '@/game/core';

/** x, z (sahna metrlari), tezlik, qarash yo'nalishi, harakat kodi, qolgan vaqti, sakrash tomoni */
export const STRIDE = 9;
export const ACT = { none: 0, shoot: 1, slide: 2, poke: 3, dive: 4, header: 5, throw: 6, cheer: 7, stun: 8 } as const;

export type Frame = {
  t: number;
  p: Float32Array;
  ball: [number, number, number];
  controlled: number;
  /** Gol nishonlash turi. */
  celeb: number;
  scorer: number;
  /** oshirma pas tushadigan joy */
  land: [number, number] | null;
};

/** Ikkinchi bo'limda maydon 180 gradus aylantirib chiziladi: jamoalar darvoza almashadi, dvigatelga tegilmaydi. */
export const flipOf = (g: GameState) => (g.pens ? (g.pens.turn === 0 ? 1 : -1) : g.half === 2 ? -1 : 1);

/** Dvigatel (x: 0 uzoq .. 68 yaqin, y: 0 biz hujum qiladigan darvoza) -> sahna (X o'ngga, Z kameraga). */
export const sx = (y: number) => H / 2 - y;
export const sz = (x: number) => x - W / 2;

export function capture(g: GameState): Frame {
  const p = new Float32Array(g.players.length * STRIDE);
  const m = flipOf(g);
  const cheering = (g.pens ? g.pens.wait > 0 && g.pens.wait < 2 && g.pens.scored : g.phase === 'goal' && g.phaseT > 0.5) && g.scorer != null ? g.players[g.scorer].team : -1;
  for (const s of g.players) {
    const o = s.idx * STRIDE;
    p[o] = m * sx(s.y);
    p[o + 1] = m * sz(s.x);
    p[o + 2] = -m * s.vy;
    p[o + 3] = m * s.vx;
    p[o + 4] = -m * s.hy;
    p[o + 5] = m * s.hx;
    p[o + 6] =
      s.action === 'tackle' ? (s.slideT > 0 || s.actionT > 0.3 ? ACT.slide : ACT.poke)
      : s.action ? ACT[s.action]
      : cheering === s.team && !s.isGK ? ACT.cheer
      : s.stunT > 0.12 ? ACT.stun
      : ACT.none;
    p[o + 7] = s.actionT;
    p[o + 8] = m * s.diveDir;
  }
  const b = g.ball;
  let land: Frame['land'] = null;
  if (b.owner == null && b.z > 1.2 && !b.shot) {
    const q = g.pred.find((v, n) => n > 1 && v.z <= 0.15);
    if (q) land = [m * sx(q.y), m * sz(q.x)];
  }
  return { t: g.clock, p, ball: [m * sx(b.y), b.z, m * sz(b.x)], controlled: g.controlled, land, celeb: g.celeb, scorer: g.scorer ?? -1 };
}

const KEEP = 9; // soniya

export class Recorder {
  frames: Frame[] = [];

  push(f: Frame) {
    this.frames.push(f);
    if (this.frames.length > 60 && f.t - this.frames[0].t > KEEP) this.frames.splice(0, 30);
  }

  /** [from, to] oralig'idagi kadrlar. */
  cut(from: number, to: number) {
    return this.frames.filter((f) => f.t >= from && f.t <= to);
  }

  clear() {
    this.frames = [];
  }
}
