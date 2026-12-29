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
  day: { grass: '#8fae74', crowd: '#ffffff', clear: '#8cc3ee', sun: 2.6, amb: 1.7, shadow: 0.5, glow: 0 },
  evening: { grass: '#e8d2ae', crowd: '#e6c4aa', clear: '#2c2036', sun: 2.3, amb: 1.7, shadow: 0.2, glow: 9 },
  night: { grass: '#ffffff', crowd: '#d9c6ba', clear: '#05060b', sun: 2.3, amb: 1.8, shadow: 0.19, glow: 9 },
  rain: { grass: '#b4c2b2', crowd: '#9a9ba6', clear: '#161b26', sun: 1.6, amb: 1.9, shadow: 0.13, glow: 9 },
};

function pitch(group: THREE.Group, aniso: number, tint: string) {
  const rnd = seeded(7);
  const grain = canvas(256, 256, (c) => {
    c.fillStyle = '#e4e4e4';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 9000; i++) {
      const v = 205 + Math.floor(rnd() * 42);
      c.fillStyle = `rgba(${v},${v},${v},.55)`;
      c.fillRect(rnd() * 256, rnd() * 256, 1.5, 2 + rnd() * 5);
    }
  });
  grain.anisotropy = aniso;
  const grass = new Flat();
  const N = 20;
  const light = new THREE.Color('#8fb95e');
  const dark = new THREE.Color('#4a761a');
  const edge = new THREE.Color('#3d6414');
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

const SKIN = ['#f0c6a2', '#dfa980', '#c48a60', '#8f5c39'];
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

/** Hilpiragan bayroqlar: bitta chizish buyrug'i, harakat videokartada hisoblanadi. */
function flagMesh(pts: PathPt[], fans: string, tint: THREE.Color, joy: { value: number }, clock: { value: number }) {
  const rnd = seeded(9);
  const at: number[] = [];
  const who: number[] = [];
  const total = pts[pts.length - 1].d;
  for (let d = rnd() * 9; d < total; d += 6 + rnd() * 12) {
    const seg = Math.max(1, pts.findIndex((p) => p.d >= d));
    const [a, b] = [pts[seg - 1], pts[seg]];
    const t = (d - a.d) / (b.d - a.d || 1);
    const k = 0.1 + rnd() * 0.75;
    const mix = (p: number, q: number) => p + (q - p) * t;
    at.push(mix(a.x, b.x) + mix(a.nx, b.nx) * 14 * k, 2.4 + 7.5 * k, mix(a.z, b.z) + mix(a.nz, b.nz) * 14 * k);
    who.push(0, rnd() * 6.28, 0.95);
  }
  const g = new THREE.PlaneGeometry(2.2, 2.2, 8, 1);
  g.translate(1.1, 1.1, 0);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = g.index;
  geo.setAttribute('position', g.getAttribute('position'));
  geo.setAttribute('uv', g.getAttribute('uv'));
  geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 3));
  geo.setAttribute('aWho', new THREE.InstancedBufferAttribute(new Float32Array(who), 3));
  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms: { map: { value: flagTexture(fans) }, uJoy: joy, uTime: clock, uTint: { value: tint } },
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 aAt; attribute vec3 aWho;
        uniform float uJoy; uniform float uTime;
        varying vec2 vUv; varying float vLit;
        void main() {
          vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
          float s = sin(uTime * (3.0 + uJoy * 4.0) + aWho.y - uv.x * 5.0) * uv.x;
          vec3 p = aAt + right * (position.x + sin(uTime * (1.2 + uJoy * 2.5) + aWho.y) * uv.y * 0.6);
          p.y += position.y + s * 0.2;
          vUv = uv; vLit = aWho.z + s * 0.25;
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
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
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

/** Zich tribuna: 44 m, 13 qator. Oldingi qator orqadagisini to'sib turadi, yuqoridan projektor yoritadi. */
function crowdTexture(aniso: number, fans: string) {
  const rnd = seeded(42);
  // tribuna qiya: tik turgan odam ko'rinishi uchun rasm bo'yiga 2 marta cho'ziladi
  const [w, h, rows, n] = [2048, 512, 13, 98];
  const dark = ['#15161c', '#1d1f29', '#24222a', '#2b211f', '#1a2233', '#332a28', '#0f1015'];
  const vivid = [fans, fans, '#d8d4cf', '#efeae4', '#b8322c', '#8f8a88', '#7a4a3a', '#5d6f96'];
  const skin = ['#ffd3ac', '#f2bd93', '#e3a67a', '#c98a5e', '#8a5538'];
  const hairs = ['#17110e', '#241812', '#3b2618', '#6b4a2c', '#17110e'];
  const pick = (a: string[]) => a[Math.floor(rnd() * a.length)];
  const rh = h / rows;
  const t = canvas(w, h * 2, (c) => {
    c.scale(1, 2);
    c.fillStyle = '#0b0b10';
    c.fillRect(0, 0, w, h);
    c.lineCap = 'round';
    for (let j = 0; j < rows; j++) {
      const y = j * rh;
      c.fillStyle = '#0a0a0ecc';
      c.fillRect(0, y + rh * 0.25, w, rh);
      for (let i = 0; i < n; i++) {
        if (i % 24 === 0) continue; // zinapoya
        if (rnd() < 0.03) continue;
        const x = ((i + 0.5 + (rnd() - 0.5) * 0.35) * w) / n;
        const top = y + 2 + rnd() * rh * 0.28;
        const s = 0.84 + rnd() * 0.2;
        const face = pick(skin);
        const coat = rnd() < 0.66 ? pick(dark) : pick(vivid);
        c.fillStyle = coat;
        c.beginPath();
        c.roundRect(x - 11.5 * s, top + 19 * s, 23 * s, rh * 1.15, 9);
        c.fill();
        // yelkaga tushgan yorug'lik
        c.fillStyle = '#ffffff24';
        c.beginPath();
        c.roundRect(x - 10 * s, top + 19 * s, 20 * s, 6, 4);
        c.fill();
        const pose = rnd();
        c.strokeStyle = pose < 0.2 ? face : coat;
        c.lineWidth = 5 * s;
        if (pose < 0.2) {
          for (const e of [-1, 1]) {
            c.beginPath();
            c.moveTo(x + e * 10 * s, top + 24 * s);
            c.lineTo(x + e * 13 * s, top + 2 * s);
            c.stroke();
          }
        } else if (pose < 0.65) {
          c.fillStyle = face; // qarsak
          c.beginPath();
          c.ellipse(x + (rnd() - 0.5) * 6, top + 29 * s, 5.5 * s, 4.5 * s, 0, 0, 7);
          c.fill();
        }
        c.fillStyle = face;
        c.beginPath();
        c.ellipse(x, top + 12 * s, 7.8 * s, 9.2 * s, 0, 0, 7);
        c.fill();
        c.fillStyle = '#00000040';
        c.beginPath();
        c.ellipse(x, top + 17 * s, 5.4 * s, 4 * s, 0, 0, Math.PI);
        c.fill();
        c.fillStyle = '#1a0f0a99';
        c.fillRect(x - 4 * s, top + 11 * s, 8 * s, 1.8);
        c.fillStyle = pick(hairs);
        c.beginPath();
        c.ellipse(x, top + 7 * s, 8.2 * s, 5.4 * s, 0, Math.PI * 0.95, Math.PI * 0.05);
        c.fill();
      }
      // pastga qarab qorong'ilashadi: projektor boshlar va yelkalarga tushadi
      const g = c.createLinearGradient(0, y + rh * 0.45, 0, y + rh * 1.35);
      g.addColorStop(0, '#06060a00');
      g.addColorStop(1, '#06060ae0');
      c.fillStyle = g;
      c.fillRect(0, y + rh * 0.45, w, rh);
      // zinapoya va panjaralar klub rangida
      for (let i = 0; i < n - 5; i += 24) {
        const x = ((i + 0.5) * w) / n;
        c.fillStyle = '#1b1c22';
        c.fillRect(x - 11, y, 22, rh);
        c.fillStyle = '#4a4c55';
        c.fillRect(x - 9, y, 18, 4);
        c.fillStyle = '#30323a';
        c.fillRect(x - 9, y + rh / 2, 18, 4);
        c.fillStyle = fans;
        c.fillRect(x - 14, y, 3, rh);
        c.fillRect(x + 11, y, 3, rh);
      }
    }
  });
  t.anisotropy = aniso;
  return t;
}

/** Yorug' ekran: bitta uslub, uzoqdan ham o'qiladigan yirik yozuv. */
function boardTexture(aniso: number) {
  const t = canvas(2048, 64, (c) => {
    const g = c.createLinearGradient(0, 0, 2048, 0);
    ['#0a2fd6', '#0b7bf0', '#0a2fd6', '#ff5a1f', '#ff8a1c', '#ff5a1f', '#0a2fd6'].forEach((k, i) => g.addColorStop(i / 6, k));
    c.fillStyle = g;
    c.fillRect(0, 0, 2048, 64);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'italic 900 46px sans-serif';
    ['APEX LEAGUE', 'ALS', 'APEX LEAGUE', 'ALS SOCCER'].forEach((label, i) => {
      const x = (i + 0.5) * 512;
      c.fillStyle = '#ffffff';
      c.fillText(label, x, 35, 350);
      for (const k of [0, 1, 2]) {
        c.fillStyle = `rgba(255,255,255,${0.95 - k * 0.3})`;
        c.beginPath();
        const q = i * 512 - 38 + k * 26;
        c.moveTo(q + 14, 8);
        c.lineTo(q + 28, 8);
        c.lineTo(q + 14, 56);
        c.lineTo(q, 56);
        c.fill();
      }
    });
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 2048, 3);
  });
  t.anisotropy = aniso;
  return t;
}

/** Osmon: kunduzi bulutlar, kechqurun shafaq, tunda qorong'i va shahar chiroqlari. */
function skyDome(sky: Sky) {
  const rnd = seeded(5);
  const stops = { day: ['#4f9fe6', '#a9d6f7', '#e8f4fb'], evening: ['#1d1a3a', '#8b4a5c', '#f0a060'], night: ['#030408', '#090b14', '#12141f'], rain: ['#1a202b', '#2c3441', '#454e5c'] }[sky];
  const map = canvas(1024, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    stops.forEach((k, i) => g.addColorStop(i / 2, k));
    c.fillStyle = g;
    c.fillRect(0, 0, 1024, 256);
    if (sky === 'night') return;
    for (let i = 0; i < 26; i++) {
      const [x, y, r] = [rnd() * 1024, 60 + rnd() * 130, 18 + rnd() * 34];
      for (let k = 0; k < 9; k++) {
        const [px, py, pr] = [x + (rnd() - 0.5) * r * 4, y + (rnd() - 0.5) * r * 0.5, r * (0.4 + rnd() * 0.6)];
        const q = c.createRadialGradient(px, py, 0, px, py, pr);
        const tone = sky === 'day' ? '255,255,255' : sky === 'evening' ? '255,190,150' : '90,100,115';
        q.addColorStop(0, `rgba(${tone},.4)`);
        q.addColorStop(1, `rgba(${tone},0)`);
        c.fillStyle = q;
        c.fillRect(px - pr, py - pr, pr * 2, pr * 2);
      }
    }
  });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(170, 170, 130, 24, 1, true), new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, depthWrite: false }));
  m.position.y = 45;
  m.renderOrder = -20;
  return m;
}

export type Stadium = {
  group: THREE.Group;
  /** Kamera tomonidagi tribuna: faqat takrorda ko'rinadi. */
  near: THREE.Group;
  /** Har kadr: reklama siljiydi, golda muxlislar sakraydi. */
  tick: (time: number, excited: boolean) => void;
  /** Tribunadagi hilpiragan bayroqlar. */
  setFans: (on: boolean) => void;
};

export function makeStadium(maxAniso: number, sky: Sky, fans: string): Stadium {
  const light = SKIES[sky];
  const aniso = Math.min(8, maxAniso);
  const group = new THREE.Group();
  const near = new THREE.Group();
  pitch(group, aniso, light.grass);
  goals(group);

  const crowd = crowdTexture(aniso, fans);
  const boards = boardTexture(aniso);
  const side = THREE.DoubleSide;
  const mCrowd = new THREE.MeshBasicMaterial({ map: crowd, vertexColors: true, side, color: light.crowd });
  const mLow = mCrowd.clone(); // tribunaning pastki qavati: bo'yalgan muxlis yoki o'rindiq
  const joy = { value: 0 };
  const clock = { value: 0 };
  const people = flagMesh(path(false), fans, new THREE.Color(light.crowd), joy, clock);
  const nearPeople = flagMesh(path(true), fans, new THREE.Color(light.crowd), joy, clock);
  group.add(people);
  near.add(nearPeople);
  const mBoard = new THREE.MeshBasicMaterial({ map: boards, side });
  const mWall = new THREE.MeshBasicMaterial({ color: '#1b2438', side });
  const mRoof = new THREE.MeshBasicMaterial({ color: '#0d1322', side });
  for (const [g, pts] of [[group, path(false)], [near, path(true)]] as const) {
    g.add(
      sweep(pts, [0, 0], [0, 1.5], mWall, 1, 1),
      sweep(pts, [0.2, 1.5], [14, 9], mLow, 44, 1, [1, 0.86]),
      sweep(pts, [14, 9], [14, 10.4], mBoard, 60, 1),
      sweep(pts, [14.2, 10.4], [28, 22], mCrowd, 44, 1, [0.8, 0.5]),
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
  const glow = canvas(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 8, 64, 64, 64);
    g.addColorStop(0, '#cfdcff66');
    g.addColorStop(1, '#cfdcff00');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = '#ffffff';
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 5; x++) {
        c.beginPath();
        c.arc(40 + x * 12, 52 + y * 12, 5, 0, 7);
        c.fill();
      }
  });
  const mGlow = new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const lamps: [number, number][] = [[-45, -HZ - 24], [-15, -HZ - 24], [15, -HZ - 24], [45, -HZ - 24], [HX + 25, -22], [HX + 25, 22], [-HX - 25, -22], [-HX - 25, 22]];
  if (light.glow)
    for (const [x, z] of lamps) {
      const s = new THREE.Sprite(mGlow);
      s.position.set(x, 30, z);
      s.scale.setScalar(light.glow);
      group.add(s);
    }
  group.add(skyDome(sky));
  near.visible = false;
  group.add(near);
  return {
    group,
    near,
    setFans(on) {
      people.visible = nearPeople.visible = on;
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
