// Harakatlar: suyak burchaklari formula bilan hisoblanadi (yozib olingan animatsiya yo'q).
// Yugurish tezlikka uzluksiz bog'liq, shuning uchun yurish -> yugurish -> sprint orasida sakrash bo'lmaydi.
import type * as THREE from 'three';

import { BONE } from './body';
import { ACT } from './frame';

/** Poza indekslari. Musbat rx: oldinga engashish / oyoqning orqaga ketishi. */
export const P = {
  y: 0, rx: 1, rz: 2,
  chestX: 3, chestY: 4, headX: 5,
  armLX: 6, armLZ: 7, foreL: 8, armRX: 9, armRZ: 10, foreR: 11,
  thighLX: 12, thighLZ: 13, shinL: 14, footL: 15,
  thighRX: 16, thighRZ: 17, shinR: 18, footR: 19,
  headY: 20, hipY: 21,
} as const;
export const POSE_N = 22;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number) => t * t * (3 - 2 * t);
/** t bo'yicha kalit nuqtalar orasida silliq o'tish: [vaqt, qiymat, ...] */
function key(t: number, ...k: number[]) {
  if (t <= k[0]) return k[1];
  for (let i = 2; i < k.length; i += 2)
    if (t <= k[i]) return k[i - 1] + (k[i + 1] - k[i - 1]) * ease((t - k[i - 2]) / (k[i] - k[i - 2]));
  return k[k.length - 1];
}

const THIGH = 0.42;
const SHIN = 0.41;

/** Tos balandligi: pastroqdagi oyoq yerga tegib tursin. */
function ground(o: Float32Array) {
  const drop = (th: number, kn: number) => THIGH * Math.cos(o[P.rx] + th) + SHIN * Math.cos(o[P.rx] + th + kn);
  return Math.max(drop(o[P.thighLX], o[P.shinL]), drop(o[P.thighRX], o[P.shinR])) + 0.12;
}

/** lat: yon tomonga yurish ulushi (-1 o'ngga .. 1 chapga). */
function locomotion(o: Float32Array, phase: number, v: number, time: number, gk: boolean, lat: number) {
  const w = clamp01(v / 1.6); // 0 = tik turish, 1 = harakat
  const run = clamp01((v - 1.5) / 6);
  const a = phase * Math.PI * 2;
  const side = Math.min(1, Math.abs(lat));
  const amp = w * (0.4 + 0.34 * run) * (1 - 0.65 * side);
  const kneeUp = w * (0.55 + 1.15 * run);
  const leg = (ph: number) => {
    const s = Math.sin(ph);
    const swing = Math.max(0, Math.cos(ph - 0.55));
    return [-amp * s - 0.12 * w - 0.3 * run * w, 0.14 + 0.16 * run + kneeUp * swing, 0.25 * w * Math.max(0, -s)];
  };
  const breathe = Math.sin(time * 1.9) * 0.02;
  const ready = (1 - w) * (gk ? 1 : 0.35);
  const [tl, kl, fl] = leg(a);
  const [tr, kr, fr] = leg(a + Math.PI);
  o[P.thighLX] = tl - 0.3 * ready;
  o[P.thighRX] = tr - 0.3 * ready;
  o[P.shinL] = kl + 0.5 * ready;
  o[P.shinR] = kr + 0.5 * ready;
  o[P.footL] = fl - 0.15 * ready;
  o[P.footR] = fr - 0.15 * ready;
  o[P.thighLZ] = 0.06 + 0.12 * ready - 0.12 * run * w; // yugurganda oyoqlar o'rta chiziqqa yaqin tushadi
  o[P.thighRZ] = -o[P.thighLZ];
  // yonga yurish: oyoqlar kengayib, keyin yig'iladi
  const cross = 0.34 * lat * w * Math.sin(a);
  o[P.thighLZ] += cross + 0.1 * side * w;
  o[P.thighRZ] += -cross - 0.1 * side * w;
  // tik turganda og'irlikni oyoqdan oyoqqa o'tkazadi
  const idle = (1 - w) * Math.sin(time * 0.7);
  const sw = amp * 0.95 * Math.sin(a);
  o[P.armLX] = sw - 0.1 - 0.25 * ready;
  o[P.armRX] = -sw - 0.1 - 0.25 * ready;
  o[P.armLZ] = 0.14 + 0.1 * run + (gk ? 0.45 * (1 - w) : 0.05 * ready);
  o[P.armRZ] = -o[P.armLZ];
  o[P.foreL] = -(0.25 + w * (0.55 + 1.05 * run) + (gk ? 0.6 * (1 - w) : 0));
  o[P.foreR] = o[P.foreL];
  o[P.rx] = 0.03 + 0.12 * run + 0.12 * ready;
  o[P.rz] = 0.035 * idle;
  o[P.hipY] = 0.16 * amp * Math.sin(a);
  o[P.headY] = 0;
  o[P.chestX] = 0.05 + 0.13 * run + 0.1 * ready + breathe;
  o[P.chestY] = -0.36 * amp * Math.sin(a) + 0.05 * idle;
  o[P.headX] = -0.1 - 0.16 * run - 0.12 * ready;
  o[P.y] = ground(o) + run * w * 0.05 * Math.abs(Math.cos(a));
}

/** Bir martalik harakatlar davomiyligi (s). */
export const DUR: Record<number, number> = {
  [ACT.shoot]: 0.46, [ACT.slide]: 0.75, [ACT.poke]: 0.3, [ACT.dive]: 0.85, [ACT.header]: 0.45, [ACT.throw]: 0.5,
};

/**
 * o ga pozani yozadi. t: harakat boshlanganidan beri ulush (0..1), side: sakrash tomoni (modelga nisbatan, +1 = chap).
 */
/** Nishonlash: 0 tizzada sirpanish, 1 sakrash, 2 qanot yoyish, 3 qo'l silkitish, 4 ko'kragini kerish, 5 qo'llar tepada. */
function celebrate(o: Float32Array, v: number, time: number, kind: number) {
  const arms = (x: number, z: number, fore: number) => {
    o[P.armLX] = o[P.armRX] = x;
    o[P.armLZ] = z;
    o[P.armRZ] = -z;
    o[P.foreL] = o[P.foreR] = fore;
  };
  if (kind === 0) {
    arms(-0.7, 1.15, -0.1);
    o[P.headX] = -0.4;
    if (v < 3.5) {
      // tizzada, gavda orqaga
      o[P.rx] = -0.28;
      o[P.thighLX] = o[P.thighRX] = 0.28;
      o[P.thighLZ] = 0.16;
      o[P.thighRZ] = -0.16;
      o[P.shinL] = o[P.shinR] = 1.5;
      o[P.footL] = o[P.footR] = 0.7;
      o[P.y] = 0.5;
    }
  } else if (kind === 1) {
    const j = Math.abs(Math.sin(time * 4.6));
    arms(-2.8, 0.25, -0.15);
    o[P.y] += 0.42 * j;
    o[P.shinL] += 0.9 * j;
    o[P.shinR] += 0.9 * j;
  } else if (kind === 2) {
    arms(0, 1.5 + 0.12 * Math.sin(time * 6), -0.05);
    o[P.rz] += 0.12 * Math.sin(time * 3);
    o[P.headX] = -0.15;
  } else if (kind === 3) {
    o[P.armRX] = -2.6;
    o[P.armRZ] = -0.2 - 0.5 * Math.sin(time * 10);
    o[P.foreR] = -0.5;
    o[P.headX] = -0.2;
  } else if (kind === 4) {
    arms(0.35, 0.75, -1.5);
    o[P.chestX] = -0.25;
    o[P.headX] = -0.25;
  } else {
    arms(-2.7 + 0.25 * Math.sin(time * 9), 0.45, -0.25);
    o[P.headX] = -0.3;
    if (v < 1) o[P.y] += 0.22 * Math.abs(Math.sin(time * 5));
  }
}

export function poseOf(o: Float32Array, act: number, t: number, phase: number, v: number, time: number, side: number, gk: boolean, kind = 5, lat = 0) {
  locomotion(o, phase, act === ACT.stun ? 0 : v, time, gk, lat);
  if (act === ACT.shoot || act === ACT.poke) {
    // dvigatelda to'p darhol ketadi: harakat deyarli tegish lahzasidan boshlanadi
    const k = act === ACT.shoot ? 1 : 0.6;
    const back = 1 - ease(clamp01((t - 0.65) / 0.35));
    const mix = (i: number, val: number) => (o[i] = o[i] + (val - o[i]) * back);
    mix(P.thighRX, key(t, 0, 0.75 * k, 0.2, -0.85 * k, 0.45, -1.35 * k, 1, -0.4));
    mix(P.shinR, key(t, 0, 1.35 * k, 0.2, 0.25, 0.45, 0.1, 1, 0.6));
    mix(P.footR, key(t, 0, 0.5, 0.5, 0.35, 1, 0));
    mix(P.thighLX, key(t, 0, -0.25, 0.4, 0.1, 1, 0.15));
    mix(P.shinL, 0.35);
    mix(P.armLX, key(t, 0, 0.6, 0.4, -0.9, 1, -0.2));
    mix(P.armLZ, 0.95 * k);
    mix(P.armRX, key(t, 0, -0.5, 0.4, 0.8, 1, 0.1));
    mix(P.armRZ, -0.7 * k);
    mix(P.foreL, -0.4);
    mix(P.foreR, -0.5);
    mix(P.chestX, key(t, 0, -0.12, 0.35, 0.28, 1, 0.1));
    mix(P.chestY, key(t, 0, -0.35, 0.4, 0.35, 1, 0));
    o[P.y] = ground(o);
  } else if (act === ACT.slide) {
    const k = ease(clamp01(t / 0.18)) * (1 - ease(clamp01((t - 0.75) / 0.25)));
    const mix = (i: number, val: number) => (o[i] = o[i] + (val - o[i]) * k);
    mix(P.rx, -0.95);
    mix(P.rz, 0.35);
    mix(P.thighRX, -0.55);
    mix(P.shinR, 0.08);
    mix(P.footR, 0.3);
    mix(P.thighLX, -0.75);
    mix(P.shinL, 1.75);
    mix(P.chestX, 0.35);
    mix(P.headX, 0.35);
    mix(P.armLX, 0.9);
    mix(P.armLZ, 0.7);
    mix(P.armRX, -0.3);
    mix(P.armRZ, -1.1);
    mix(P.foreL, -0.3);
    mix(P.foreR, -0.3);
    mix(P.y, 0.2);
  } else if (act === ACT.dive) {
    const k = ease(clamp01(t / 0.3));
    const mix = (i: number, val: number) => (o[i] = o[i] + (val - o[i]) * k);
    mix(P.rz, -side * 1.38);
    mix(P.rx, 0);
    mix(P.chestX, -0.05);
    mix(P.armLX, -2.75);
    mix(P.armRX, -2.75);
    mix(P.armLZ, 0.12);
    mix(P.armRZ, -0.12);
    mix(P.foreL, -0.15);
    mix(P.foreR, -0.15);
    mix(P.thighLX, side > 0 ? 0.1 : -0.7);
    mix(P.thighRX, side > 0 ? -0.7 : 0.1);
    mix(P.shinL, side > 0 ? 0.2 : 1.1);
    mix(P.shinR, side > 0 ? 1.1 : 0.2);
    o[P.y] = key(t, 0, o[P.y], 0.3, 0.95, 0.75, 0.24, 1, 0.22);
  } else if (act === ACT.header) {
    const k = Math.sin(Math.PI * clamp01(t));
    o[P.y] += 0.38 * k;
    o[P.chestX] = key(t, 0, -0.3, 0.35, -0.35, 0.6, 0.45, 1, 0.1);
    o[P.headX] = key(t, 0, -0.2, 0.35, -0.3, 0.6, 0.35, 1, 0);
    o[P.armLZ] = 0.2 + 0.8 * k;
    o[P.armRZ] = -o[P.armLZ];
    o[P.shinL] = o[P.shinR] = 0.2 + 0.7 * k;
  } else if (act === ACT.throw) {
    const x = key(t, 0, -3.1, 0.35, -2.2, 0.7, -1.3, 1, -0.3);
    o[P.armLX] = o[P.armRX] = x;
    o[P.armLZ] = 0.05;
    o[P.armRZ] = -0.05;
    o[P.foreL] = o[P.foreR] = key(t, 0, -0.9, 0.4, -0.25, 1, -0.3);
    o[P.chestX] = key(t, 0, -0.25, 0.5, 0.3, 1, 0.1);
  } else if (act === ACT.cheer) {
    celebrate(o, v, time, kind);
  } else if (act === ACT.stun) {
    o[P.rx] += 0.2;
    o[P.chestX] += 0.25;
  }
}

export function applyPose(o: Float32Array, b: THREE.Bone[]) {
  b[BONE.hips].position.y = o[P.y];
  b[BONE.hips].rotation.set(o[P.rx], o[P.hipY], o[P.rz]);
  b[BONE.chest].rotation.set(o[P.chestX], o[P.chestY], 0);
  b[BONE.head].rotation.set(o[P.headX], -(o[P.chestY] + o[P.hipY]) * 0.9 + o[P.headY], 0);
  b[BONE.armL].rotation.set(o[P.armLX], 0, o[P.armLZ]);
  b[BONE.armR].rotation.set(o[P.armRX], 0, o[P.armRZ]);
  b[BONE.foreL].rotation.x = o[P.foreL];
  b[BONE.foreR].rotation.x = o[P.foreR];
  b[BONE.thighL].rotation.set(o[P.thighLX], 0, o[P.thighLZ]);
  b[BONE.thighR].rotation.set(o[P.thighRX], 0, o[P.thighRZ]);
  b[BONE.shinL].rotation.x = o[P.shinL];
  b[BONE.shinR].rotation.x = o[P.shinR];
  b[BONE.footL].rotation.x = o[P.footL];
  b[BONE.footR].rotation.x = o[P.footR];
}
