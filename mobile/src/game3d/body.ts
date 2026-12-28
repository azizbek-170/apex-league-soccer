// Futbolchi modeli: hammasi kodda quriladi (tashqi model yo'q). Bitta silliq "teri" + 13 ta suyak,
// har biriga 256x256 rasm (forma, raqam, yuz) umumiy atlasda. 22 futbolchi bitta chizish buyrug'ida chiqadi.
import * as THREE from 'three';

export const BONE = {
  hips: 0, chest: 1, head: 2, armL: 3, foreL: 4, armR: 5, foreR: 6,
  thighL: 7, shinL: 8, footL: 9, thighR: 10, shinR: 11, footR: 12, hair: 13,
} as const;

/** Suyak: ota va tinch holatdagi o'rni (metr). Model +Z ga qaraydi, chap qo'l +X tomonda. */
const REST: [parent: number, x: number, y: number, z: number][] = [
  [-1, 0, 0.95, 0],
  [0, 0, 1.1, 0],
  [1, 0, 1.51, 0],
  [1, 0.19, 1.42, 0], [3, 0.215, 1.14, 0],
  [1, -0.19, 1.42, 0], [5, -0.215, 1.14, 0],
  [0, 0.09, 0.92, 0], [7, 0.09, 0.5, 0], [8, 0.09, 0.09, 0],
  [0, -0.09, 0.92, 0], [10, -0.09, 0.5, 0], [11, -0.09, 0.09, 0],
  [2, 0, 1.7, 0], // soch: alohida suyak, soch turi shu suyakning kattaligi bilan beriladi
];
export const BONES = REST.length;
/** 0 = qisqa, 1 = juda qisqa, 2 = jingalak, 3 = qirilgan (faqat bo'yalgan) */
export const HAIR_SCALE = [1, 0.95, 1.18, 0.7];

export function makeSkeleton(hair: number) {
  const bones = REST.map(() => new THREE.Bone());
  REST.forEach(([parent, x, y, z], i) => {
    const o = parent < 0 ? [0, 0, 0] : REST[parent].slice(1);
    bones[i].position.set(x - o[0], y - o[1], z - o[2]);
    if (parent >= 0) bones[parent].add(bones[i]);
  });
  bones[BONE.hair].scale.setScalar(HAIR_SCALE[hair]);
  return bones;
}

/** Suyaklarning hozirgi matritsalarini (teri uchun) 3 qatordan yozadi. show = false: futbolchi yashirin. */
export function writeBones(bones: THREE.Bone[], out: Float32Array, at: number, show: boolean) {
  for (let i = 0; i < BONES; i++) {
    const e = bones[i].matrixWorld.elements;
    const [, x, y, z] = REST[i];
    for (let r = 0; r < 3; r++) {
      const o = at + (i * 3 + r) * 4;
      out[o] = show ? e[r] : 0;
      out[o + 1] = show ? e[r + 4] : 0;
      out[o + 2] = show ? e[r + 8] : 0;
      out[o + 3] = show ? e[r + 12] - e[r] * x - e[r + 4] * y - e[r + 8] * z : 0;
    }
  }
}

type Ring = {
  y: number;
  rx: number;
  rz: number;
  x?: number;
  z?: number;
  /** old tomoni balandroq (soch chizig'i) */
  tilt?: number;
  b: number;
  /** ikkinchi suyak va uning ulushi */
  b2?: number;
  w2?: number;
};
/** Tekstura bo'lagi (256 lik kanvasda px). */
type Area = [x: number, y: number, w: number, h: number];

const TEX = 256;
const A = {
  torso: [0, 0, 256, 112] as Area,
  shorts: [0, 114, 256, 28] as Area,
  head: [0, 144, 128, 64] as Area,
  sock: [0, 210, 128, 44] as Area,
  sleeve: [130, 144, 124, 30] as Area,
  skin: [134, 180, 20, 20] as Area,
  hair: [164, 180, 20, 20] as Area,
  shoe: [194, 180, 20, 20] as Area,
};

class Builder {
  pos: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  /** suyak 1, suyak 2, ikkinchisining ulushi */
  bone: number[] = [];
  seams: [number, number][] = [];

  /** Halqalardan silliq naycha. axis 'y': pastdan tepaga, axis 'z': orqadan oldinga (oyoq kiyimi). */
  tube(rings: Ring[], n: number, area: Area, axis: 'y' | 'z' = 'y') {
    const base = this.pos.length / 3;
    const lo = rings[0].y;
    const hi = rings[rings.length - 1].y;
    for (const r of rings) {
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const a = Math.PI / 2 + u * Math.PI * 2; // chok yonda: orqa u=.25, old u=.75
        const s = Math.sin(a);
        const c = Math.cos(a);
        if (axis === 'y') this.pos.push((r.x ?? 0) + s * r.rx, r.y + (r.tilt ?? 0) * c, (r.z ?? 0) + c * r.rz);
        else this.pos.push((r.x ?? 0) + s * r.rx, (r.z ?? 0) + c * r.rz, r.y);
        const v = (r.y - lo) / (hi - lo);
        this.uv.push((area[0] + 1 + u * (area[2] - 2)) / TEX, 1 - (area[1] + 1 + (1 - v) * (area[3] - 2)) / TEX);
        this.bone.push(r.b, r.b2 ?? r.b, r.w2 ?? 0);
      }
    }
    const m = n + 1;
    for (let j = 0; j < rings.length; j++) this.seams.push([base + j * m, base + j * m + n]);
    for (let j = 0; j < rings.length - 1; j++)
      for (let i = 0; i < n; i++) {
        const p = base + j * m + i;
        if (axis === 'y') this.idx.push(p, p + 1, p + m, p + 1, p + m + 1, p + m);
        else this.idx.push(p, p + m, p + 1, p + 1, p + m, p + m + 1);
      }
  }

  build() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aBone', new THREE.Float32BufferAttribute(this.bone, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    // naycha chokida normalni tenglashtiramiz, aks holda chiziq ko'rinadi
    const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    const w = new THREE.Vector3();
    for (const [a, b] of this.seams) {
      v.fromBufferAttribute(nrm, a).add(w.fromBufferAttribute(nrm, b)).normalize();
      nrm.setXYZ(a, v.x, v.y, v.z);
      nrm.setXYZ(b, v.x, v.y, v.z);
    }
    return g;
  }
}

export function makeBody() {
  const { hips, chest, head } = BONE;
  const b = new Builder();
  // futbolka
  b.tube(
    [
      { y: 0.885, rx: 0.14, rz: 0.1, b: hips },
      { y: 0.88, rx: 0.176, rz: 0.13, b: hips },
      { y: 1.0, rx: 0.164, rz: 0.122, b: hips, b2: chest, w2: 0.35 },
      { y: 1.12, rx: 0.166, rz: 0.12, b: chest, b2: hips, w2: 0.35 },
      { y: 1.26, rx: 0.187, rz: 0.13, b: chest },
      { y: 1.36, rx: 0.2, rz: 0.13, b: chest },
      { y: 1.425, rx: 0.186, rz: 0.112, b: chest },
      { y: 1.47, rx: 0.12, rz: 0.085, b: chest },
      { y: 1.5, rx: 0.062, rz: 0.062, b: chest },
    ],
    14, A.torso,
  );
  // bo'yin va bosh
  b.tube([{ y: 1.43, rx: 0.12, rz: 0.085, b: chest }, { y: 1.488, rx: 0.066, rz: 0.066, b: chest }, { y: 1.5, rx: 0.053, rz: 0.056, b: chest }, { y: 1.58, rx: 0.048, rz: 0.054, z: 0.004, b: head }], 8, A.skin);
  b.tube(
    [
      { y: 1.532, rx: 0.02, rz: 0.03, z: 0.03, b: head },
      { y: 1.548, rx: 0.046, rz: 0.058, z: 0.022, b: head },
      { y: 1.59, rx: 0.064, rz: 0.08, z: 0.012, b: head },
      { y: 1.65, rx: 0.075, rz: 0.092, z: 0.006, b: head },
      { y: 1.71, rx: 0.076, rz: 0.094, z: 0.002, b: head },
      { y: 1.765, rx: 0.062, rz: 0.078, b: head },
      { y: 1.795, rx: 0.001, rz: 0.001, b: head },
    ],
    16, A.head,
  );
  // burun va quloqlar
  b.tube(
    [
      { y: 1.626, rx: 0.004, rz: 0.004, z: 0.092, b: head },
      { y: 1.632, rx: 0.013, rz: 0.013, z: 0.096, b: head },
      { y: 1.65, rx: 0.009, rz: 0.012, z: 0.094, b: head },
      { y: 1.676, rx: 0.006, rz: 0.006, z: 0.09, b: head },
    ],
    6, A.skin,
  );
  for (const s of [1, -1])
    b.tube(
      [
        { y: 1.622, rx: 0.002, rz: 0.004, x: 0.073 * s, z: -0.002, b: head },
        { y: 1.64, rx: 0.007, rz: 0.012, x: 0.078 * s, z: -0.004, b: head },
        { y: 1.668, rx: 0.008, rz: 0.017, x: 0.081 * s, z: -0.006, b: head },
        { y: 1.684, rx: 0.002, rz: 0.008, x: 0.079 * s, z: -0.004, b: head },
      ],
      6, A.skin,
    );
  b.tube(
    [
      { y: 1.635, rx: 0.07, rz: 0.088, z: -0.012, tilt: 0.095, b: BONE.hair },
      { y: 1.645, rx: 0.081, rz: 0.102, z: -0.01, tilt: 0.09, b: BONE.hair },
      { y: 1.71, rx: 0.084, rz: 0.104, z: -0.006, tilt: 0.05, b: BONE.hair },
      { y: 1.775, rx: 0.066, rz: 0.084, z: -0.002, tilt: 0.015, b: BONE.hair },
      { y: 1.812, rx: 0.03, rz: 0.04, b: BONE.hair },
      { y: 1.818, rx: 0.001, rz: 0.001, b: BONE.hair },
    ],
    12, A.hair,
  );
  // shorti (tos qismi)
  b.tube(
    [
      { y: 0.79, rx: 0.12, rz: 0.08, b: hips },
      { y: 0.83, rx: 0.168, rz: 0.118, b: hips },
      { y: 0.92, rx: 0.156, rz: 0.108, b: hips },
      { y: 0.96, rx: 0.13, rz: 0.088, b: hips },
    ],
    12, A.shorts,
  );
  for (const s of [1, -1]) {
    const arm = s > 0 ? BONE.armL : BONE.armR;
    const fore = arm + 1;
    const thigh = s > 0 ? BONE.thighL : BONE.thighR;
    const shin = thigh + 1;
    const foot = thigh + 2;
    const ax = 0.212 * s;
    // qo'l
    b.tube(
      [
        { y: 0.748, rx: 0.001, rz: 0.001, x: ax - 0.012 * s, b: fore },
        { y: 0.753, rx: 0.014, rz: 0.03, x: ax - 0.011 * s, b: fore },
        { y: 0.785, rx: 0.019, rz: 0.043, x: ax - 0.006 * s, b: fore },
        { y: 0.832, rx: 0.022, rz: 0.047, x: ax, b: fore },
        { y: 0.862, rx: 0.023, rz: 0.036, x: ax, b: fore },
        { y: 0.885, rx: 0.025, rz: 0.028, x: ax, b: fore },
        { y: 0.99, rx: 0.036, rz: 0.038, x: ax, b: fore },
        { y: 1.09, rx: 0.041, rz: 0.042, x: ax, b: fore, b2: arm, w2: 0.15 },
        { y: 1.14, rx: 0.04, rz: 0.042, x: ax, b: arm, b2: fore, w2: 0.5 },
        { y: 1.2, rx: 0.043, rz: 0.045, x: ax, b: arm },
        { y: 1.28, rx: 0.044, rz: 0.046, x: ax, b: arm },
      ],
      8, A.skin,
    );
    // bosh barmoq
    b.tube(
      [
        { y: 0.79, rx: 0.004, rz: 0.005, x: ax - 0.012 * s, z: 0.064, b: fore },
        { y: 0.802, rx: 0.011, rz: 0.012, x: ax - 0.01 * s, z: 0.06, b: fore },
        { y: 0.834, rx: 0.012, rz: 0.014, x: ax - 0.005 * s, z: 0.047, b: fore },
        { y: 0.87, rx: 0.01, rz: 0.012, x: ax, z: 0.018, b: fore },
      ],
      6, A.skin,
    );
    b.tube(
      [
        { y: 1.215, rx: 0.036, rz: 0.038, x: ax, b: arm },
        { y: 1.2, rx: 0.062, rz: 0.066, x: ax, b: arm },
        { y: 1.3, rx: 0.062, rz: 0.067, x: ax * 0.99, b: arm },
        { y: 1.38, rx: 0.064, rz: 0.069, x: ax * 0.95, b: arm, b2: chest, w2: 0.15 },
        { y: 1.435, rx: 0.058, rz: 0.064, x: ax * 0.84, b: arm, b2: chest, w2: 0.5 },
        { y: 1.462, rx: 0.045, rz: 0.055, x: ax * 0.68, b: chest },
        { y: 1.475, rx: 0.02, rz: 0.03, x: ax * 0.5, b: chest },
      ],
      10, A.sleeve,
    );
    // oyoq: shorti, son, paypoq, botinka
    const lx = 0.09 * s;
    b.tube(
      [
        { y: 0.6, rx: 0.055, rz: 0.06, x: lx, b: thigh },
        { y: 0.58, rx: 0.096, rz: 0.108, x: lx * 1.06, b: thigh },
        { y: 0.7, rx: 0.095, rz: 0.11, x: lx * 1.03, b: thigh },
        { y: 0.82, rx: 0.09, rz: 0.114, x: lx, b: thigh, b2: hips, w2: 0.3 },
        { y: 0.9, rx: 0.072, rz: 0.108, x: lx, b: hips, b2: thigh, w2: 0.3 },
      ],
      10, A.shorts,
    );
    b.tube(
      [
        { y: 0.41, rx: 0.045, rz: 0.049, x: lx, b: shin },
        { y: 0.47, rx: 0.049, rz: 0.054, x: lx, z: 0.004, b: shin, b2: thigh, w2: 0.25 },
        { y: 0.53, rx: 0.053, rz: 0.058, x: lx, z: 0.004, b: thigh, b2: shin, w2: 0.25 },
        { y: 0.62, rx: 0.064, rz: 0.072, x: lx, b: thigh },
        { y: 0.74, rx: 0.074, rz: 0.084, x: lx, b: thigh },
      ],
      10, A.skin,
    );
    b.tube(
      [
        { y: 0.06, rx: 0.034, rz: 0.04, x: lx, b: foot },
        { y: 0.11, rx: 0.035, rz: 0.039, x: lx, b: shin, b2: foot, w2: 0.4 },
        { y: 0.19, rx: 0.039, rz: 0.043, x: lx, z: -0.004, b: shin },
        { y: 0.29, rx: 0.052, rz: 0.059, x: lx, z: -0.013, b: shin },
        { y: 0.36, rx: 0.055, rz: 0.062, x: lx, z: -0.012, b: shin },
        { y: 0.43, rx: 0.051, rz: 0.054, x: lx, z: -0.002, b: shin },
        { y: 0.445, rx: 0.044, rz: 0.047, x: lx, b: shin },
      ],
      10, A.sock,
    );
    b.tube(
      [
        { y: -0.082, rx: 0.001, rz: 0.001, x: lx, z: 0.05, b: foot },
        { y: -0.07, rx: 0.028, rz: 0.036, x: lx, z: 0.046, b: foot },
        { y: -0.01, rx: 0.038, rz: 0.05, x: lx, z: 0.05, b: foot },
        { y: 0.06, rx: 0.042, rz: 0.038, x: lx, z: 0.038, b: foot },
        { y: 0.13, rx: 0.04, rz: 0.028, x: lx, z: 0.029, b: foot },
        { y: 0.17, rx: 0.026, rz: 0.018, x: lx, z: 0.024, b: foot },
        { y: 0.18, rx: 0.001, rz: 0.001, x: lx, z: 0.022, b: foot },
      ],
      8, A.shoe, 'z',
    );
  }
  return b.build();
}

export type Kit = { shirt: string; trim: string; shorts: string; socks: string; number: string; pattern: 'plain' | 'halves' | 'hoops' };

const SKINS = ['#f1c7a3', '#e0ab82', '#c68a5e', '#94603b', '#6b4328'];
const HAIRS = ['#1b130e', '#2c1c12', '#4a2f1a', '#8a6234', '#14100e'];
const SHOES = ['#f4f4f4', '#ff3d6e', '#29e0c9', '#ffd23d', '#20242e'];

/** Ko'rinish ismga bog'langan: bir futbolchi har o'yinda bir xil (haqiqiy odamga o'xshatilmaydi). */
export function lookFor(name: string) {
  let seed = 7;
  for (const ch of name) seed = (seed * 31 + ch.charCodeAt(0)) % 99991;
  const r = (n: number, k: number) => Math.floor(Math.abs(Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453) % 1 * n);
  return { skin: SKINS[r(5, 1)], hair: HAIRS[r(5, 2)], shoe: SHOES[r(5, 3)], style: r(4, 4), beard: r(3, 5), brow: r(3, 6), tall: 0.955 + r(10, 7) * 0.01, wide: 0.95 + r(9, 8) * 0.0125 };
}
export type Item = { kit: Kit; number: number; name: string; look: ReturnType<typeof lookFor> };

const shade = (hex: string, k: number) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

const COLS = 6;
const ROWS = 4;

export function paintCell(c: CanvasRenderingContext2D, i: number, it: Item) {
  c.save();
  c.scale(c.canvas.width / (TEX * COLS), c.canvas.width / (TEX * COLS));
  c.translate((i % COLS) * TEX, Math.floor(i / COLS) * TEX);
  paint(c, it.kit, it.number, it.name, it.look);
  c.restore();
}

/** Hamma futbolchilarning rasmi bitta katta teksturada. k: tiniqlik (1 = 256 px katak). */
export function makeAtlas(items: Item[], k: number) {
  const cv = document.createElement('canvas');
  cv.width = TEX * COLS * k;
  cv.height = TEX * ROWS * k;
  const c = cv.getContext('2d')!;
  items.forEach((it, i) => paintCell(c, i, it));
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

/** Teri (suyaklar teksturadan) + atlasdagi katak. shadow: yerga proyeksiya qilingan soya. */
export function skinned(m: THREE.Material, bones: THREE.DataTexture, sun?: THREE.Vector2) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uBones = { value: bones };
    if (sun) s.uniforms.uSun = { value: sun };
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform highp sampler2D uBones;
         uniform vec2 uSun;
         attribute vec3 aBone;
         attribute float aWho;
         vec3 byBone(vec4 p, float b) {
           int x = int(b + 0.5) * 3;
           int y = int(aWho + 0.5);
           return vec3(dot(texelFetch(uBones, ivec2(x, y), 0), p), dot(texelFetch(uBones, ivec2(x + 1, y), 0), p), dot(texelFetch(uBones, ivec2(x + 2, y), 0), p));
         }
         vec3 bySkin(vec4 p) {
           vec3 a = byBone(p, aBone.x);
           return aBone.z > 0.0 ? mix(a, byBone(p, aBone.y), aBone.z) : a;
         }`,
      )
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = bySkin(vec4(normal, 0.0));')
      .replace('#include <begin_vertex>', 'vec3 transformed = bySkin(vec4(position, 1.0));')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
         #ifdef USE_MAP
           vMapUv = (vMapUv + vec2(mod(aWho, ${COLS}.0), ${ROWS - 1}.0 - floor(aWho / ${COLS}.0 + 0.01))) / vec2(${COLS}.0, ${ROWS}.0);
         #endif`,
      );
    if (sun)
      s.vertexShader = s.vertexShader.replace(
        '#include <project_vertex>',
        `vec4 wp = vec4(transformed.x + max(transformed.y, 0.0) * uSun.x, 0.01, transformed.z + max(transformed.y, 0.0) * uSun.y, 1.0);
         vec4 mvPosition = viewMatrix * wp;
         gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  return m;
}

function paint(c: CanvasRenderingContext2D, kit: Kit, number: number, name: string, look: ReturnType<typeof lookFor>) {
  const fill = (a: Area, col: string) => {
    c.fillStyle = col;
    c.fillRect(a[0], a[1], a[2], a[3]);
  };
  c.fillStyle = kit.shirt;
  c.fillRect(0, 0, TEX, TEX);
  const [, ty, tw, th] = A.torso;
  if (kit.pattern === 'halves') {
    c.fillStyle = shade(kit.shirt, 0.72);
    for (let i = 0; i < 8; i++) if (i % 2) c.fillRect((i * tw) / 8, ty, tw / 8, th);
  } else if (kit.pattern === 'hoops') {
    c.fillStyle = shade(kit.shirt, 0.78);
    for (let i = 0; i < 4; i++) c.fillRect(0, ty + 34 + i * 20, tw, 9);
  }
  c.fillStyle = kit.trim;
  c.fillRect(0, ty, tw, 9); // yoqa
  c.fillRect(0, ty + th - 5, tw, 5);
  c.textAlign = 'center';
  c.fillStyle = kit.number;
  c.strokeStyle = '#0006';
  c.lineWidth = 3;
  if (number > 0) {
  // orqada familiya va raqam (u = .25), oldinda kichik raqam (u = .75)
  const last = name.split(' ').pop()!.toUpperCase().slice(0, 11);
  c.font = 'bold 13px sans-serif';
  c.strokeText(last, 64, 38, 74);
  c.fillText(last, 64, 38, 74);
  c.font = 'bold 50px sans-serif';
  c.strokeText(String(number), 64, 84, 60);
  c.fillText(String(number), 64, 84, 60);
  c.font = 'bold 20px sans-serif';
  c.fillText(String(number), 192, 62, 30);
  }
  // shorti: yon chiziq
  fill(A.shorts, kit.shorts);
  c.fillStyle = kit.trim === kit.shorts ? kit.shirt : kit.trim;
  c.fillRect(0, A.shorts[1], 6, 28);
  c.fillRect(250, A.shorts[1], 6, 28);
  c.fillRect(124, A.shorts[1], 8, 28);
  // yeng
  c.fillStyle = kit.trim;
  c.fillRect(A.sleeve[0], A.sleeve[1] + A.sleeve[3] - 7, A.sleeve[2], 7);
  // paypoq
  fill(A.sock, kit.socks);
  c.fillStyle = kit.trim;
  c.fillRect(0, A.sock[1] + 3, 128, 5);
  // mato soyasi: qo'l ostida va etakda to'qroq, ko'krakda yorug'roq
  const cloth = (a: Area, deep: number) => {
    for (const mid of [0, 0.5, 1]) {
      const x = a[0] + mid * a[2];
      const g = c.createLinearGradient(x - a[2] * 0.12, 0, x + a[2] * 0.12, 0);
      g.addColorStop(0, '#00000000');
      g.addColorStop(0.5, `rgba(0,0,0,${deep})`);
      g.addColorStop(1, '#00000000');
      c.fillStyle = g;
      c.fillRect(Math.max(a[0], x - a[2] * 0.12), a[1], Math.min(a[2] * 0.24, a[2]), a[3]);
    }
    const d = c.createLinearGradient(0, a[1], 0, a[1] + a[3]);
    d.addColorStop(0, '#ffffff22');
    d.addColorStop(0.45, '#00000000');
    d.addColorStop(1, `rgba(0,0,0,${deep})`);
    c.fillStyle = d;
    c.fillRect(a[0], a[1], a[2], a[3]);
  };
  c.save();
  c.beginPath();
  c.rect(0, 0, TEX, A.shorts[1] + A.shorts[3]);
  c.clip();
  cloth(A.torso, 0.24);
  cloth(A.shorts, 0.28);
  c.restore();
  // yuz: old tomoni u=.75 -> x=96
  fill(A.head, look.skin);
  const hy = A.head[1];
  const dark = shade(look.skin, 0.72);
  const oval = (x: number, y: number, rx: number, ry: number, col: string) => {
    c.fillStyle = col;
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, 7);
    c.fill();
  };
  const line = (pts: number[], w: number, col: string) => {
    c.strokeStyle = col;
    c.lineWidth = w;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(pts[0], hy + pts[1]);
    c.quadraticCurveTo(pts[2], hy + pts[3], pts[4], hy + pts[5]);
    c.stroke();
  };
  // iyak osti va yonoq soyasi, lunjda iliq rang
  const jaw = c.createLinearGradient(0, hy + 44, 0, hy + 64);
  jaw.addColorStop(0, look.skin + '00');
  jaw.addColorStop(1, dark);
  c.fillStyle = jaw;
  c.fillRect(0, hy + 44, 128, 20);
  oval(80, hy + 38, 5, 4, '#d0503018');
  oval(112, hy + 38, 5, 4, '#d0503018');
  if (look.style === 3) {
    c.fillStyle = look.hair + '66'; // qirilgan soch izi
    c.fillRect(0, hy, 128, 13);
    c.fillRect(0, hy, 66, 34);
  }
  if (look.beard < 2) {
    // 0 = qalin soqol, 1 = oldirilmagan
    const b = look.hair + (look.beard ? '3c' : 'c0');
    c.fillStyle = b;
    c.beginPath();
    c.moveTo(68, hy + 28);
    c.quadraticCurveTo(76, hy + 44, 85, hy + 43);
    c.quadraticCurveTo(96, hy + 40, 107, hy + 43);
    c.quadraticCurveTo(116, hy + 44, 124, hy + 28);
    c.lineTo(124, hy + 64);
    c.lineTo(68, hy + 64);
    c.fill();
    oval(96, hy + 47.5, 7, 2.8, look.skin);
  }
  for (const x of [87.5, 104.5]) {
    oval(x, hy + 28.4, 5, 3.4, shade(look.skin, 0.8)); // ko'z chuqurchasi
    oval(x, hy + 29, 3.8, 2.1, '#f1f1ee');
    oval(x, hy + 29, 1.8, 2, '#2a1a10');
    oval(x + 0.6, hy + 28.3, 0.5, 0.5, '#ffffff');
    line([x - 4, 28.8, x, 26, x + 4, 28.8], 0.9, '#1d120c'); // qovoq chizig'i
    const out = x < 96 ? -1 : 1;
    line([x - out * 4.5, 23.6, x + out * 1, 21.4, x + out * 5.5, 23.8], [1.6, 2.2, 2.8][look.brow], look.hair);
  }
  oval(96, hy + 40.5, 4, 1.3, dark); // burun osti
  line([90.5, 46.6, 96, 48, 101.5, 46.6], 1.5, '#7e3f35');
  line([92.5, 48.6, 96, 49.6, 99.5, 48.6], 1.4, '#b06a5a');
  fill([A.skin[0] - 4, A.skin[1] - 4, 28, 28], look.skin);
  fill([A.hair[0] - 4, A.hair[1] - 4, 28, 28], look.hair);
  fill([A.shoe[0] - 4, A.shoe[1] - 4, 28, 28], look.shoe);
}
