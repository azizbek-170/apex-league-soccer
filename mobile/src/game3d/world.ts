// 3D sahna: futbolchilar, to'p, soyalar, kameralar va avtomatik sifat sozlamasi.
import * as THREE from 'three';

import { H, W } from '@/game/core';

import { BONES, KITS, lookFor, makeAtlas, makeBody, makeSkeleton, skinned, writeBones } from './body';
import { type Frame, STRIDE } from './frame';
import { applyPose, DUR, POSE_N, poseOf } from './pose';
import { makeStadium, type Stadium } from './stadium';

export type Actor = { team: 0 | 1; number: number; name: string; isGK: boolean };
export type Shot =
  | { kind: 'play'; lead: number }
  | { kind: 'hero'; idx: number }
  | { kind: 'replay'; goalX: number };

/** Yorug'lik yo'nalishi: soya shu tomonga cho'ziladi (balandlikning ulushi). */
const SUN = new THREE.Vector2(-0.75, -0.45);
/** Kamera markazida ekran eniga sig'adigan masofa (m). */
const VIEW_WIDTH = 31;
const CAM_BACK = 25;
const CAM_UP = 11.5;

const lerpAngle = (a: number, b: number, k: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};
const clamp = THREE.MathUtils.clamp;

/** Stencil: tananing ustma-ust tushgan bo'laklari soyani ikki marta qoraytirmaydi. */
const shadowMaterial = () =>
  new THREE.MeshBasicMaterial({
    color: '#04140a', transparent: true, opacity: 0.42, depthWrite: false,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
  });

function ballTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, 128, 64);
  c.fillStyle = '#1d2433';
  for (const [x, y, r] of [[10, 20, 8], [42, 20, 8], [74, 20, 8], [106, 20, 8], [26, 44, 8], [58, 44, 8], [90, 44, 8], [122, 44, 8]]) {
    c.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.85);
    }
    c.fill();
  }
  c.fillStyle = '#ff4d6d';
  c.fillRect(0, 31, 128, 2);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

type Body = {
  root: THREE.Group;
  bones: THREE.Bone[];
  actor: Actor;
  yaw: number;
  phase: number;
  act: number;
  actT: number;
  left: number;
  v: number;
  /** oldingi pozadan silliq o'tish */
  from: Float32Array;
  cur: Float32Array;
  blend: number;
};

/** Sifat pog'onalari: 0 = eng yengil. */
const TIERS = [
  { ratio: 0.6, shadows: false },
  { ratio: 0.8, shadows: true },
  { ratio: 1, shadows: true },
  { ratio: 1.35, shadows: true },
  { ratio: 1.8, shadows: true },
];

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(35, 2, 0.5, 260);
  private scene = new THREE.Scene();
  private bodies: Body[] = [];
  private shadows: THREE.Mesh;
  private boneData: Float32Array<ArrayBuffer>;
  private boneTex: THREE.DataTexture;
  private stadium: Stadium;
  private ball: THREE.Mesh;
  private ballShadow: THREE.Mesh;
  private ring: THREE.Mesh;
  private arrow: THREE.Mesh;
  private land: THREE.Mesh;
  private look = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private lastBall = new THREE.Vector3();
  private shot = '';
  private tier = 3;
  private slow = 0;
  private fast = 0;
  private time = 0;
  private tmp = new THREE.Vector3();
  private axis = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, actors: Actor[]) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor('#070b18');
    const scene = this.scene;
    scene.add(new THREE.HemisphereLight('#f2f6ff', '#4b6a3a', 1.9));
    const sun = new THREE.DirectionalLight('#ffffff', 2.1);
    sun.position.set(0.75, 1, 0.45);
    scene.add(sun);
    this.stadium = makeStadium(this.renderer.capabilities.getMaxAnisotropy());
    scene.add(this.stadium.group);

    // hamma futbolchi: bitta geometriya, bitta tekstura, suyaklar kadrda bir marta yuklanadi
    const N = actors.length;
    this.boneData = new Float32Array(BONES * 3 * 4 * N);
    this.boneTex = new THREE.DataTexture(this.boneData, BONES * 3, N, THREE.RGBAFormat, THREE.FloatType);
    const looks = actors.map((a, i) => lookFor(a.number * 31 + i * 7 + a.name.length));
    const atlas = makeAtlas(
      actors.map((a, i) => ({
        kit: KITS[a.team === 0 ? (a.isGK ? 'gkHome' : 'home') : a.isGK ? 'gkAway' : 'away'], number: a.number, name: a.name, look: looks[i],
      })),
    );
    const geo = makeBody();
    geo.setAttribute('aWho', new THREE.InstancedBufferAttribute(Float32Array.from(actors.keys()), 1));
    geo.instanceCount = N;
    const men = new THREE.Mesh(geo, skinned(new THREE.MeshLambertMaterial({ map: atlas }), this.boneTex));
    this.shadows = new THREE.Mesh(geo, skinned(shadowMaterial(), this.boneTex, SUN));
    this.shadows.renderOrder = -5;
    men.frustumCulled = this.shadows.frustumCulled = false;
    scene.add(this.shadows, men);
    actors.forEach((actor, i) => {
      const bones = makeSkeleton(looks[i].style);
      const root = new THREE.Group();
      root.add(bones[0]);
      this.bodies.push({
        root, bones, actor, yaw: actor.team === 0 ? Math.PI / 2 : -Math.PI / 2, phase: i * 0.37, act: 0, actT: 0, left: 0, v: 0,
        from: new Float32Array(POSE_N), cur: new Float32Array(POSE_N), blend: 1,
      });
    });

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), new THREE.MeshLambertMaterial({ map: ballTexture(), emissive: '#3a3a3a' }));
    scene.add(this.ball);
    const flat = (g: THREE.BufferGeometry, color: string, opacity: number, order: number) => {
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      m.renderOrder = order;
      scene.add(m);
      return m;
    };
    this.ballShadow = flat(new THREE.CircleGeometry(0.17, 14), '#04140a', 0.5, -4);
    this.ring = flat(new THREE.RingGeometry(0.52, 0.68, 28), '#3df5a0', 0.95, -6);
    this.land = flat(new THREE.RingGeometry(0.75, 0.95, 28), '#ffffff', 0.7, -6);
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.26, 4), new THREE.MeshBasicMaterial({ color: '#3df5a0' }));
    this.arrow.rotation.x = Math.PI;
    scene.add(this.arrow);
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    const dist = Math.hypot(CAM_BACK, CAM_UP);
    this.camera.fov = clamp((2 * Math.atan(VIEW_WIDTH / 2 / dist / this.camera.aspect) * 180) / Math.PI, 24, 60);
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.ratio());
    this.renderer.setSize(w, h, false);
  }

  private ratio() {
    return Math.min(TIERS[this.tier].ratio, window.devicePixelRatio || 1);
  }

  get quality() {
    return this.tier;
  }

  /** O'rtacha kadr vaqti bo'yicha sifatni pasaytiradi yoki (ehtiyotkor) oshiradi. */
  adapt(avgMs: number, workMs: number) {
    if (avgMs > 24) {
      this.fast = 0;
      if (++this.slow >= 2 && this.tier > 0) this.setTier(this.tier - 1);
    } else if (avgMs < 17.5 && workMs < 8) {
      this.slow = 0;
      if (++this.fast >= 12 && this.tier < TIERS.length - 1 && !this.dropped) this.setTier(this.tier + 1);
    } else this.slow = this.fast = 0;
  }

  private dropped = false;
  private setTier(t: number) {
    if (t < this.tier) this.dropped = true; // bir marta tushgan telefonda qayta oshirmaymiz (sakrab turmasin)
    this.tier = t;
    this.slow = this.fast = 0;
    this.renderer.setPixelRatio(this.ratio());
    this.shadows.visible = TIERS[t].shadows;
  }

  /** Kadrni sahnaga qo'yadi va chizadi. dt: animatsiya vaqti (takrorda sekinroq). */
  draw(f: Frame, dt: number, shot: Shot, excited: boolean) {
    this.time += dt;
    for (let i = 0; i < this.bodies.length; i++) this.pose(this.bodies[i], f.p, i * STRIDE, dt);
    this.moveCamera(f, dt, shot);
    this.bodies.forEach((b, i) => writeBones(b.bones, this.boneData, i * BONES * 12, !this.blocks(b, i, shot)));
    this.boneTex.needsUpdate = true;
    this.placeBall(f);

    const marks = shot.kind === 'play' && f.controlled >= 0;
    this.ring.visible = this.arrow.visible = marks;
    if (marks) {
      const x = f.p[f.controlled * STRIDE];
      const z = f.p[f.controlled * STRIDE + 1];
      this.ring.position.set(x, 0.02, z);
      this.arrow.position.set(x, 2.25 + Math.sin(this.time * 5) * 0.05, z);
      this.arrow.rotation.y = this.time * 2;
    }
    this.land.visible = shot.kind === 'play' && !!f.land;
    if (f.land) this.land.position.set(f.land[0], 0.02, f.land[1]);

    this.stadium.near.visible = shot.kind !== 'play';
    this.stadium.tick(this.time, excited);
    this.renderer.render(this.scene, this.camera);
  }

  private pose(b: Body, p: Float32Array, o: number, dt: number) {
    const v = Math.hypot(p[o + 2], p[o + 3]);
    b.v += (v - b.v) * (1 - Math.exp(-14 * dt));
    const act = p[o + 6];
    if (act !== b.act || p[o + 7] > b.left + 0.05) {
      b.from.set(b.cur);
      b.blend = 0;
      b.act = act;
      b.actT = 0;
    }
    b.left = p[o + 7];
    b.actT += dt;
    b.blend = Math.min(1, b.blend + dt / 0.11);
    b.phase = (b.phase + (dt * b.v) / (1.25 + 0.38 * b.v)) % 1;
    const yaw = Math.atan2(p[o + 4], p[o + 5]);
    b.yaw = lerpAngle(b.yaw, yaw, 1 - Math.exp(-13 * dt));
    // darvozabon qaysi yelkasiga yiqiladi: maydondagi yo'nalish -> modelning chap/o'ng tomoni
    const side = p[o + 8] * -Math.sin(b.yaw) >= 0 ? 1 : -1;
    const t = DUR[act] ? Math.min(1, b.actT / DUR[act]) : 0;
    poseOf(b.cur, act, t, b.phase, b.v, this.time + b.actor.number, side, b.actor.isGK);
    if (b.blend < 1) for (let i = 0; i < POSE_N; i++) b.cur[i] = b.from[i] + (b.cur[i] - b.from[i]) * b.blend;
    applyPose(b.cur, b.bones);
    b.root.position.set(p[o], 0, p[o + 1]);
    b.root.rotation.y = b.yaw;
    b.root.updateMatrixWorld(true);
  }

  /** Yaqin plandagi kamera bilan qahramon orasiga tushib qolgan futbolchi ko'rsatilmaydi. */
  private blocks(b: Body, i: number, shot: Shot) {
    if (shot.kind === 'play' || (shot.kind === 'hero' && shot.idx === i)) return false;
    const p = b.root.position;
    const d = Math.hypot(p.x - this.eye.x, p.z - this.eye.z);
    if (shot.kind === 'replay') return d < 2.2;
    const lx = this.look.x - this.eye.x;
    const lz = this.look.z - this.eye.z;
    const len = Math.hypot(lx, lz) || 1;
    const along = ((p.x - this.eye.x) * lx + (p.z - this.eye.z) * lz) / len;
    const off = Math.abs((p.x - this.eye.x) * lz - (p.z - this.eye.z) * lx) / len;
    return along < len - 0.5 && (off < 1.1 || d < 2.5);
  }

  private placeBall(f: Frame) {
    const [x, y, z] = f.ball;
    const dx = x - this.lastBall.x;
    const dz = z - this.lastBall.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-4 && d < 3) this.ball.rotateOnWorldAxis(this.axis.set(dz / d, 0, -dx / d), d / 0.15);
    this.lastBall.set(x, y, z);
    this.ball.position.set(x, y + 0.15, z);
    this.ballShadow.position.set(x + y * SUN.x, 0.015, z + y * SUN.y);
    this.ballShadow.scale.setScalar(1 + Math.min(1.5, y * 0.12));
  }

  private moveCamera(f: Frame, dt: number, shot: Shot) {
    const cut = this.shot !== shot.kind;
    this.shot = shot.kind;
    const [bx, by, bz] = f.ball;
    let rate = 4.5;
    const look = this.tmp;
    const eye = this.axis;
    if (shot.kind === 'play') {
      const x = clamp(bx + shot.lead, -H / 2 + 9, H / 2 - 9);
      // uzoq chiziqda tribuna ekranni egallab olmasin, yaqin chiziqda futbolchi ekrandan chiqmasin
      const z = clamp(bz, -W / 2 + 9, W / 2 - 6);
      look.set(x, 0.6, z - 3.6); // tepada tribuna ko'rinib tursin
      eye.set(x, CAM_UP, z + CAM_BACK);
    } else if (shot.kind === 'hero') {
      const o = shot.idx * STRIDE;
      const x = f.p[o];
      const z = f.p[o + 1];
      look.set(x, 1.15, z);
      // yuzi ko'rinadigan tomondan
      eye.set(x + f.p[o + 4] * 5.5, 1.9, z + f.p[o + 5] * 5.5 + 1.5);
      eye.x = clamp(eye.x, -H / 2 - 1, H / 2 + 1);
      eye.z = clamp(eye.z, -W / 2 - 3, W / 2 + 12);
      rate = 2.5;
    } else {
      // zarba beruvchi orqasidan darvozaga
      const dx = shot.goalX - bx;
      const d = Math.max(1, Math.hypot(dx, bz));
      const back = 7.5;
      look.set(bx + (dx / d) * 6, 1 + by * 0.3, bz - (bz / d) * 6);
      eye.set(bx - (dx / d) * back, 2.6 + by * 0.25, bz + (bz / d) * back + 1.2);
      // darvoza yaqinida kamera to'r ichiga kirib ketmasin
      eye.x = shot.goalX > 0 ? Math.min(eye.x, shot.goalX - 9) : Math.max(eye.x, shot.goalX + 9);
      rate = 3;
    }
    const k = cut ? 1 : 1 - Math.exp(-rate * Math.max(dt, 1 / 240));
    this.look.lerp(look, k);
    this.eye.lerp(eye, k);
    this.camera.position.copy(this.eye);
    this.camera.lookAt(this.look);
  }

  /** Dunyo nuqtasining ekrandagi o'rni (0..1). */
  screen(x: number, y: number, z: number): [number, number] {
    this.tmp.set(x, y, z).project(this.camera);
    return [(this.tmp.x + 1) / 2, (1 - this.tmp.y) / 2];
  }

  dispose() {
    this.renderer.dispose();
  }
}
