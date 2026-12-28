// Stadion: maydon, chiziqlar, darvozalar, reklama ekranlari va tribunalar. Hammasi kodda chizilgan (original),
// geometriya birlashtirilgan: butun stadion o'n nechta chizish buyrug'i.
import * as THREE from 'three';

import { GOAL_HALF, GOAL_HEIGHT, H, W } from '@/game/core';

const HX = H / 2;
const HZ = W / 2;

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Takrorlanadigan "tasodif": stadion har safar bir xil. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

class Flat {
  pos: number[] = [];
  col: number[] = [];

  quad(p: number[][], color?: THREE.Color) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(p[i][0], 0, p[i][1]);
      if (color) this.col.push(color.r, color.g, color.b);
    }
  }

  rect(x0: number, z0: number, x1: number, z1: number, color?: THREE.Color) {
    this.quad([[x0, z0], [x0, z1], [x1, z1], [x1, z0]], color);
  }

  arc(cx: number, cz: number, r: number, a0: number, a1: number, w: number) {
    const n = Math.max(6, Math.round(Math.abs(a1 - a0) * 10));
    for (let i = 0; i < n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      const b = a0 + ((a1 - a0) * (i + 1)) / n;
      const q = (t: number, rr: number) => [cx + Math.cos(t) * rr, cz + Math.sin(t) * rr];
      this.quad([q(a, r + w / 2), q(a, Math.max(0, r - w / 2)), q(b, Math.max(0, r - w / 2)), q(b, r + w / 2)]);
    }
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

export type Sky = 'day' | 'evening' | 'night' | 'rain';
/** Maydon va tribuna yorug'ligi, osmon rangi. */
export const SKIES: Record<Sky, { grass: string; crowd: string; clear: string; sun: number; amb: number; shadow: number; glow: number }> = {
  day: { grass: '#ffffff', crowd: '#ffffff', clear: '#7fb4e6', sun: 2.3, amb: 1.9, shadow: 0.42, glow: 0 },
  evening: { grass: '#f6dcc0', crowd: '#d9b9a8', clear: '#3a2b4a', sun: 2, amb: 1.6, shadow: 0.38, glow: 9 },
  night: { grass: '#cfe0dc', crowd: '#8f9bc0', clear: '#070b18', sun: 2.1, amb: 1.6, shadow: 0.34, glow: 13 },
  rain: { grass: '#a9bdb4', crowd: '#7c869c', clear: '#2a3240', sun: 1.3, amb: 1.7, shadow: 0.2, glow: 10 },
};

function pitch(group: THREE.Group, aniso: number, tint: string) {
  const rnd = seeded(7);
  const grain = canvas(256, 256, (c) => {
    c.fillStyle = '#e4e4e4';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 9000; i++) {
      const v = 190 + Math.floor(rnd() * 65);
      c.fillStyle = `rgba(${v},${v},${v},.55)`;
      c.fillRect(rnd() * 256, rnd() * 256, 1.5, 2 + rnd() * 5);
    }
  });
  grain.anisotropy = aniso;
  const grass = new Flat();
  const N = 20;
  const light = new THREE.Color('#62ad45');
  const dark = new THREE.Color('#428c35');
  const edge = new THREE.Color('#2f6f2b');
  grass.rect(-HX - 14, -HZ - 9, HX + 14, HZ + 40, edge);
  for (let i = 0; i < N; i++) {
    const x0 = -HX + (H * i) / N;
    // chetdagi yo'laklar maydondan 3 m tashqariga chiqadi
    grass.rect(i === 0 ? x0 - 3 : x0, -HZ - 3, i === N - 1 ? HX + 3 : x0 + H / N, HZ + 3, i % 2 ? light : dark);
  }
  const g = grass.build();
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) / 5;
    uv[i * 2 + 1] = pos.getZ(i) / 5;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const ground = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: grain, vertexColors: true, depthWrite: false, color: tint }));
  ground.renderOrder = -10;
  group.add(ground);

  const L = new Flat();
  const w = 0.13;
  const line = (x0: number, z0: number, x1: number, z1: number) =>
    L.rect(Math.min(x0, x1) - w / 2, Math.min(z0, z1) - w / 2, Math.max(x0, x1) + w / 2, Math.max(z0, z1) + w / 2);
  line(-HX, -HZ, HX, -HZ);
  line(-HX, HZ, HX, HZ);
  line(-HX, -HZ, -HX, HZ);
  line(HX, -HZ, HX, HZ);
  line(0, -HZ, 0, HZ);
  L.arc(0, 0, 9.15, 0, Math.PI * 2, w);
  L.arc(0, 0, 0.12, 0, Math.PI * 2, 0.24);
  for (const s of [-1, 1]) {
    const x = s * HX;
    for (const [half, depth] of [[20.15, 16.5], [9.16, 5.5]]) {
      line(x, -half, x - s * depth, -half);
      line(x, half, x - s * depth, half);
      line(x - s * depth, -half, x - s * depth, half);
    }
    const spot = x - s * 11;
    L.arc(spot, 0, 0.12, 0, Math.PI * 2, 0.24);
    const a = Math.acos(5.5 / 9.15);
    const mid = s > 0 ? Math.PI : 0;
    L.arc(spot, 0, 9.15, mid - a, mid + a, w);
    for (const z of [-1, 1]) {
      const from = s > 0 ? (z > 0 ? Math.PI : Math.PI / 2) : z > 0 ? -Math.PI / 2 : 0;
      L.arc(x, z * HZ, 1, from, from + Math.PI / 2, w);
    }
  }
  const lines = new THREE.Mesh(L.build(), new THREE.MeshBasicMaterial({ color: '#f4f8f2', depthWrite: false, side: THREE.DoubleSide }));
  lines.renderOrder = -9;
  group.add(lines);
}

function goals(group: THREE.Group) {
  const white = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#777777' });
  const pts: number[] = [];
  const seg = (a: number[], b: number[]) => pts.push(...a, ...b);
  for (const s of [-1, 1]) {
    const x = s * HX;
    const bar = (len: number, px: number, py: number, pz: number, rot: 'x' | 'y') => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 8), white);
      m.position.set(px, py, pz);
      if (rot === 'x') m.rotation.x = Math.PI / 2;
      m.updateMatrix();
      m.matrixAutoUpdate = false;
      group.add(m);
    };
    bar(GOAL_HEIGHT, x, GOAL_HEIGHT / 2, -GOAL_HALF, 'y');
    bar(GOAL_HEIGHT, x, GOAL_HEIGHT / 2, GOAL_HALF, 'y');
    bar(GOAL_HALF * 2 + 0.12, x, GOAL_HEIGHT, 0, 'x');
    const back = x + s * 2;
    const topX = x + s * 0.9;
    const step = 0.24;
    for (let z = -GOAL_HALF; z <= GOAL_HALF + 0.01; z += step) {
      seg([x, GOAL_HEIGHT, z], [topX, GOAL_HEIGHT, z]);
      seg([topX, GOAL_HEIGHT, z], [back, 0, z]);
    }
    for (let i = 0; i <= 10; i++) {
      const k = i / 10;
      const px = topX + (back - topX) * (1 - k);
      const y = GOAL_HEIGHT * k;
      seg([px, y, -GOAL_HALF], [px, y, GOAL_HALF]);
      for (const z of [-GOAL_HALF, GOAL_HALF]) seg([x, y, z], [px, y, z]);
    }
    for (const z of [-GOAL_HALF, GOAL_HALF])
      for (let i = 1; i < 8; i++) {
        const k = i / 8;
        const px = x + (back - x) * k;
        const lim = (topX - x) / (back - x);
        seg([px, 0, z], [px, k < lim ? GOAL_HEIGHT : (GOAL_HEIGHT * (1 - k)) / (1 - lim), z]);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const net = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.42, depthWrite: false }));
  net.renderOrder = 6;
  group.add(net);
}

type PathPt = { x: number; z: number; nx: number; nz: number; d: number };

/** Maydon atrofidagi yumaloq burchakli yo'l. near = faqat kamera tomoni. */
function path(near: boolean): PathPt[] {
  const ax = HX + 7;
  const az = HZ + 6;
  const r = 9;
  const out: PathPt[] = [];
  const add = (x: number, z: number, nx: number, nz: number) => {
    const p = out[out.length - 1];
    out.push({ x, z, nx, nz, d: p ? p.d + Math.hypot(x - p.x, z - p.z) : 0 });
  };
  const corner = (cx: number, cz: number, a0: number) => {
    for (let i = 0; i <= 6; i++) {
      const a = a0 + ((Math.PI / 2) * i) / 6;
      add(cx + Math.cos(a) * r, cz + Math.sin(a) * r, Math.cos(a), Math.sin(a));
    }
  };
  if (near) {
    corner(ax - r, az - r, 0);
    corner(-ax + r, az - r, Math.PI / 2);
  } else {
    add(-ax, az - r, -1, 0);
    corner(-ax + r, -az + r, Math.PI);
    corner(ax - r, -az + r, Math.PI * 1.5);
    add(ax, az - r, 1, 0);
  }
  return out;
}

/** Profilni (chetga, balandlik) yo'l bo'ylab sudrab sirt hosil qiladi. */
function sweep(pts: PathPt[], a: [number, number], b: [number, number], mat: THREE.Material, uScale: number, vRep: number, dim: [number, number] = [1, 1]) {
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  pts.forEach((p, i) => {
    [a, b].forEach(([o, y], k) => {
      pos.push(p.x + p.nx * o, y, p.z + p.nz * o);
      uv.push(p.d / uScale, k * vRep);
      col.push(dim[k], dim[k], dim[k]);
    });
    if (i) {
      const q = (i - 1) * 2;
      idx.push(q, q + 2, q + 1, q + 2, q + 3, q + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return new THREE.Mesh(g, mat);
}

const CLOTH = ['#2a5fd8', '#cfd6e4', '#1c2333', '#30384d', '#a33531', '#c9973a', '#6b7280'];
const SKIN = ['#f0c6a2', '#dfa980', '#c48a60', '#8f5c39'];
const FAN_COLS = 16;

/** Muxlislar atlasi: har ustun bitta odam; yuqori qator tinch, pastki qator qo'l ko'targan. */
function fanTexture(fans: string) {
  const rnd = seeded(77);
  const t = canvas(FAN_COLS * 64, 192, (c) => {
    for (let i = 0; i < FAN_COLS; i++) {
      const shirt = i < 9 ? fans : CLOTH[i - 9];
      const skin = SKIN[Math.floor(rnd() * 4)];
      const hair = ['#1c1410', '#3a2415', '#7a5630', fans][Math.floor(rnd() * 4)];
      const scarf = i % 4 === 1;
      for (const up of [0, 1]) {
        const x = i * 64 + 32;
        const y = up * 96;
        const arm = (s: number) => {
          c.strokeStyle = shirt;
          c.lineWidth = 8;
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(x + s * 13, y + 50);
          c.lineTo(x + s * (up ? 20 : 17), y + (up ? 34 : 68));
          c.stroke();
          c.strokeStyle = skin;
          c.lineWidth = 6;
          c.beginPath();
          c.moveTo(x + s * (up ? 20 : 17), y + (up ? 34 : 68));
          c.lineTo(x + s * (up ? 18 : 8), y + (up ? 12 : 78));
          c.stroke();
        };
        c.fillStyle = shirt;
        c.beginPath();
        c.roundRect(x - 15, y + 43, 30, 60, 9);
        c.fill();
        c.fillStyle = '#00000030';
        c.fillRect(x - 15, y + 74, 30, 22);
        arm(1);
        arm(-1);
        c.fillStyle = skin;
        c.fillRect(x - 4, y + 36, 8, 9);
        c.beginPath();
        c.ellipse(x, y + 29, 8.5, 10.5, 0, 0, 7);
        c.fill();
        c.fillStyle = hair;
        c.beginPath();
        c.ellipse(x, y + 25, 9.5, 8.5, 0, Math.PI, 0);
        c.fill();
        c.fillStyle = '#2a1a10';
        c.fillRect(x - 4.5, y + 28, 2.5, 2.5);
        c.fillRect(x + 2, y + 28, 2.5, 2.5);
        if (up) {
          c.beginPath();
          c.ellipse(x, y + 35, 2.8, 2.4, 0, 0, 7); // ochiq og'iz
          c.fill();
        }
        if (scarf) {
          c.fillStyle = fans;
          c.fillRect(up ? x - 24 : x - 10, y + (up ? 6 : 39), up ? 48 : 20, 8);
          c.fillStyle = '#f2f4f8';
          for (let k = 0; k < 3; k++) c.fillRect((up ? x - 20 : x - 8) + k * (up ? 16 : 7), y + (up ? 6 : 39), up ? 7 : 3, 8);
        }
      }
    }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function flagTexture(fans: string) {
  return canvas(256, 256, (c) => {
    c.fillStyle = '#c9ced8';
    c.fillRect(0, 0, 6, 256);
    c.fillStyle = fans;
    c.fillRect(6, 6, 250, 150);
    c.fillStyle = '#f2f4f8';
    c.fillRect(6, 56, 250, 50);
  });
}

/** Bo'sh o'rindiqlar (hajmli muxlislar orqasida ko'rinadi). */
function seatTexture(aniso: number) {
  const t = canvas(1024, 512, (c) => {
    const rh = 512 / 14;
    for (let j = 0; j < 14; j++) {
      c.fillStyle = '#121826';
      c.fillRect(0, j * rh, 1024, rh);
      c.fillStyle = '#2b3654';
      c.fillRect(0, (j + 0.84) * rh, 1024, rh * 0.16);
      c.fillStyle = '#1f3a78';
      for (let i = 0; i < 40; i++) c.fillRect(i * 25.6 + 4, (j + 0.34) * rh, 18, rh * 0.42);
    }
  });
  t.anisotropy = aniso;
  return t;
}

/** Hajmli muxlislar: bitta chizish buyrug'i, harakat videokartada hisoblanadi. */
function fanMesh(pts: PathPt[], fans: string, tint: THREE.Color, joy: { value: number }, clock: { value: number }) {
  const rnd = seeded(9);
  const at: number[] = [];
  const who: number[] = [];
  const flagAt: number[] = [];
  const flagWho: number[] = [];
  const total = pts[pts.length - 1].d;
  const ROWS = 10;
  for (let r = 0; r < ROWS; r++) {
    const k = (r + 0.45) / ROWS;
    const out = 0.2 + 13.8 * k;
    const y = 1.5 + 7.5 * k;
    let seg = 1;
    for (let d = rnd() * 0.5; d < total; d += 0.82 + rnd() * 0.16) {
      while (seg < pts.length - 1 && pts[seg].d < d) seg++;
      const a = pts[seg - 1];
      const b = pts[seg];
      const t = (d - a.d) / (b.d - a.d || 1);
      const mix = (p: number, q: number) => p + (q - p) * t;
      const x = mix(a.x, b.x) + mix(a.nx, b.nx) * out;
      const z = mix(a.z, b.z) + mix(a.nz, b.nz) * out;
      if (rnd() < 0.012) {
        flagAt.push(x, y + 0.7, z);
        flagWho.push(0, rnd() * 6.28, 0.9);
      }
      if (rnd() < 0.09) continue; // bo'sh o'rindiq
      at.push(x, y, z);
      who.push(Math.floor(rnd() * FAN_COLS), rnd() * 6.28, (0.78 + rnd() * 0.3) * (0.95 - 0.2 * k));
    }
  }
  const make = (g: THREE.PlaneGeometry, map: THREE.Texture, p: number[], w: number[], flag: boolean) => {
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = g.index;
    geo.setAttribute('position', g.getAttribute('position'));
    geo.setAttribute('uv', g.getAttribute('uv'));
    geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(p), 3));
    geo.setAttribute('aWho', new THREE.InstancedBufferAttribute(new Float32Array(w), 3));
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, uJoy: joy, uTime: clock, uTint: { value: tint } },
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 aAt; attribute vec3 aWho;
        uniform float uJoy; uniform float uTime;
        varying vec2 vUv; varying float vLit;
        void main() {
          vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
          vec3 p = aAt;
          vec2 q = position.xy;
          ${flag
            ? `float s = sin(uTime * (3.0 + uJoy * 4.0) + aWho.y - uv.x * 5.0) * uv.x;
               q.y += s * 0.22; q.x += sin(uTime * (1.2 + uJoy * 2.5) + aWho.y) * uv.y * 0.6;
               vUv = uv; vLit = aWho.z + s * 0.25;`
            : `float beat = uTime * (6.0 + fract(aWho.y * 3.7) * 2.5) + aWho.y;
               float hop = max(0.0, sin(beat));
               // tinch paytda har beshinchi muxlis vaqti-vaqti bilan turadi
               float calm = step(0.93, sin(uTime * 0.35 + aWho.y * 5.0)) * 0.4;
               float up = step(0.35, uJoy * (0.55 + 0.45 * hop) + calm);
               p.y += hop * (0.34 * uJoy + 0.08 * calm);
               q.x += sin(uTime * 1.3 + aWho.y) * 0.03 * uv.y;
               vUv = vec2((aWho.x + uv.x) / ${FAN_COLS}.0, (uv.y + 1.0 - up) * 0.5);
               vLit = aWho.z;`}
          p += right * q.x;
          p.y += q.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec3 uTint;
        varying vec2 vUv; varying float vLit;
        void main() {
          vec4 c = texture2D(map, vUv);
          if (c.a < 0.45) discard;
          gl_FragColor = vec4(c.rgb * uTint * vLit, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    return mesh;
  };
  const man = new THREE.PlaneGeometry(0.86, 1.28);
  man.translate(0, 0.62, 0);
  const cloth = new THREE.PlaneGeometry(2.6, 2.6, 8, 1);
  cloth.translate(1.3, 1.3, 0);
  const g = new THREE.Group();
  g.add(make(man, fanTexture(fans), at, who, false), make(cloth, flagTexture(fans), flagAt, flagWho, true));
  return g;
}

/** Zaxira skameykalari: uzoq yon chiziq ortida, ikkala jamoa uchun bittadan. */
function benches(fans: string, tint: THREE.Color) {
  const out = new THREE.Group();
  const roof = new THREE.MeshBasicMaterial({ color: new THREE.Color('#3a4766').multiply(tint), side: THREE.DoubleSide });
  for (const [x, coat] of [[-9, fans], [9, '#30343f']] as const) {
    const map = canvas(512, 112, (c) => {
      c.fillStyle = '#1a2236';
      c.fillRect(0, 0, 512, 112);
      for (let i = 0; i < 7; i++) {
        const cx = 40 + i * 72;
        c.fillStyle = '#0e1422';
        c.fillRect(cx - 27, 34, 54, 60);
        c.fillStyle = coat;
        c.beginPath();
        c.roundRect(cx - 20, 42, 40, 40, 10);
        c.fill();
        c.fillStyle = '#12161f';
        c.fillRect(cx - 18, 78, 15, 30);
        c.fillRect(cx + 3, 78, 15, 30);
        c.fillStyle = SKIN[(i * 3 + (x > 0 ? 1 : 0)) % 4];
        c.beginPath();
        c.ellipse(cx, 28, 10, 13, 0, 0, 7);
        c.fill();
        c.fillStyle = '#1c1410';
        c.beginPath();
        c.ellipse(cx, 23, 11, 10, 0, Math.PI, 0);
        c.fill();
      }
    });
    const men = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.5), new THREE.MeshBasicMaterial({ map, color: tint }));
    men.position.set(x, 0.76, -HZ - 3.3);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(7.3, 1.3), roof);
    top.rotation.x = -Math.PI / 2 + 0.2;
    top.position.set(x, 1.72, -HZ - 2.8);
    out.add(men, top);
    for (const s of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.6), roof);
      wall.rotation.y = Math.PI / 2;
      wall.position.set(x + s * 3.6, 0.8, -HZ - 2.8);
      out.add(wall);
    }
  }
  return out;
}

function crowdTexture(aniso: number, fans: string) {
  const rnd = seeded(42);
  const cloth = [fans, fans, fans, '#2a5fd8', '#cfd6e4', '#cfd6e4', '#1c2333', '#30384d', '#3b4258', '#a33531', '#c9973a', '#6b7280', '#56617a'];
  const skin = ['#f0c6a2', '#dfa980', '#c48a60', '#8f5c39'];
  const t = canvas(1024, 512, (c) => {
    const rows = 14;
    const rh = 512 / rows;
    for (let j = 0; j < rows; j++) {
      const y = j * rh;
      c.fillStyle = '#141a28';
      c.fillRect(0, y, 1024, rh);
      c.fillStyle = '#26304a';
      c.fillRect(0, y + rh * 0.86, 1024, rh * 0.14);
      const n = 40;
      for (let i = 0; i < n; i++) {
        if (rnd() < 0.06) continue; // bo'sh o'rindiq
        const x = ((i + 0.5) * 1024) / n + (rnd() - 0.5) * 7;
        const up = rnd() * 6;
        const k = 0.65 + rnd() * 0.35;
        const col = new THREE.Color(cloth[Math.floor(rnd() * cloth.length)]).multiplyScalar(k);
        c.fillStyle = '#' + col.getHexString();
        c.beginPath();
        c.roundRect(x - 9, y + 17 - up, 18, 22, 6);
        c.fill();
        const s = skin[Math.floor(rnd() * 4)];
        if (rnd() < 0.18) {
          c.strokeStyle = s; // qo'lini ko'targanlar
          c.lineWidth = 3;
          c.beginPath();
          c.moveTo(x - 8, y + 20 - up);
          c.lineTo(x - 11, y + 4 - up);
          c.moveTo(x + 8, y + 20 - up);
          c.lineTo(x + 11, y + 4 - up);
          c.stroke();
        }
        c.fillStyle = s;
        c.beginPath();
        c.arc(x, y + 12 - up, 5.6, 0, 7);
        c.fill();
        c.fillStyle = rnd() < 0.2 ? '#2f6bff' : '#1c1410';
        c.beginPath();
        c.arc(x, y + 10.5 - up, 5.8, Math.PI, 0);
        c.fill();
      }
    }
  });
  t.anisotropy = aniso;
  return t;
}

function boardTexture(aniso: number) {
  const items: [string, string, string][] = [
    ['APEX LEAGUE', '#0d1b4c', '#ffffff'],
    ['ALS', '#3df5a0', '#07251a'],
    ['PLAY FAIR', '#101522', '#ffc94a'],
    ['APEX LEAGUE SOCCER', '#5b21b6', '#ffffff'],
    ['GOAL!', '#c81e4a', '#ffffff'],
    ['ALS 2026', '#0b1020', '#3df5a0'],
  ];
  const t = canvas(2048, 64, (c) => {
    const w = 2048 / items.length;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 40px sans-serif';
    items.forEach(([label, bg, fg], i) => {
      c.fillStyle = bg;
      c.fillRect(i * w, 0, w + 1, 64);
      c.fillStyle = fg;
      c.fillText(label, (i + 0.5) * w, 34, w - 30);
    });
  });
  t.anisotropy = aniso;
  return t;
}

export type Stadium = {
  group: THREE.Group;
  /** Kamera tomonidagi tribuna: faqat takrorda ko'rinadi. */
  near: THREE.Group;
  /** Har kadr: reklama siljiydi, golda muxlislar sakraydi. */
  tick: (time: number, excited: boolean) => void;
  /** Hajmli muxlislar (kuchli telefon) yoki bo'yalgan tribuna. */
  setFans: (on: boolean) => void;
};

export function makeStadium(maxAniso: number, sky: Sky, fans: string): Stadium {
  const light = SKIES[sky];
  const aniso = Math.min(4, maxAniso);
  const group = new THREE.Group();
  const near = new THREE.Group();
  pitch(group, aniso, light.grass);
  goals(group);

  const crowd = crowdTexture(aniso, fans);
  const boards = boardTexture(aniso);
  const side = THREE.DoubleSide;
  const mCrowd = new THREE.MeshBasicMaterial({ map: crowd, vertexColors: true, side, color: light.crowd });
  const mLow = mCrowd.clone(); // tribunaning pastki qavati: bo'yalgan muxlis yoki o'rindiq
  const seats = seatTexture(aniso);
  const joy = { value: 0 };
  const clock = { value: 0 };
  const people = fanMesh(path(false), fans, new THREE.Color(light.crowd), joy, clock);
  const nearPeople = fanMesh(path(true), fans, new THREE.Color(light.crowd), joy, clock);
  group.add(people);
  near.add(nearPeople);
  const mBoard = new THREE.MeshBasicMaterial({ map: boards, side });
  const mWall = new THREE.MeshBasicMaterial({ color: '#1b2438', side });
  const mRoof = new THREE.MeshBasicMaterial({ color: '#0d1322', side });
  for (const [g, pts] of [[group, path(false)], [near, path(true)]] as const) {
    g.add(
      sweep(pts, [0, 0], [0, 1.5], mWall, 1, 1),
      sweep(pts, [0.2, 1.5], [14, 9], mLow, 24, 0.72, [0.92, 0.72]),
      sweep(pts, [14, 9], [14, 10.4], mBoard, 60, 1),
      sweep(pts, [14.2, 10.4], [28, 22], mCrowd, 24, 0.8, [0.62, 0.36]),
      sweep(pts, [28, 22], [28, 28], mRoof, 1, 1),
      sweep(pts, [28, 28], [10, 30], mRoof, 1, 1),
    );
  }
  // maydon chetidagi reklama ekranlari
  const strip = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.95), mBoard);
    const uv = m.geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * len) / 48);
    m.position.set((x0 + x1) / 2, 0.475, (z0 + z1) / 2);
    m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    return m;
  };
  // uzluksiz: darvoza orqasida ham uzilmaydi, matn maydon ichidan to'g'ri o'qiladi
  group.add(strip(-HX - 4, -HZ - 4, HX + 4, -HZ - 4), strip(-HX - 4, HZ + 4, -HX - 4, -HZ - 4), strip(HX + 4, -HZ - 4, HX + 4, HZ + 4));
  near.add(strip(HX + 4, HZ + 4, -HX - 4, HZ + 4));

  group.add(benches(fans, new THREE.Color(light.crowd)));

  // projektorlar
  const glow = canvas(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.25, '#dfe9ffcc');
    g.addColorStop(1, '#dfe9ff00');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  const mGlow = new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  for (const x of [-60, -30, 0, 30, 60]) {
    const s = new THREE.Sprite(mGlow);
    s.position.set(x, 31, -HZ - 18);
    s.scale.setScalar(light.glow || 0.01);
    group.add(s);
  }
  near.visible = false;
  group.add(near);
  return {
    group,
    near,
    setFans(on) {
      people.visible = nearPeople.visible = on;
      mLow.map = on ? seats : crowd;
    },
    tick(time, excited) {
      const dt = Math.min(0.1, Math.max(0, time - clock.value));
      clock.value = time;
      joy.value += ((excited ? 1 : 0) - joy.value) * (1 - Math.exp(-(excited ? 5 : 1.2) * dt));
      boards.offset.x = (time * 0.012) % 1;
      crowd.offset.y = excited ? Math.abs(Math.sin(time * 7)) * 0.012 : 0;
    },
  };
}
