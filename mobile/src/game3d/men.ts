// Realistik futbolchilar (MakeHuman, CC0; tools/players/game.py yig'adi). Uzoqdagi hamma futbolchi bitta buyruqda chiziladi,
// kameraga yaqin kelganlari to'liq modelga almashadi. Yuz har kimda alohida: umumiy to'r + yuz shakllari.
import * as THREE from 'three';

import type { Item, Kit, Look } from './body';
import raw from './men.json';

type Morph = { i: string; d: string; s: number } | null;
type Packed = { n: number; pos: string; nor: string; uv: string; bone: string; idx: string; m: Morph[] };
type Data = {
  morphs: string[]; joints: number[][]; near: { men: Packed; hair: Record<string, Packed> }; far: { men: Packed; hair: Record<string, Packed> };
  shade: Packed; cloth: string; mask: string; light: string; dark: string; skin: string; eyes: Record<string, string>; shoe: string; hair: string;
};
const D = raw as unknown as Data;
/** Suyaklarning tinch holati (metr). Tos va ko'krak eski pozalar bilan bir xil balandlikda. */
export const JOINTS_AT = D.joints.map((j, i) => (i === 0 ? [0, 0.95, 0] : i === 1 ? [0, 1.1, 0] : j));

const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
type Mesh = { n: number; pos: Int16Array; nor: Int8Array; uv: Uint16Array; bone: Uint8Array; idx: Uint16Array; m: ({ i: Uint16Array; d: Int8Array; s: number } | null)[] };
const cache = new Map<Packed, Mesh>();
function open(p: Packed) {
  let m = cache.get(p);
  if (!m) {
    m = {
      n: p.n, pos: new Int16Array(bytes(p.pos)), nor: new Int8Array(bytes(p.nor)), uv: new Uint16Array(bytes(p.uv)), bone: new Uint8Array(bytes(p.bone)), idx: new Uint16Array(bytes(p.idx)),
      m: p.m.map((x) => x && { i: new Uint16Array(bytes(x.i)), d: new Int8Array(bytes(x.d)), s: x.s }),
    };
    cache.set(p, m);
  }
  return m;
}

const CW = 512;
const CH = 384;
const COLS = 6;
const ROWS = 4;
type Rect = [x: number, y: number, w: number, h: number];
const R: Record<'head' | 'back' | 'front' | 'sleeve' | 'shortF' | 'shortB' | 'shoe' | 'eye' | 'sock' | 'skin', Rect> = {
  head: [0, 0, 200, 372], back: [204, 2, 180, 236], front: [388, 2, 122, 160], sleeve: [388, 166, 122, 50], shortF: [204, 242, 96, 64], shortB: [302, 242, 96, 64],
  shoe: [402, 220, 72, 72], eye: [476, 220, 34, 34], sock: [476, 258, 34, 60], skin: [204, 310, 120, 70],
};

const SKIN: Record<string, [color: number[], dark: number, afr: number]> = {
  a: [[236, 190, 164], 0, -0.25], b: [[222, 170, 138], 0.08, -0.12], c: [[196, 142, 106], 0.2, 0.05], d: [[158, 106, 74], 0.45, 0.4], e: [[116, 74, 50], 0.8, 0.7], f: [[84, 54, 38], 1, 0.75],
};
const HAIR: Record<string, number[]> = {
  k: [30, 24, 22], d: [52, 36, 28], m: [92, 62, 42], l: [140, 104, 66], y: [212, 170, 112], w: [228, 216, 190], r: [138, 80, 46], g: [142, 140, 136],
};
/** Soch turi -> bo'laklar, bosh terisidagi bo'yoq kuchi. */
const STYLE: Record<string, [parts: string[], scalp: number]> = {
  B: [[], 0], Z: [[], 0.82], S: [['short'], 0.9], F: [['fade'], 0.72], Q: [['slick'], 0.85], M: [['messy'], 0.9], C: [['curl'], 0.85], A: [['afro'], 0.95],
  L: [['messy'], 0.9], P: [['afro'], 0.95], D: [['curl'], 0.95], T: [['slick', 'bun'], 0.95], U: [['curl'], 0.8],
};
type Face = Record<string, number>;
/** Qo'lda sozlangan yuzlar; qolganlari ismdan barqaror tanlanadi. */
const FACES: Record<string, Face> = {
  'Erling Haaland': { rect: 0.35, jaw: 0.3, longchin: 0.35, tallhead: 0.25, nosebig: 0.2, mouthwide: 0.3, lipsthin: 0.35, young: 0.4, eyesmall: 0.35, brow: 0.3, smile: 0.35 },
  'Mohamed Salah': { oval: 0.4, nosewide: 0.35, hump: 0.35, cheek: 0.4, ears: 0.4, smile: 0.5, longchin: 0.15, eyesmall: 0.1 },
  'Lamine Yamal': { oval: 0.6, thin: 0.25, slimjaw: 0.45, lipsfull: 0.4, nosewide: 0.25, young: 0.75, smile: 0.4 },
  'Virgil van Dijk': { rect: 0.35, tallhead: 0.2, jaw: 0.3, nosebig: 0.2, cheek: 0.45, chinout: 0.25, eyesmall: 0.25, brow: 0.3, smile: 0.2 },
};

function faceOf(look: Look): Face {
  const r = (k: number) => Math.abs(Math.sin(look.seed * 7.13 + k * 41.7) * 9973.17) % 1;
  const f: Face = { ...(FACES[look.name] ?? {}) };
  if (!FACES[look.name]) {
    f[['rect', 'oval', 'round', 'oval'][Math.floor(r(1) * 4)]] = 0.25 + r(2) * 0.35;
    f[r(3) < 0.5 ? 'jaw' : 'slimjaw'] = r(4) * 0.5;
    f[['nosebig', 'nosewide', 'noseslim', 'hump'][Math.floor(r(5) * 4)]] = r(6) * 0.55;
    f[r(7) < 0.5 ? 'lipsfull' : 'lipsthin'] = r(8) * 0.4;
    f[r(9) < 0.6 ? 'thin' : 'fat'] = r(10) * 0.35;
    f[r(11) < 0.5 ? 'longchin' : 'cheek'] = r(12) * 0.4;
    f.smile = 0.2 + r(13) * 0.3;
    f.young = r(14) * 0.5;
    f.ears = r(15) * 0.4;
    f.eyesmall = r(16) * 0.3;
  }
  f.afr = SKIN[look.tone][2];
  return f;
}

/** Futbolchi nuqtalarini umumiy massivlarga yozadi. */
class Pile {
  pos: Float32Array;
  nor: Int8Array;
  uv: Float32Array;
  bone: Uint8Array;
  who: Float32Array;
  color: Uint8Array;
  idx: Uint32Array;
  v = 0;
  t = 0;
  constructor(meshes: Mesh[]) {
    const n = meshes.reduce((s, m) => s + m.n, 0);
    this.pos = new Float32Array(n * 3);
    this.nor = new Int8Array(n * 4);
    this.uv = new Float32Array(n * 2);
    this.bone = new Uint8Array(n * 4);
    this.who = new Float32Array(n);
    this.color = new Uint8Array(n * 4);
    this.idx = new Uint32Array(meshes.reduce((s, m) => s + m.idx.length, 0));
  }
  add(m: Mesh, who: number, face: Face, rgb: number[] | null) {
    const b = this.v;
    for (let i = 0; i < m.pos.length; i++) this.pos[b * 3 + i] = m.pos[i] / 16000;
    D.morphs.forEach((name, k) => {
      const w = face[name];
      const x = m.m[k];
      if (!w || !x) return;
      const s = (w * x.s) / 127;
      for (let j = 0; j < x.i.length; j++) for (let c = 0; c < 3; c++) this.pos[(b + x.i[j]) * 3 + c] += x.d[j * 3 + c] * s;
    });
    const cx = who % COLS;
    const cy = Math.floor(who / COLS);
    for (let i = 0; i < m.n; i++) {
      for (let c = 0; c < 3; c++) this.nor[(b + i) * 4 + c] = m.nor[i * 3 + c];
      const u = m.uv[i * 2] / 65535;
      const v = m.uv[i * 2 + 1] / 65535;
      this.uv[(b + i) * 2] = rgb ? u : (cx + u) / COLS;
      this.uv[(b + i) * 2 + 1] = rgb ? v : (cy + v) / ROWS;
      this.who[b + i] = who;
      if (rgb) this.color.set([rgb[0], rgb[1], rgb[2], 255], (b + i) * 4);
    }
    this.bone.set(m.bone, b * 4);
    for (let i = 0; i < m.idx.length; i++) this.idx[this.t + i] = m.idx[i] + b;
    this.v += m.n;
    this.t += m.idx.length;
  }
  geometry(tinted: boolean) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    g.setAttribute('aBone', new THREE.BufferAttribute(this.bone, 4));
    g.setAttribute('aWho', new THREE.BufferAttribute(this.who, 1));
    if (tinted) g.setAttribute('color', new THREE.BufferAttribute(this.color, 4, true));
    g.setIndex(new THREE.BufferAttribute(this.idx, 1));
    return g;
  }
}

const hairRgb = (look: Look) => {
  const c = HAIR[look.tint];
  const k = Math.min(1.45, 255 / Math.max(...c));
  const o = new THREE.Color().setRGB((c[0] * k) / 255, (c[1] * k) / 255, (c[2] * k) / 255, THREE.SRGBColorSpace);
  return [o.r * 255, o.g * 255, o.b * 255];
};
const hairParts = (look: Look) => [...STYLE[look.style][0], ...(look.beard === 3 ? ['beard'] : [])];

/** hide: yaqin modeli chizilayotgan futbolchilar (uzoq modeli yashiriladi). sun: yerga tushgan soya. */
function skin<T extends THREE.Material>(m: T, bones: THREE.DataTexture, hide?: { value: Float32Array }, sun?: THREE.Vector2) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uBones = { value: bones };
    if (hide) s.uniforms.uHide = hide;
    if (sun) s.uniforms.uSun = { value: sun };
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * 0.3;');
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform highp sampler2D uBones;
         uniform vec2 uSun;
         ${hide ? `uniform float uHide[${COLS * ROWS}];` : ''}
         attribute vec4 aBone;
         attribute float aWho;
         vec3 byBone(vec4 p, float b) {
           int x = int(b + 0.5) * 3;
           int y = int(aWho + 0.5);
           return vec3(dot(texelFetch(uBones, ivec2(x, y), 0), p), dot(texelFetch(uBones, ivec2(x + 1, y), 0), p), dot(texelFetch(uBones, ivec2(x + 2, y), 0), p));
         }
         vec3 bySkin(vec4 p) {
           vec3 a = byBone(p, aBone.x);
           return aBone.z > 0.0 ? mix(a, byBone(p, aBone.y), aBone.z / 255.0) : a;
         }`,
      )
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = bySkin(vec4(normal, 0.0));')
      .replace('#include <begin_vertex>', `vec3 transformed = bySkin(vec4(position, 1.0));${hide ? ' transformed *= 1.0 - uHide[int(aWho + 0.5)];' : ''}`)
      .replace(
        '#include <project_vertex>',
        sun
          ? `vec4 mvPosition = viewMatrix * vec4(transformed.x + max(transformed.y, 0.0) * uSun.x, 0.01, transformed.z + max(transformed.y, 0.0) * uSun.y, 1.0);
             gl_Position = projectionMatrix * mvPosition;`
          : `#include <project_vertex>
             { // futbolka etagi yugurganda ham shorti ustida ko'rinadi
               vec4 q = mvPosition; q.xyz *= 1.0 - aBone.w / 255.0 * 0.1 / length(q.xyz);
               vec4 c = projectionMatrix * q; gl_Position.z = c.z / c.w * gl_Position.w;
             }`,
      );
  };
  m.customProgramCacheKey = () => `men${hide ? 1 : 0}${sun ? 1 : 0}`;
  return m;
}

const picture = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = no;
    i.src = src;
  });
type Art = { cloth: HTMLImageElement; skin: Uint8ClampedArray; shoe: HTMLImageElement; eyes: Record<string, HTMLImageElement>; mask: Uint8ClampedArray; light: Uint8ClampedArray; dark: Uint8ClampedArray };
let art: Promise<Art> | null = null;
function loadArt() {
  const pixels = async (src: string) => {
    const im = await picture(src);
    const cv = document.createElement('canvas');
    [cv.width, cv.height] = [im.width, im.height];
    const c = cv.getContext('2d', { willReadFrequently: true })!;
    c.drawImage(im, 0, 0);
    return c.getImageData(0, 0, im.width, im.height).data;
  };
  art ??= (async () => {
    const [cloth, skinIm, shoe, mask, light, dark, ...eyes] = await Promise.all([picture(D.cloth), pixels(D.skin), picture(D.shoe), pixels(D.mask), pixels(D.light), pixels(D.dark), ...Object.values(D.eyes).map(picture)]);
    return { cloth, skin: skinIm, shoe, mask, light, dark, eyes: Object.fromEntries(Object.keys(D.eyes).map((k, i) => [k, eyes[i]])) };
  })();
  return art;
}

const css = (c: number[]) => `rgb(${c.map((v) => Math.round(v)).join(',')})`;
const shade = (hex: string, k: number) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

function paintHead(c: CanvasRenderingContext2D, a: Art, look: Look, eye: string) {
  const [w, h] = [R.head[2], R.head[3]];
  const cv = document.createElement('canvas');
  [cv.width, cv.height] = [w, h];
  const q = cv.getContext('2d')!;
  const out = q.createImageData(w, h);
  const [tone, dark] = SKIN[look.tone];
  const hair = HAIR[look.tint];
  const root = look.style === 'C' && look.tint === 'y' ? [66, 46, 34] : hair;
  const browK = Math.min(0.62, 105 / Math.max(...root)); // rang tusi buzilmasin
  const beard = [0, 0.3, 0.66, 0.95, 0, 0][look.beard];
  const scalp = STYLE[look.style][1];
  for (let i = 0; i < w * h; i++) {
    const g = 0.62 + (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1) * 0.76;
    const b = Math.min(1, (a.mask[i * 4] / 255) * beard * g);
    const e = (a.mask[i * 4 + 1] / 255) * 0.92;
    // soch chizig'i: tolalar siyraklashib yo'qoladi
    const s0 = (a.mask[i * 4 + 2] / 255) * scalp;
    const s = Math.min(1, s0 * (s0 > 0.75 ? 1 : 0.55 + g * 0.45));
    for (let k = 0; k < 3; k++) {
      let v = ((a.light[i * 4 + k] * (1 - dark) + a.dark[i * 4 + k] * dark) / 150) * tone[k];
      v += (root[k] * 0.85 - v) * s;
      v += (hair[k] * 0.72 - v) * b;
      v += (root[k] * browK - v) * e;
      out.data[i * 4 + k] = v;
    }
    out.data[i * 4 + 3] = 255;
  }
  q.putImageData(out, 0, 0);
  c.drawImage(cv, 0, 0);
  c.drawImage(a.eyes[eye], ...R.eye);
  // qovoq soyasi: ko'z shishadek yaltiramasin
  const g = c.createLinearGradient(0, R.eye[1], 0, R.eye[1] + R.eye[3]);
  g.addColorStop(0.2, '#000000aa');
  g.addColorStop(0.55, '#00000000');
  c.fillStyle = g;
  c.fillRect(...R.eye);
}

function paintCell(c: CanvasRenderingContext2D, i: number, it: Item, a: Art) {
  const { kit, look } = it;
  c.save();
  const k = c.canvas.width / (CW * COLS);
  c.scale(k, k);
  c.translate((i % COLS) * CW, Math.floor(i / COLS) * CH);
  c.beginPath();
  c.rect(0, 0, CW, CH);
  c.clip();
  c.fillStyle = kit.shirt;
  c.fillRect(0, 0, CW, CH);
  const blond = 'yw'.includes(look.tint);
  paintHead(c, a, look, 'ab'.includes(look.tone) ? (blond ? 'lightblue' : ['brown', 'green', 'grey'][look.seed % 3]) : 'brown');
  // teri: qo'l, tizza, bo'yin
  const tone = SKIN[look.tone][0];
  c.fillStyle = css(tone);
  c.fillRect(R.skin[0] - 2, R.skin[1] - 2, R.skin[2] + 4, R.skin[3] + 4);
  const [sw0, sh0] = [R.skin[2], R.skin[3]];
  const px = c.createImageData(sw0, sh0);
  for (let j = 0; j < a.skin.length; j++) px.data[j] = j % 4 === 3 ? 255 : (a.skin[j] / 150) * tone[j % 4];
  const cv = document.createElement('canvas');
  [cv.width, cv.height] = [sw0, sh0];
  cv.getContext('2d')!.putImageData(px, 0, 0);
  c.drawImage(cv, R.skin[0], R.skin[1]);
  shirt(c, R.back, kit, it, true);
  shirt(c, R.front, kit, it, false);
  c.fillStyle = kit.shirt;
  c.fillRect(...R.sleeve);
  c.fillStyle = kit.trim;
  c.fillRect(R.sleeve[0], R.sleeve[1] + R.sleeve[3] * 0.775, R.sleeve[2], 20);
  for (const r of [R.shortF, R.shortB]) {
    c.fillStyle = kit.shorts;
    c.fillRect(r[0] - 1, r[1] - 2, r[2] + 2, r[3] + 4);
  }
  // mato burmalari va soyasi
  c.globalCompositeOperation = 'multiply';
  for (const r of [R.back, R.front, R.sleeve, R.shortF, R.shortB]) {
    c.globalAlpha = r === R.shortF || r === R.shortB ? 0.5 : 1;
    c.drawImage(a.cloth, ...r, ...r);
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  const [sx, sy, sw, sh] = R.sock;
  c.fillStyle = kit.socks;
  c.fillRect(sx, sy, sw, sh);
  c.fillStyle = kit.trim;
  c.fillRect(sx, sy + 3, sw, 4);
  c.drawImage(a.shoe, ...R.shoe);
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = look.shoe;
  c.fillRect(...R.shoe);
  c.restore();
}

function shirt(c: CanvasRenderingContext2D, r: Rect, kit: Kit, it: Item, back: boolean) {
  const [x0, y0, w, h] = r;
  const X = (m: number) => x0 + ((m + 0.27) / 0.54) * w;
  const Y = (m: number) => y0 + ((1.565 - m) / 0.68) * h;
  c.save();
  c.beginPath();
  c.rect(x0, y0, w, h);
  c.clip();
  c.fillStyle = kit.shirt;
  c.fillRect(x0, y0, w, h);
  if (kit.pattern === 'halves') {
    c.fillStyle = shade(kit.shirt, 0.62);
    for (let i = -1; i <= 1; i++) c.fillRect(X(i * 0.1 - 0.025), y0, X(0.05) - X(0), h);
  } else if (kit.pattern === 'hoops') {
    c.fillStyle = shade(kit.shirt, 0.7);
    for (let i = 0; i < 4; i++) c.fillRect(x0, Y(1.36 - i * 0.12), w, Y(0) - Y(0.05));
  }
  c.strokeStyle = kit.trim;
  c.lineWidth = Y(0) - Y(0.022);
  c.beginPath();
  c.ellipse(X(0), Y(back ? 1.58 : 1.565), X(0.082) - X(0), Y(0) - Y(back ? 0.045 : 0.066), 0, 0, 7);
  c.stroke();
  if (it.number > 0) {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = kit.number;
    const px = (m: number) => Y(0) - Y(m);
    if (back) {
      c.font = `900 ${px(0.056)}px sans-serif`;
      c.fillText(it.name.toUpperCase().slice(0, 13), X(0), Y(1.415), X(0.27) - X(0));
      c.font = `900 ${px(0.31)}px sans-serif`;
      c.fillText(String(it.number), X(0), Y(1.22), X(0.25) - X(0));
    } else {
      c.font = `bold ${px(0.09)}px sans-serif`;
      c.fillText(String(it.number), X(0), Y(1.33));
    }
  }
  c.restore();
}

type Close = { men: THREE.Mesh; hair: THREE.Mesh | null };

export class Men {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  private cv = document.createElement('canvas');
  private atlas: THREE.CanvasTexture;
  private hairTex: THREE.Texture;
  private mats: { far: THREE.Material; near: THREE.Material; hairFar: THREE.Material; hairNear: THREE.Material };
  private far: THREE.Mesh;
  private farHair: THREE.Mesh;
  private close = new Map<number, Close>();
  private hide = { value: new Float32Array(COLS * ROWS) };
  private rank: { i: number; d: number }[];

  constructor(private items: Item[], bones: THREE.DataTexture, shadow: (ref: number) => THREE.Material, suns: THREE.Vector2[], lite: boolean, aniso: number) {
    const k = lite ? 0.75 : 1;
    this.cv.width = CW * COLS * k;
    this.cv.height = CH * ROWS * k;
    this.atlas = new THREE.CanvasTexture(this.cv);
    this.atlas.colorSpace = THREE.SRGBColorSpace;
    this.atlas.flipY = false;
    this.atlas.anisotropy = Math.min(4, aniso);
    this.hairTex = new THREE.Texture();
    this.hairTex.colorSpace = THREE.SRGBColorSpace;
    this.hairTex.flipY = false;
    this.hairTex.anisotropy = Math.min(4, aniso);
    // skin() ichida o'z rangidan ozgina nur qo'shiladi: forma rangi soyada ham yorqin qoladi
    const body = { map: this.atlas, side: THREE.DoubleSide } as const;
    const hair = { map: this.hairTex, vertexColors: true, alphaToCoverage: true, side: THREE.DoubleSide } as const;
    this.mats = {
      far: skin(new THREE.MeshLambertMaterial(body), bones, this.hide), near: skin(new THREE.MeshLambertMaterial(body), bones),
      hairFar: skin(new THREE.MeshLambertMaterial({ ...hair, alphaTest: 0.3 }), bones, this.hide), hairNear: skin(new THREE.MeshLambertMaterial({ ...hair, alphaToCoverage: false, transparent: true, alphaTest: 0.06 }), bones),
    };
    this.far = new THREE.Mesh(new THREE.BufferGeometry(), this.mats.far);
    this.farHair = new THREE.Mesh(new THREE.BufferGeometry(), this.mats.hairFar);
    // soya uchun alohida juda yengil model
    const low = open(D.shade);
    const shade = new Pile(items.map(() => low));
    items.forEach((_, i) => shade.add(low, i, {}, null));
    const ground = shade.geometry(false);
    suns.forEach((sun, i) => {
      const m = new THREE.Mesh(ground, skin(shadow(i + 1), bones, undefined, sun));
      m.renderOrder = -5;
      m.frustumCulled = false;
      this.shadows.add(m);
    });
    this.far.frustumCulled = this.farHair.frustumCulled = false;
    this.rebuild();
    this.group.add(this.shadows, this.far, this.farHair);
    this.rank = items.map((_, i) => ({ i, d: 0 }));
    void loadArt().then((a) => {
      const c = this.cv.getContext('2d')!;
      this.items.forEach((it, i) => paintCell(c, i, it, a));
      this.atlas.needsUpdate = true;
    });
    void picture(D.hair).then((im) => {
      this.hairTex.image = im;
      this.hairTex.needsUpdate = true;
    });
  }

  private pile(which: number[], lod: 'near' | 'far', hair: boolean) {
    const src = D[lod];
    const list = which.flatMap((i) => (hair ? hairParts(this.items[i].look).map((p) => ({ i, m: open(src.hair[p]) })) : [{ i, m: open(src.men) }]));
    if (!list.length) return null;
    const p = new Pile(list.map((x) => x.m));
    for (const { i, m } of list) p.add(m, i, faceOf(this.items[i].look), hair ? hairRgb(this.items[i].look) : null);
    return p.geometry(hair);
  }

  private rebuild() {
    const all = this.items.map((_, i) => i);
    this.far.geometry.dispose();
    this.farHair.geometry.dispose();
    this.far.geometry = this.pile(all, 'far', false)!;
    this.farHair.geometry = this.pile(all, 'far', true) ?? new THREE.BufferGeometry();
  }

  /** Almashtirilgan futbolchi. */
  repaint(i: number, it: Item) {
    this.items[i] = it;
    this.drop(i);
    this.rebuild();
    void loadArt().then((a) => {
      paintCell(this.cv.getContext('2d')!, i, it, a);
      this.atlas.needsUpdate = true;
    });
  }

  private drop(i: number) {
    const c = this.close.get(i);
    if (!c) return;
    for (const m of [c.men, c.hair]) if (m) {
      this.group.remove(m);
      m.geometry.dispose();
    }
    this.close.delete(i);
  }

  /** Kameraga eng yaqin `max` futbolchi to'liq modelda chiziladi. */
  detail(eye: THREE.Vector3, at: (i: number) => THREE.Vector3, max: number, reach: number) {
    for (const r of this.rank) r.d = at(r.i).distanceTo(eye);
    this.rank.sort((a, b) => a.d - b.d);
    this.hide.value.fill(0);
    for (const c of this.close.values()) {
      c.men.visible = false;
      if (c.hair) c.hair.visible = false;
    }
    for (let k = 0; k < max && this.rank[k].d < reach; k++) {
      const i = this.rank[k].i;
      let c = this.close.get(i);
      if (!c) {
        const g = this.pile([i], 'near', true);
        c = { men: new THREE.Mesh(this.pile([i], 'near', false)!, this.mats.near), hair: g && new THREE.Mesh(g, this.mats.hairNear) };
        for (const m of [c.men, c.hair]) if (m) {
          m.frustumCulled = false;
          this.group.add(m);
        }
        this.close.set(i, c);
      }
      c.men.visible = true;
      if (c.hair) c.hair.visible = true;
      this.hide.value[i] = 1;
    }
  }
}
