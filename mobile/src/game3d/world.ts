// 3D sahna: futbolchilar, to'p, soyalar, kameralar va avtomatik sifat sozlamasi.
import * as THREE from 'three';

import { H, W } from '@/game/core';

import { BONES, type Item, type Look, lookFor, makeAtlas, makeBody, makeSkeleton, paintCell, setRest, skinned, writeBones } from './body';
import { type Kits, REF_KIT } from './kits';
import { ACT, type Frame, STRIDE } from './frame';
import { JOINTS_AT, Men } from './men';
import { applyPose, DUR, P, POSE_N, poseOf } from './pose';
import { Quality, TIERS } from './quality';
import { makeStadium, SKIES, type Sky, type Stadium } from './stadium';

export type Actor = { team: 0 | 1; number: number; name: string; full?: string; isGK: boolean };
export type Shot =
  | { kind: 'play'; lead: number }
  | { kind: 'hero'; idx: number }
  /** Penalti: tepuvchi orqasidan darvozaga. */
  | { kind: 'pen'; goalX: number; mark: boolean }
  | { kind: 'intro'; t: number }
  | { kind: 'replay'; goalX: number; angle: number };

/** Yorug'lik yo'nalishi: soya shu tomonga cho'ziladi (balandlikning ulushi). */
const SUN = new THREE.Vector2(-0.75, -0.45);
/** Realistik futbolchilar. false qilinsa, eski model qaytadi. */
const NEW_MEN = true;
/** Projektorlar to'rt burchakdan: har futbolchidan to'rtta yumshoq soya. */
const FLOODS = [SUN, new THREE.Vector2(0.95, -0.55), new THREE.Vector2(-1.05, 0.5), new THREE.Vector2(0.8, 0.62)];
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
const shadowMaterial = (opacity: number, ref = 1) =>
  new THREE.MeshBasicMaterial({
    color: '#04140a', transparent: true, opacity, depthWrite: false,
    stencilWrite: true, stencilRef: ref, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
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
  parts: Look['parts'];
  actor: Actor;
  yaw: number;
  phase: number;
  act: number;
  actT: number;
  left: number;
  v: number;
  /** yonga yurish, burilishdagi og'ish, boshning burilishi */
  lat: number;
  bank: number;
  gaze: number;
  /** oldingi pozadan silliq o'tish */
  from: Float32Array;
  cur: Float32Array;
  blend: number;
};

/** Har futbolchining bo'yi va gavdasi sal boshqacha (ismga bog'liq). */
const setBuild = (root: THREE.Group, it: Item) => root.scale.set(it.look.tall * it.look.wide, it.look.tall, it.look.tall * it.look.wide);

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(35, 2, 0.5, 260);
  private scene = new THREE.Scene();
  private bodies: Body[] = [];
  private shadows: THREE.Object3D;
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
  readonly quality = new Quality();
  /** Eng yengil sifatda soya o'rniga oddiy dog'lar. */
  private blobs: THREE.InstancedMesh;
  private blobAt = new THREE.Matrix4();
  private time = 0;
  private tmp = new THREE.Vector3();
  private axis = new THREE.Vector3();

  private atlas: THREE.CanvasTexture | null = null;
  private men: Men | null = null;
  private rain: THREE.LineSegments | null = null;
  private ref = { x: 6, z: 6, vx: 0, vz: 0, lx: 0, lv: 0 };
  private all: Float32Array;

  constructor(canvas: HTMLCanvasElement, players: Actor[], private kits: Kits, sky: Sky, graphics: 0 | 1 | 2) {
    // hakam va yon hakam ham o'sha chizish buyrug'ida chiqadi (atlasda 24 ta joy bor)
    const actors: Actor[] = [...players, { team: 0, number: 0, name: 'Referee', isGK: false }, { team: 0, number: 0, name: 'Linesman', isGK: false }];
    const light = SKIES[sky];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(light.clear);
    const scene = this.scene;
    scene.add(new THREE.HemisphereLight('#f2f6ff', '#4b6a3a', light.amb));
    const sun = new THREE.DirectionalLight(sky === 'evening' ? '#ffd9b0' : '#ffffff', light.sun);
    sun.position.set(0.75, 1, 0.45);
    scene.add(sun);
    // qarama-qarshi tomondagi projektor: gavda chetlari qorayib qolmaydi
    const fill = new THREE.DirectionalLight('#dfe8ff', light.sun * (light.glow ? 0.55 : 0.25));
    fill.position.set(-0.8, 0.7, -0.5);
    scene.add(fill);
    this.stadium = makeStadium(this.renderer.capabilities.getMaxAnisotropy(), sky, kits.home.shirt);
    scene.add(this.stadium.group);

    // hamma futbolchi: bitta geometriya, bitta tekstura, suyaklar kadrda bir marta yuklanadi
    const N = actors.length;
    this.boneData = new Float32Array(BONES * 3 * 4 * N);
    this.boneTex = new THREE.DataTexture(this.boneData, BONES * 3, N, THREE.RGBAFormat, THREE.FloatType);
    this.all = new Float32Array(N * STRIDE);
    const items = actors.map((a) => this.item(a));
    if ((globalThis as { __men?: boolean }).__men ?? NEW_MEN) {
      setRest(JOINTS_AT);
      this.men = new Men(items, this.boneTex, (ref) => shadowMaterial(light.shadow, ref), light.glow ? FLOODS : [SUN], graphics === 1, this.renderer.capabilities.getMaxAnisotropy());
      this.shadows = this.men.shadows;
      scene.add(this.men.group);
      (globalThis as { __world?: World }).__world = this;
    } else {
    this.atlas = makeAtlas(items, graphics === 1 ? 1 : 1.5);
    const geo = makeBody();
    geo.setAttribute('aWho', new THREE.InstancedBufferAttribute(Float32Array.from(actors.keys()), 1));
    geo.instanceCount = N;
    const men = new THREE.Mesh(geo, skinned(new THREE.MeshLambertMaterial({ map: this.atlas }), this.boneTex));
    const lite = new THREE.InstancedBufferGeometry();
    for (const [k, a] of Object.entries(geo.attributes)) lite.setAttribute(k, a);
    lite.setIndex(geo.index);
    lite.setDrawRange(0, geo.userData.solid);
    lite.instanceCount = N;
    this.shadows = new THREE.Mesh(lite, skinned(shadowMaterial(light.shadow), this.boneTex, SUN));
    this.shadows.renderOrder = -5;
    men.frustumCulled = this.shadows.frustumCulled = false;
    scene.add(this.shadows, men);
    }
    actors.forEach((actor, i) => {
      const bones = makeSkeleton();
      const root = new THREE.Group();
      root.add(bones[0]);
      setBuild(root, items[i]);
      this.bodies.push({
        root, bones, parts: items[i].look.parts, actor, yaw: actor.team === 0 ? Math.PI / 2 : -Math.PI / 2, phase: i * 0.37, act: 0, actT: 0, left: 0, v: 0, lat: 0, bank: 0, gaze: 0,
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
    const spot = new THREE.CircleGeometry(0.42, 12);
    spot.rotateX(-Math.PI / 2);
    this.blobs = new THREE.InstancedMesh(spot, new THREE.MeshBasicMaterial({ color: '#04140a', transparent: true, opacity: 0.32, depthWrite: false }), N);
    this.blobs.renderOrder = -5;
    this.blobs.frustumCulled = false;
    scene.add(this.blobs);
    this.ballShadow = flat(new THREE.CircleGeometry(0.17, 14), '#04140a', 0.5, -4);
    this.ring = flat(new THREE.RingGeometry(0.52, 0.68, 28), '#3df5a0', 0.95, -6);
    this.land = flat(new THREE.RingGeometry(0.75, 0.95, 28), '#ffffff', 0.7, -6);
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.26, 4), new THREE.MeshBasicMaterial({ color: '#3df5a0' }));
    this.arrow.rotation.x = Math.PI;
    scene.add(this.arrow);
    this.quality.choose(graphics);
    this.applyQuality();
    if (sky === 'rain') {
      const n = 500;
      const pos = new Float32Array(n * 6);
      for (let i = 0; i < n; i++) {
        const x = (Math.random() - 0.5) * 44;
        const y = Math.random() * 14;
        const z = (Math.random() - 0.5) * 44;
        pos.set([x, y, z, x + 0.08, y + 0.7, z], i * 6);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#cfe0f5', transparent: true, opacity: 0.35, depthWrite: false }));
      this.rain.frustumCulled = false;
      scene.add(this.rain);
    }
  }

  private item(a: Actor): Item {
    const kit = a.number === 0 ? REF_KIT : this.kits[a.team === 0 ? (a.isGK ? 'gkHome' : 'home') : a.isGK ? 'gkAway' : 'away'];
    return { kit, number: a.number, name: a.name, look: lookFor(a.full ?? a.name) };
  }

  /** Almashtirilgan futbolchi: ismi, raqami va ko'rinishi qayta chiziladi. */
  repaint(i: number, a: Actor) {
    const it = this.item(a);
    this.men?.repaint(i, it);
    if (this.atlas) {
      paintCell((this.atlas.image as HTMLCanvasElement).getContext('2d')!, i, it);
      this.atlas.needsUpdate = true;
    }
    this.bodies[i].actor = { ...a };
    this.bodies[i].parts = it.look.parts;
    setBuild(this.bodies[i].root, it);
  }

  /** Hakam to'pdan sal orqada yuradi, yon hakam uzoq chiziq bo'ylab. */
  private officials(f: Frame, dt: number) {
    const n = this.bodies.length - 2;
    const p = this.all;
    p.set(f.p);
    const r = this.ref;
    const step = (from: number, to: number, v: number, max: number) => {
      const want = clamp((to - from) * 1.6, -max, max);
      return v + (want - v) * (1 - Math.exp(-4 * dt));
    };
    const tx = clamp(f.ball[0] * 0.92 + (f.ball[0] > 0 ? -7 : 7), -H / 2 + 12, H / 2 - 12);
    const tz = clamp(f.ball[2] * 0.8 - 8, -W / 2 + 6, W / 2 - 6);
    if (Math.hypot(tx - r.x, tz - r.z) > 45) Object.assign(r, { x: tx, z: tz });
    r.vx = step(r.x, tx, r.vx, 6);
    r.vz = step(r.z, tz, r.vz, 6);
    r.lv = step(r.lx, clamp(f.ball[0], 0, H / 2), r.lv, 6.5);
    r.x += r.vx * dt;
    r.z += r.vz * dt;
    r.lx += r.lv * dt;
    const put = (i: number, x: number, z: number, vx: number, vz: number, hx: number, hz: number) => {
      const o = i * STRIDE;
      const sp = Math.hypot(vx, vz);
      const l = Math.hypot(hx, hz) || 1;
      p.set([x, z, vx, vz, sp > 1.2 ? vx / sp : hx / l, sp > 1.2 ? vz / sp : hz / l, ACT.none, 0, 0], o);
    };
    put(n, r.x, r.z, r.vx, r.vz, f.ball[0] - r.x, f.ball[2] - r.z);
    put(n + 1, r.lx, -W / 2 - 1.2, r.lv, 0, 0, 1);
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
    return Math.min(TIERS[this.quality.tier].ratio, window.devicePixelRatio || 1);
  }

  /** O'rtacha kadr vaqti bo'yicha sifatni pasaytiradi yoki (ehtiyotkor) oshiradi. */
  adapt(avgMs: number, workMs: number) {
    if (this.quality.second(avgMs, workMs)) this.applyQuality();
  }

  private applyQuality() {
    const t = TIERS[this.quality.tier];
    this.renderer.setPixelRatio(this.ratio());
    this.shadows.visible = t.shadows;
    if (this.men) this.men.shadows.children.forEach((m, i) => (m.visible = i < (this.quality.tier > 2 ? 4 : 2)));
    this.blobs.visible = !t.shadows;
    this.stadium.setFans(t.fans);
  }

  /** Kadrni sahnaga qo'yadi va chizadi. dt: animatsiya vaqti (takrorda sekinroq). */
  draw(f: Frame, dt: number, shot: Shot, excited: boolean) {
    this.time += dt;
    this.officials(f, dt);
    for (let i = 0; i < this.bodies.length; i++) this.pose(this.bodies[i], this.all, i * STRIDE, dt, f.ball, i === f.scorer ? f.celeb : (f.celeb + i) % 2 ? 1 : 5);
    this.moveCamera(f, dt, shot);
    this.bodies.forEach((b, i) => writeBones(b.bones, b.parts, this.boneData, i * BONES * 12, !this.blocks(b, i, shot)));
    this.boneTex.needsUpdate = true;
    this.men?.detail(this.eye, (i) => this.bodies[i].root.position, shot.kind === 'play' ? 0 : this.quality.tier < 2 ? 2 : 5, 15); // o'yin kamerasi uzoq: yengil model yetadi
    if (this.blobs.visible) {
      this.bodies.forEach((b, i) => this.blobs.setMatrixAt(i, this.blobAt.makeTranslation(b.root.position.x, 0.012, b.root.position.z)));
      this.blobs.instanceMatrix.needsUpdate = true;
    }
    this.placeBall(f);

    const marks = (shot.kind === 'play' || (shot.kind === 'pen' && shot.mark)) && f.controlled >= 0;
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

    if (this.rain) {
      this.rain.position.set(this.look.x, -((this.time * 16) % 7), this.look.z + 6);
      this.rain.visible = this.quality.tier > 0;
    }
    this.stadium.near.visible = shot.kind !== 'play';
    this.stadium.tick(this.time, excited);
    this.renderer.render(this.scene, this.camera);
  }

  private pose(b: Body, p: Float32Array, o: number, dt: number, ball: Frame['ball'], celeb: number) {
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
    // yurish yo'nalishi gavdaga nisbatan: oldinga, orqaga yoki yonga
    const sn = Math.sin(b.yaw);
    const cs = Math.cos(b.yaw);
    const ahead = p[o + 2] * sn + p[o + 3] * cs;
    const left = p[o + 2] * cs - p[o + 3] * sn;
    const back = ahead < -0.4 && -ahead > Math.abs(left) * 0.5 ? -1 : 1;
    const ease = 1 - Math.exp(-8 * dt);
    b.lat += ((v > 0.6 ? clamp((left / v) * 1.3, -1, 1) : 0) * back - b.lat) * ease;
    b.phase = (b.phase + 1 + (back * dt * b.v) / (1.25 + 0.38 * b.v)) % 1;
    const yaw = Math.atan2(p[o + 4], p[o + 5]);
    const was = b.yaw;
    b.yaw = lerpAngle(b.yaw, yaw, 1 - Math.exp(-13 * dt));
    // burilishda gavda ichkariga og'adi, bosh to'pni kuzatadi
    if (dt > 0) b.bank += (clamp((lerpAngle(was, b.yaw, 1) - was) / dt * b.v * -0.011, -0.3, 0.3) - b.bank) * ease;
    const toBall = lerpAngle(b.yaw, Math.atan2(ball[0] - p[o], ball[2] - p[o + 1]), 1) - b.yaw;
    b.gaze += ((Math.abs(toBall) < 2 ? clamp(toBall, -1, 1) : 0) - b.gaze) * ease * 0.7;
    // darvozabon qaysi yelkasiga yiqiladi: maydondagi yo'nalish -> modelning chap/o'ng tomoni
    const side = p[o + 8] * -Math.sin(b.yaw) >= 0 ? 1 : -1;
    const t = DUR[act] ? Math.min(1, b.actT / DUR[act]) : 0;
    poseOf(b.cur, act, t, b.phase, b.v, this.time + b.actor.number, side, b.actor.isGK, celeb, b.lat);
    if (act === ACT.none) {
      b.cur[P.rz] += b.bank;
      b.cur[P.headY] = b.gaze;
    }
    if (b.blend < 1) for (let i = 0; i < POSE_N; i++) b.cur[i] = b.from[i] + (b.cur[i] - b.from[i]) * b.blend;
    applyPose(b.cur, b.bones);
    b.root.position.set(p[o], 0, p[o + 1]);
    b.root.rotation.y = b.yaw;
    b.root.updateMatrixWorld(true);
  }

  /** Yaqin plandagi kamera bilan qahramon orasiga tushib qolgan futbolchi ko'rsatilmaydi. */
  private blocks(b: Body, i: number, shot: Shot) {
    if (shot.kind === 'play' || shot.kind === 'pen' || (shot.kind === 'hero' && shot.idx === i)) return false;
    const p = b.root.position;
    const d = Math.hypot(p.x - this.eye.x, p.z - this.eye.z);
    if (shot.kind === 'intro') return false;
    if (shot.kind === 'replay') return d < 3.6;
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
    } else if (shot.kind === 'pen') {
      const s = Math.sign(shot.goalX);
      look.set(shot.goalX, 0.1, 0);
      eye.set(shot.goalX - s * 20.5, 3.6, s * 1.8);
    } else if (shot.kind === 'hero') {
      const o = shot.idx * STRIDE;
      const x = f.p[o];
      const z = f.p[o + 1];
      look.set(x, 1.15, z);
      // yuzi ko'rinadigan tomondan
      eye.set(x + f.p[o + 4] * 8.5, 2.3, z + f.p[o + 5] * 8.5 + 2);
      eye.x = clamp(eye.x, -H / 2 - 1, H / 2 + 1);
      eye.z = clamp(eye.z, -W / 2 - 3, W / 2 + 12);
      rate = 5; // yugurayotgan odam kameraga urilib qolmasin
    } else if (shot.kind === 'intro') {
      // tribunadan markazga silliq tushish
      const k = clamp(shot.t, 0, 1);
      const e = k * k * (3 - 2 * k);
      look.set(-18 * (1 - e), 0.6 + 5 * (1 - e), -3.6 - 14 * (1 - e));
      eye.set(34 * (1 - e), CAM_UP + 10 * (1 - e), CAM_BACK + 4 * (1 - e));
      rate = 60;
    } else if (shot.angle === 1) {
      // yon tomondan, past kamera
      look.set(bx + Math.sign(shot.goalX) * 1.5, 1 + by * 0.4, bz);
      eye.set(clamp(bx * 0.6 + shot.goalX * 0.4, -H / 2 + 8, H / 2 - 8), 3.2, bz + 15);
      rate = 4;
    } else if (shot.angle === 2) {
      // darvoza orqasidan
      look.set(shot.goalX - Math.sign(shot.goalX) * 7, 0.8 + by * 0.2, bz * 0.6);
      eye.set(shot.goalX + Math.sign(shot.goalX) * 11, 6.2, bz * 0.3 + 3);
      rate = 3;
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
