'use dom';
'use no memo';
// O'yinning 3D ekrani. WebView ichida ishlaydi: dvigatel, grafika (WebGL) va tugmalar bitta joyda,
// shuning uchun har kadrda React Native'ga hech narsa uzatilmaydi. Menyu va natija ekrani native'da qoladi.
import { useEffect, useRef, useState } from 'react';

import type { Player } from '@/api/types';
import { attackingButtons, CHARGE_TIME, createGame, type GameState, type Input, MAX_SUBS, minuteOf, H, step, substitute } from '@/game/engine';

import { capture, flipOf, type Frame, Recorder, STRIDE } from './frame';
import { type Kits, pickKits } from './kits';
import { HALF_MS } from './quality';
import { Sound } from './sound';
import type { Sky } from './stadium';
import { type Shot, World } from './world';

export type Match3DText = Record<
  'kickoff' | 'half' | 'corner' | 'throwIn' | 'goalKick' | 'freeKick' | 'penalty' | 'offside' | 'yellowCard' | 'redCard' | 'resumed' | 'sound' | 'on' | 'off' | 'woodwork' | 'keeperSave' | 'goal' | 'replay' | 'hint' | 'pause' | 'resume' | 'quit' |
  'shootout' | 'penAim' | 'penDive' |
  'btnShoot' | 'btnPass' | 'btnLob' | 'btnTackle' | 'btnPress' | 'btnSwitch' |
  'shotsN' | 'onTarget' | 'possessionN' | 'cornersN' | 'foulsN' | 'offsidesN' | 'subs' | 'subsLeft' | 'help' | 'helpRun' | 'helpAttack' | 'helpDefend' | 'helpSkill' | 'gotIt',
  string
>;
export type Perf = { fps: number; worst: number; step: number; draw: number; tier: number; calls: number; tris: number; w: number; h: number; dpr: number };

export type Summary = Pick<GameState, 'stats' | 'log'> & { pens?: [number, number] };

type Props = {
  home: Player[];
  homeFormation: string;
  away: Player[];
  awayFormation: string;
  teamName: string;
  opponentName: string;
  text: Match3DText;
  inset: { left: number; right: number; top: number };
  bench: Player[];
  minutes: number;
  level: 0 | 1 | 2;
  sky: Sky;
  /** Kubok: durang bo'lsa penaltilar seriyasi. */
  cup: boolean;
  graphics: 0 | 1 | 2;
  /** Tugmalar o'lchami: 0.85, 1 yoki 1.2. */
  padScale: number;
  /** Birinchi o'yin: boshqaruv yo'riqnomasi o'zi ochiladi. */
  help: boolean;
  onHelpSeen: () => Promise<void>;
  /** Saqlangan o'yin (GameState JSON, encodeURIComponent bilan) yoki null. */
  saved: string | null;
  sound: boolean;
  /** Har oshganda o'yin pauzaga o'tadi (Android "orqaga" tugmasi). */
  pauseSignal: number;
  onReady: () => Promise<void>;
  onFail: (reason: string) => Promise<void>;
  onFinish: (goalsFor: number, goalsAgainst: number, summary: Summary) => Promise<void>;
  onQuit: () => Promise<void>;
  onSave: (state: string) => Promise<void>;
  onSound: (on: boolean) => Promise<void>;
  onBuzz: (kind: 'light' | 'heavy' | 'goal') => Promise<void>;
  onPerf: (p: Perf) => Promise<void>;
  dom?: import('expo/dom').DOMProps;
};

type Btn = 'a' | 'b' | 'c';
const BTNS: Btn[] = ['a', 'b', 'c'];
/** Tugmalar burchakka yig'ilgan: o'ng/pastdan masofa va radius (px). */
const PAD_BASE: Record<Btn, { r: number; right: number; bottom: number; color: string }> = {
  a: { r: 36, right: 62, bottom: 58, color: '#ff4d5e' },
  b: { r: 30, right: 142, bottom: 44, color: '#4d8dff' },
  c: { r: 28, right: 52, bottom: 134, color: '#ffc94a' },
};
const padOf = (k: number) =>
  Object.fromEntries(BTNS.map((b) => { const c = PAD_BASE[b]; return [b, { r: c.r * k, right: c.right * k, bottom: c.bottom * k, color: c.color }]; })) as typeof PAD_BASE;
const JOY = 50;
const REPLAY_BEFORE = 3.4;
const REPLAY_AFTER = 0.9;
const REPLAY_SPEED = 0.6;
const INTRO = 4.5;

const count = (m: number[]) => m.reduce((s, v) => s + v, 0);

export default function Match3D(props: Props) {
  const { text, inset } = props;
  const PAD = padOf(props.padScale);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const tagRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLSpanElement>(null);
  const powerRef = useRef<HTMLDivElement>(null);
  const joyRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Partial<Record<Btn, HTMLDivElement | null>>>({});
  const pad = useRef({ x: 0, y: 0, run: false, tap: { a: false, b: false, c: false, d: false }, held: { a: false, b: false, c: false } });
  const gameRef = useRef<GameState | null>(null);
  const worldRef = useRef<World | null>(null);
  const energyRef = useRef<HTMLDivElement>(null);
  const [kits] = useState<Kits>(() => pickKits(props.opponentName));
  const [half, setHalf] = useState(false);
  const [subs, setSubs] = useState(false);
  const [help, setHelp] = useState(props.help && !props.saved);
  const [intro, setIntro] = useState(!props.saved);
  const [out, setOut] = useState<number | null>(null);
  const [, refresh] = useState(0);
  const pausedRef = useRef(false);
  const skipRef = useRef(false);
  const soundRef = useRef<Sound | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const [hud, setHud] = useState({ a: 0, b: 0, min: 0, attack: true, pens: null as [number[], number[]] | null });
  const [toast, setToast] = useState<{ text: string; card?: string } | null>(null);
  const [sound, setSound] = useState(props.sound);
  const [goal, setGoal] = useState<{ scorer: string; mine: boolean } | null>(null);
  const [replay, setReplay] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hint, setHint] = useState(true);
  pausedRef.current = paused || half || help;
  const [signal, setSignal] = useState(props.pauseSignal);
  if (signal !== props.pauseSignal) {
    setSignal(props.pauseSignal);
    setPaused(true);
  }

  // o'yin sikli
  useEffect(() => {
    const cv = canvasRef.current!;
    const p0 = propsRef.current;
    let g = createGame(p0.home, p0.homeFormation, p0.away, p0.awayFormation, false, { minutes: p0.minutes, level: p0.level, cup: p0.cup });
    if (p0.saved) {
      try {
        const old = JSON.parse(decodeURIComponent(p0.saved)) as GameState;
        if (old.players.length === g.players.length && !old.finished && old.players.every((p) => Number.isFinite(p.x + p.y + p.vx + p.vy))) g = { ...g, ...old };
      } catch {
        // buzilgan yozuv: o'yin boshidan boshlanadi
      }
    }
    // eski saqlangan o'yinda to'liq ism yo'q: ko'rinish uchun tarkibdan topamiz
    const fresh = [...p0.home, ...p0.away].map((p) => p.name);
    for (const q of g.players) q.full ??= fresh.find((n) => n.endsWith(q.name));
    const resumed = g.clock > 0;
    gameRef.current = g;
    let world: World;
    try {
      world = new World(cv, g.players, kits, p0.sky, p0.graphics);
      worldRef.current = world;
    } catch (e) {
      p0.onFail(String(e));
      return;
    }
    const fit = () => world.resize(window.innerWidth, window.innerHeight);
    fit();
    window.addEventListener('resize', fit);
    const audio = new Sound(p0.sound);
    soundRef.current = audio;
    const store = () => {
      if (!g.finished) propsRef.current.onSave(JSON.stringify({ ...g, events: [] }));
    };
    const hide = () => {
      audio.quiet(document.hidden || pausedRef.current);
      if (!document.hidden || g.finished) return;
      setPaused(true);
      store();
    };
    document.addEventListener('visibilitychange', hide);

    const timers: ReturnType<typeof setTimeout>[] = [];
    let toastT: ReturnType<typeof setTimeout> | undefined;
    const say = (m: string, card?: string) => {
      setToast({ text: m, card });
      clearTimeout(toastT);
      toastT = setTimeout(() => setToast(null), card ? 2600 : 1500);
    };
    if (resumed) {
      say(p0.text.resumed);
      setPaused(true);
    }
    let introT = resumed ? INTRO : 0;
    timers.push(setTimeout(() => setHint(false), 12000));

    const rec = new Recorder();
    let goalAt = 0;
    let goalX = 0;
    let angle = 0;
    let play: { frames: Frame[]; t: number } | null = null;
    let last = performance.now();
    let raf = 0;
    let ready = false;
    let lastHud = '';
    let mapT = 0;
    let lead = 0;
    let saveT = 0;
    let toastHold = 0;
    let penHold = 0;
    let penX = 0;
    // o'lchov
    let n = 0;
    let sum = 0;
    let worst = 0;
    let stepMs = 0;
    let drawMs = 0;
    let seconds = 0;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      // rAF vaqti ba'zan performance.now() dan orqada bo'ladi: manfiy qadam futbolchilarni NaN qilib yuborardi
      const raw = Math.max(0, now - last);
      if (ready && world.quality.half && raw < HALF_MS - 5) return; // 30 FPS rejimi: oraliq kadr o'tkaziladi
      last = now;
      if (ready) audio.quiet(pausedRef.current || document.hidden);
      if ((pausedRef.current && ready) || (g.finished && ready)) return;
      if ((saveT += raw) > 10000 && !g.finished) {
        saveT = 0;
        store();
      }
      // kadr sekin bo'lsa ham o'yin vaqti haqiqiy vaqt bilan yuradi (o'yin "sekin" bo'lib qolmaydi)
      const dt = Math.min(0.25, raw / 1000);
      const t0 = performance.now();
      let frame: Frame;
      let shot: Shot;
      let animDt = dt;

      if (introT < INTRO) {
        introT += dt;
        if (skipRef.current) introT = INTRO;
        skipRef.current = false;
        frame = capture(g);
        shot = { kind: 'intro', t: introT / INTRO };
        if (introT >= INTRO) {
          setIntro(false);
          say(p0.text.kickoff);
          audio.whistle(0.5);
        }
      } else if (play) {
        animDt = dt * REPLAY_SPEED;
        play.t += animDt;
        const at = play.frames[0].t + play.t;
        let i = play.frames.findIndex((f) => f.t >= at);
        if (i < 0 || skipRef.current) {
          i = play.frames.length - 1;
          skipRef.current = false;
          play = null;
          rec.clear();
          setReplay(false);
          return;
        }
        frame = play.frames[i];
        shot = { kind: 'replay', goalX, angle };
      } else {
        const q = pad.current;
        const m = flipOf(g);
        // penaltida kamera tepuvchi orqasida: joystik darvozaga qarab ishlaydi
        if (g.set?.kind === 'penalty' && (g.pens || g.set.ready)) {
          penHold = 1.1;
          penX = m * Math.sign(H / 2 - g.set.y) * (H / 2);
        } else penHold = g.pens?.wait ? 1 : g.phase === 'goal' ? 0 : penHold - dt;
        const pen = penHold > 0;
        const s = m * Math.sign(penX);
        const input: Input = { jx: pen ? s * q.x : m * q.y, jy: pen ? s * q.y : -m * q.x, run: q.run, d: q.tap.d, a: q.tap.a || q.held.a, b: q.tap.b || q.held.b, c: q.tap.c || q.held.c };
        q.tap.a = q.tap.b = q.tap.c = q.tap.d = false;
        const wasGoal = g.phase === 'goal';
        const k = Math.max(1, Math.ceil(dt / 0.0125));
        for (let i = 0; i < k; i++) step(g, dt / k, input);
        for (const ev of g.events.splice(0)) {
          const P = propsRef.current;
          if (ev.type === 'goal') {
            goalAt = g.clock;
            audio.net();
            audio.roar(ev.team === 0 ? 1 : 0.55);
            audio.whistle(0.7);
            goalX = m * Math.sign(-g.ball.y + 52.5) * 52.5;
            angle = Math.floor(Math.random() * 3);
            timers.push(
              setTimeout(() => setGoal({ scorer: ev.scorer, mine: ev.team === 0 }), 700),
              setTimeout(() => setGoal(null), 4000),
            );
            P.onBuzz('goal');
          } else if (ev.type === 'half') {
            audio.whistle(0.4, 0.8);
            setHalf(true);
            store();
          } else if (ev.type === 'kick') audio.kick(Math.hypot(g.ball.vx, g.ball.vy));
          else if (ev.type === 'foul') audio.whistle(0.45);
          else if (ev.type === 'offside') {
            audio.whistle(0.3);
            toastHold = now + 1500;
            say(P.text.offside);
          } else if (ev.type === 'card') {
            toastHold = now + 2600;
            audio.roar(ev.red ? 0.7 : 0.35);
            say(`${ev.red ? P.text.redCard : P.text.yellowCard} · ${ev.name}`, ev.red ? '#e5202b' : '#ffd21f');
          } else if (ev.type === 'set') {
            if (now > toastHold) say(P.text[ev.kind]);
            if (ev.kind === 'penalty') audio.roar(0.7);
          }
          else if (ev.type === 'post') {
            say(P.text.woodwork);
            audio.post();
            audio.roar(0.6);
            P.onBuzz('heavy');
          } else if (ev.type === 'save') {
            say(P.text.keeperSave);
            audio.save();
            audio.roar(0.4);
          } else if (ev.type === 'pens') {
            audio.whistle(0.3, 0.9);
            toastHold = now + 2500;
            say(P.text.shootout);
          } else if (ev.type === 'pen') {
            if (ev.scored) audio.net();
            audio.roar(ev.scored === (ev.team === 0) ? 1 : 0.4);
            if (ev.scored) say(P.text.goal);
            P.onBuzz(ev.scored ? 'goal' : 'heavy');
          } else if (ev.type === 'full') {
            audio.whistle(0.3, 0.3, 0.9);
            const [a, b] = g.pens?.marks ?? [];
            P.onFinish(g.score[0], g.score[1], { stats: g.stats, log: g.log, pens: a && b ? [count(a), count(b)] : undefined });
          }
        }
        audio.crowdAt(Math.max(0, Math.abs(g.ball.y - 52.5) - 20) / 32, dt);
        frame = capture(g);
        if (wasGoal && g.phase !== 'goal') {
          const frames = rec.cut(goalAt - REPLAY_BEFORE, goalAt + REPLAY_AFTER);
          if (frames.length > 8) {
            play = { frames, t: 0 };
            skipRef.current = false;
            setReplay(true);
            frame = frames[0];
          }
        } else rec.push(frame);
        lead += (Math.max(-5, Math.min(5, -flipOf(g) * g.ball.vy * 0.32)) - lead) * (1 - Math.exp(-3 * dt));
        shot = play ? { kind: 'replay', goalX, angle }
          : g.phase === 'goal' && g.phaseT > 1 && g.scorer != null ? { kind: 'hero', idx: g.scorer }
          : penHold > 0 && penX ? { kind: 'pen', goalX: penX, mark: g.pens?.turn === 1 }
          : { kind: 'play', lead };
      }
      const t1 = performance.now();
      world.draw(frame, animDt, shot, g.phase === 'goal' || !!play || !!(g.pens && g.pens.wait > 0 && g.pens.scored === (g.pens.turn === 0)));
      const t2 = performance.now();

      // yozuvlar: faqat o'zgarganda React'ga beriladi
      const attack = attackingButtons(g);
      const min = minuteOf(g);
      const sig = `${g.score[0]}:${g.score[1]}:${min}:${attack}:${g.pens?.marks.join('|')}`;
      if (sig !== lastHud) {
        lastHud = sig;
        setHud({ a: g.score[0], b: g.score[1], min, attack, pens: g.pens && [[...g.pens.marks[0]], [...g.pens.marks[1]]] });
      }
      const tag = tagRef.current!;
      const me = g.players[g.controlled];
      if ((shot.kind === 'play' || shot.kind === 'pen') && me) {
        const o = me.idx * STRIDE;
        const [u, v] = world.screen(frame.p[o], 2.5, frame.p[o + 1]);
        tag.style.transform = `translate(${u * window.innerWidth}px,${v * window.innerHeight}px) translate(-50%,-100%)`;
        tag.style.opacity = '1';
        const label = `${me.number} ${me.name}`;
        if (nameRef.current!.textContent !== label) nameRef.current!.textContent = label;
        const charge = g.charge?.btn === 'a' ? Math.min(1, g.charge.t / CHARGE_TIME) : 0;
        const bar = powerRef.current!;
        bar.parentElement!.style.visibility = charge > 0 ? 'visible' : 'hidden';
        bar.style.width = `${charge * 100}%`;
        bar.style.background = charge > 0.88 ? '#ff5a6a' : charge > 0.5 ? '#ffc94a' : '#3df5a0';
        const e = energyRef.current!;
        e.style.width = `${g.energy * 34}px`;
        e.style.background = g.energy > 0.35 ? '#3df5a0' : '#ff8a4d';
      } else tag.style.opacity = '0';
      if ((mapT += dt) > 0.08) {
        mapT = 0;
        drawMap(mapRef.current, frame, g.players, kits);
      }

      if (!ready) {
        ready = true;
        last = performance.now();
        propsRef.current.onReady();
        return;
      }
      n++;
      sum += raw;
      worst = Math.max(worst, raw);
      stepMs += t1 - t0;
      drawMs += t2 - t1;
      if (sum >= 1000) {
        world.adapt(sum / n, (stepMs + drawMs) / n);
        if (++seconds % 5 === 0) {
          const info = world.renderer.info.render;
          propsRef.current.onPerf({
            fps: Math.round((n * 1000) / sum), worst: Math.round(worst), step: +(stepMs / n).toFixed(1), draw: +(drawMs / n).toFixed(1),
            tier: world.quality.tier, calls: info.calls, tris: info.triangles, w: cv.width, h: cv.height, dpr: window.devicePixelRatio,
          });
        }
        n = sum = worst = stepMs = drawMs = 0;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      worldRef.current = null;
      cancelAnimationFrame(raf);
      clearTimeout(toastT);
      timers.forEach(clearTimeout);
      window.removeEventListener('resize', fit);
      document.removeEventListener('visibilitychange', hide);
      audio.dispose();
      world.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // boshqaruv: har barmoq alohida kuzatiladi
  const fingers = useRef(new Map<number, Btn | 'joy'>());
  const joyAt = useRef({ x: 0, y: 0 });

  const showJoy = (x: number, y: number, on: boolean) => {
    const j = joyRef.current!;
    j.style.opacity = on ? '1' : '0.4';
    j.style.transform = on ? `translate(${x - JOY}px,${y - JOY}px)` : '';
    j.style.left = on ? '0' : `${inset.left + 30}px`;
    j.style.top = on ? '0' : 'auto';
    j.style.bottom = on ? 'auto' : '26px';
    if (!on) knobRef.current!.style.transform = '';
  };

  const down = (e: React.PointerEvent) => {
    soundRef.current?.unlock();
    if (replay || intro) {
      skipRef.current = true;
      return;
    }
    const { clientX: x, clientY: y } = e;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (x < w * 0.45) {
      if ([...fingers.current.values()].includes('joy')) return;
      fingers.current.set(e.pointerId, 'joy');
      joyAt.current = { x, y };
      showJoy(x, y, true);
      return;
    }
    let best: Btn | null = null;
    let bestD = Infinity;
    for (const b of BTNS) {
      const c = PAD[b];
      const d = Math.hypot(x - (w - inset.right - c.right), y - (h - c.bottom)) - c.r;
      if (d < 26 && d < bestD) {
        best = b;
        bestD = d;
      }
    }
    if (!best) {
      // o'ng tomonda bo'sh joyga tegish: fint (alohida tugmasi yo'q)
      if (hud.attack && !hud.pens) pad.current.tap.d = true;
      return;
    }
    fingers.current.set(e.pointerId, best);
    pad.current.tap[best] = pad.current.held[best] = true;
    btnRefs.current[best]!.style.scale = '0.86';
    props.onBuzz('light');
  };

  const move = (e: React.PointerEvent) => {
    if (fingers.current.get(e.pointerId) !== 'joy') return;
    let dx = e.clientX - joyAt.current.x;
    let dy = e.clientY - joyAt.current.y;
    const d = Math.hypot(dx, dy);
    pad.current.run = d > JOY * 1.35; // joystik doiradan chiqarilsa: sprint
    joyRef.current!.style.borderColor = pad.current.run ? '#3df5a0' : '#ffffff55';
    if (d > JOY) {
      dx *= JOY / d;
      dy *= JOY / d;
    }
    pad.current.x = dx / JOY;
    pad.current.y = dy / JOY;
    knobRef.current!.style.transform = `translate(${dx}px,${dy}px)`;
  };

  const up = (e: React.PointerEvent) => {
    const f = fingers.current.get(e.pointerId);
    fingers.current.delete(e.pointerId);
    if (f === 'joy') {
      pad.current.x = pad.current.y = 0;
      pad.current.run = false;
      showJoy(0, 0, false);
    } else if (f) {
      pad.current.held[f] = false;
      btnRefs.current[f]!.style.scale = '1';
    }
  };

  const labels: Record<Btn, string> = hud.pens ? { a: hud.attack ? text.btnShoot : '', b: '', c: '' } : hud.attack
    ? { a: text.btnShoot, b: text.btnPass, c: text.btnLob }
    : { a: text.btnTackle, b: text.btnPress, c: text.btnSwitch };
  const controls = !replay && !goal && !intro;
  const g = gameRef.current;

  return (
    <div style={S.root} onContextMenu={(e) => e.preventDefault()}>
      <style>{CSS}</style>
      <canvas ref={canvasRef} style={S.fill} />
      <div ref={tagRef} style={S.tag}>
        <div style={S.power}>
          <div ref={powerRef} style={{ height: '100%' }} />
        </div>
        <span ref={nameRef} />
        <div ref={energyRef} style={{ height: 3, width: 34, margin: '1px auto 0', borderRadius: 2 }} />
      </div>

      <div style={{ ...S.fill, touchAction: 'none' }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div ref={joyRef} style={{ ...S.joy, left: inset.left + 30, bottom: 26, visibility: controls ? 'visible' : 'hidden' }}>
          <div ref={knobRef} style={S.knob} />
        </div>
        {BTNS.map((b) => {
          const c = PAD[b];
          return (
            <div
              key={b}
              ref={(el) => {
                btnRefs.current[b] = el;
              }}
              style={{
                ...S.btn, width: c.r * 2, height: c.r * 2, right: inset.right + c.right - c.r, bottom: c.bottom - c.r,
                borderColor: c.color, background: c.color + '2e', visibility: controls && labels[b] ? 'visible' : 'hidden',
              }}>
              <small style={{ fontSize: 10, lineHeight: '11px', color: c.color }}>{b.toUpperCase()}</small>
              <span style={{ fontSize: Math.min(11, (c.r * 2.6) / Math.max(4, labels[b].length)) }}>{labels[b]}</span>
            </div>
          );
        })}
      </div>

      <div style={{ ...S.top, left: inset.left + 10 }}>
        <button style={S.pause} aria-label={text.pause} onClick={() => setPaused(true)}>
          <i style={S.bar} />
          <i style={S.bar} />
        </button>
        <div style={S.board}>
          <b style={{ ...S.team, borderLeft: `5px solid ${kits.home.shirt}` }}>{props.teamName}</b>
          <b style={S.score}>{hud.a} - {hud.b}</b>
          <b style={{ ...S.team, borderRight: `5px solid ${kits.away.shirt}` }}>{props.opponentName}</b>
          <b style={S.clock}>{String(hud.min).padStart(2, '0')}&apos;</b>
        </div>
      </div>
      <canvas ref={mapRef} width={240} height={156} style={{ ...S.map, right: inset.right + 10, visibility: controls ? 'visible' : 'hidden' }} />

      {toast && controls && <div style={S.toast}>
          {toast.card && <i style={{ display: 'inline-block', width: 12, height: 17, borderRadius: 2, background: toast.card, marginRight: 8, verticalAlign: -3 }} />}
          {toast.text}
        </div>}
      {(hint || hud.pens) && controls && <div style={hud.pens ? { ...S.hint, bottom: 'auto', top: 84 } : S.hint}>{hud.pens ? (hud.attack ? text.penAim : text.penDive) : text.hint}</div>}
      {hud.pens && (
        <div style={{ ...S.pens, left: inset.left + 66 }}>
          {hud.pens.map((marks, team) => (
            <div key={team} style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
              <i style={{ width: 5, height: 14, background: (team ? kits.away : kits.home).shirt, marginRight: 3 }} />
              {Array.from({ length: Math.max(5, marks.length) }, (_, i) => (
                <i key={i} style={{ width: 12, height: 12, borderRadius: 6, border: '1.5px solid #ffffff99', background: marks[i] == null ? 'transparent' : marks[i] ? '#3df5a0' : '#ff5a6a' }} />
              ))}
              <b style={{ marginLeft: 4 }}>{count(marks)}</b>
            </div>
          ))}
        </div>
      )}
      {goal && (
        <div style={S.goal} className="als-pop">
          <b style={{ fontSize: 54, lineHeight: 1, color: goal.mine ? '#3df5a0' : '#ff8a5c' }}>{text.goal}</b>
          <b style={{ fontSize: 20 }}>{goal.scorer}</b>
        </div>
      )}
      {replay && <div style={S.replay}>▶ {text.replay}</div>}
      {intro && !help && (
        <div style={S.intro}>
          {([[props.teamName, props.homeFormation, 0], [props.opponentName, props.awayFormation, 1]] as const).map(([name, form, side]) => (
            <div key={side} style={{ ...S.sheet, borderTop: `5px solid ${(side ? kits.away : kits.home).shirt}` }}>
              <b style={{ fontSize: 16 }}>{name}</b> <span style={{ opacity: 0.7 }}>{form}</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1px 12px', marginTop: 5 }}>
                {(g?.players ?? []).filter((p) => p.team === side).map((p) => (
                  <span key={p.idx} style={S.cut}>{p.number} {p.name}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {help && (
        <div style={S.modal}>
          <b style={{ fontSize: 22 }}>{text.help}</b>
          <div style={{ width: 'min(78%,620px)', fontSize: 14, lineHeight: 1.45, display: 'grid', gap: 7 }}>
            {[text.helpRun, text.helpAttack, text.helpDefend, text.helpSkill].map((x) => <div key={x} style={S.line}>{x}</div>)}
          </div>
          <button
            style={{ ...S.big, background: '#3df5a0', color: '#06281a' }}
            onClick={() => {
              setHelp(false);
              props.onHelpSeen();
            }}>
            {text.gotIt}
          </button>
        </div>
      )}
      {(paused || half) && !help && g && subs && (
        <div style={S.modal}>
          <b style={{ fontSize: 14 }}>{text.subsLeft.replace('{n}', String(MAX_SUBS - g.subs))}</b>
          <div style={{ display: 'flex', gap: 14, width: '88%', height: '66%' }}>
            <div style={S.list}>
              {g.players.filter((p) => p.team === 0 && !p.off).map((p) => (
                <button key={p.idx} style={{ ...S.row, background: out === p.idx ? '#3df5a0' : '#ffffff1a', color: out === p.idx ? '#06281a' : '#fff' }} onClick={() => setOut(p.idx)}>
                  <span style={{ width: 34, opacity: 0.7 }}>{p.position}</span><span style={S.cut}>{p.name}</span><b>{p.rating}</b>
                </button>
              ))}
            </div>
            <div style={S.list}>
              {props.bench.filter((p) => !g.used.includes(p.id)).map((p) => {
                const can = out != null && g.subs < MAX_SUBS && g.players[out].isGK === (p.position === 'GK');
                return (
                  <button
                    key={p.id}
                    disabled={!can}
                    style={{ ...S.row, background: '#4d8dff33', color: '#fff', opacity: can ? 1 : 0.4 }}
                    onClick={() => {
                      if (out == null || !substitute(g, out, p)) return;
                      worldRef.current?.repaint(out, g.players[out]);
                      setOut(null);
                      refresh((n) => n + 1);
                    }}>
                    <span style={{ width: 34, opacity: 0.7 }}>{p.position}</span><span style={S.cut}>{p.name}</span><b>{p.rating}</b>
                  </button>
                );
              })}
            </div>
          </div>
          <button style={{ ...S.big, background: '#3df5a0', color: '#06281a', padding: '8px 20px' }} onClick={() => setSubs(false)}>{text.gotIt}</button>
        </div>
      )}
      {half && !paused && !subs && g && (
        <div style={S.modal}>
          <b style={{ fontSize: 22 }}>{text.half} · {g.score[0]} : {g.score[1]}</b>
          <StatsTable g={g} text={text} />
          <div style={{ display: 'flex', gap: 10 }}>
            <button style={{ ...S.big, background: '#ffffff1f', color: '#fff' }} onClick={() => setSubs(true)}>{text.subs}</button>
            <button style={{ ...S.big, background: '#3df5a0', color: '#06281a' }} onClick={() => setHalf(false)}>{text.resume}</button>
          </div>
        </div>
      )}
      {paused && !help && !subs && (
        <div style={S.modal}>
          <b style={{ fontSize: 22 }}>{text.pause}</b>
          <div style={{ display: 'flex', gap: 10 }}>
            <button style={{ ...S.big, background: '#ffffff1f', color: '#fff' }} onClick={() => setSubs(true)}>{text.subs}</button>
            <button style={{ ...S.big, background: '#ffffff1f', color: '#fff' }} onClick={() => setHelp(true)}>{text.help}</button>
          </div>
          <button style={{ ...S.big, background: '#3df5a0', color: '#06281a' }} onClick={() => setPaused(false)}>{text.resume}</button>
          <button
            style={{ ...S.big, background: '#ffffff1f', color: '#fff' }}
            onClick={() => {
              setSound(!sound);
              soundRef.current?.set(!sound);
              props.onSound(!sound);
            }}>
            {text.sound}: {sound ? text.on : text.off}
          </button>
          <button style={{ ...S.big, background: '#ff5a6a', color: '#fff' }} onClick={() => props.onQuit()}>{text.quit}</button>
        </div>
      )}
    </div>
  );
}

function StatsTable({ g, text }: { g: Pick<GameState, 'stats'>; text: Match3DText }) {
  const [a, b] = g.stats;
  const all = a.ball + b.ball || 1;
  const pa = Math.round((100 * a.ball) / all);
  const rows: [string, string | number, string | number][] = [
    [text.shotsN, a.shots, b.shots], [text.onTarget, a.onTarget, b.onTarget], [text.possessionN, `${pa}%`, `${100 - pa}%`],
    [text.cornersN, a.corners, b.corners], [text.foulsN, a.fouls, b.fouls], [text.offsidesN, a.offsides, b.offsides],
  ];
  return (
    <div style={{ width: 'min(70%,440px)', display: 'grid', gridTemplateColumns: '1fr 2fr 1fr', gap: '3px 10px', textAlign: 'center', fontSize: 14 }}>
      {rows.flatMap(([k, x, y]) => [<b key={k + 1}>{x}</b>, <span key={k} style={{ opacity: 0.75 }}>{k}</span>, <b key={k + 2}>{y}</b>])}
    </div>
  );
}

function drawMap(cv: HTMLCanvasElement | null, f: Frame, players: { team: 0 | 1 }[], kits: Kits) {
  const c = cv?.getContext('2d');
  if (!cv || !c) return;
  const w = cv.width;
  const h = cv.height;
  const X = (x: number) => (x / 105 + 0.5) * (w - 8) + 4;
  const Y = (z: number) => (z / 68 + 0.5) * (h - 8) + 4;
  c.clearRect(0, 0, w, h);
  c.fillStyle = 'rgba(8,20,16,.88)';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(255,255,255,.5)';
  c.lineWidth = 2;
  c.strokeRect(3, 3, w - 6, h - 6);
  c.beginPath();
  c.moveTo(w / 2, 3);
  c.lineTo(w / 2, h - 3);
  c.stroke();
  players.forEach((p, i) => {
    c.fillStyle = (p.team === 0 ? kits.home : kits.away).shirt;
    c.beginPath();
    c.arc(X(f.p[i * STRIDE]), Y(f.p[i * STRIDE + 1]), i === f.controlled ? 7 : 5, 0, 7);
    c.fill();
    c.lineWidth = i === f.controlled ? 3 : 1;
    c.strokeStyle = i === f.controlled ? '#3df5a0' : '#ffffffb0';
    c.stroke();
  });
  c.fillStyle = '#fff';
  c.beginPath();
  c.arc(X(f.ball[0]), Y(f.ball[2]), 4, 0, 7);
  c.fill();
}

const CSS = `
html,body{margin:0;height:100%;overflow:hidden;background:#070b18;overscroll-behavior:none}
*{box-sizing:border-box;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
button{font:inherit;border:0;cursor:pointer}
@keyframes alsPop{0%{transform:translate(-50%,0) scale(.3)}60%{transform:translate(-50%,0) scale(1.12)}100%{transform:translate(-50%,0) scale(1)}}
.als-pop{animation:alsPop .35s ease-out both}
`;

const S: Record<string, React.CSSProperties> = {
  root: { position: 'fixed', inset: 0, overflow: 'hidden', background: '#070b18', color: '#fff', fontFamily: 'system-ui, Roboto, sans-serif' },
  fill: { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' },
  tag: { position: 'absolute', left: 0, top: 0, opacity: 0, pointerEvents: 'none', textAlign: 'center', fontSize: 11, fontWeight: 800, whiteSpace: 'nowrap', textShadow: '0 1px 3px #000', willChange: 'transform' },
  power: { width: 56, height: 6, margin: '0 auto 2px', borderRadius: 3, background: '#000a', border: '1px solid #fffc', overflow: 'hidden', visibility: 'hidden' },
  joy: { position: 'absolute', width: JOY * 2, height: JOY * 2, borderRadius: '50%', border: '2px solid #ffffff55', background: '#ffffff12', opacity: 0.4, pointerEvents: 'none' },
  knob: { position: 'absolute', left: JOY - 24, top: JOY - 24, width: 44, height: 44, borderRadius: '50%', background: '#ffffffb0' },
  btn: { position: 'absolute', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', border: '2px solid', fontWeight: 800, pointerEvents: 'none', textShadow: '0 1px 3px #000', transition: 'scale .08s' },
  top: { position: 'absolute', top: 8, display: 'flex', gap: 8, alignItems: 'center' },
  pause: { width: 36, height: 30, borderRadius: 6, background: '#0b1020cc', display: 'flex', gap: 4, alignItems: 'center', justifyContent: 'center' },
  bar: { width: 4, height: 13, background: '#fff', borderRadius: 1 },
  board: { display: 'flex', height: 30, alignItems: 'stretch', borderRadius: 6, overflow: 'hidden', background: '#0b1020cc', fontSize: 12, lineHeight: '30px', pointerEvents: 'none' },
  team: { padding: '0 9px', maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  score: { padding: '0 10px', background: '#fff', color: '#0b1020', fontSize: 16 },
  clock: { padding: '0 9px', color: '#3df5a0', background: '#00000040' },
  map: { position: 'absolute', top: 8, width: 96, height: 62, borderRadius: 5, pointerEvents: 'none' },
  toast: { position: 'absolute', top: 48, left: '50%', transform: 'translateX(-50%)', padding: '5px 16px', borderRadius: 14, background: '#000a', fontWeight: 800, fontSize: 15, pointerEvents: 'none' },
  pens: { position: 'absolute', top: 50, display: 'grid', gap: 5, padding: '7px 10px', borderRadius: 8, background: '#0b1224d9', fontSize: 13 },
  hint: { position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)', width: '40%', textAlign: 'center', fontSize: 11, fontWeight: 600, padding: '4px 10px', borderRadius: 10, background: '#0009', pointerEvents: 'none' },
  goal: { position: 'absolute', top: 52, left: '50%', transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, textShadow: '0 3px 12px #000', pointerEvents: 'none' },
  replay: { position: 'absolute', bottom: 14, right: 18, padding: '7px 14px', borderRadius: 6, background: '#0b1020cc', fontWeight: 800, fontSize: 13, pointerEvents: 'none' },
  modal: { position: 'absolute', inset: 0, background: '#0b1020d8', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', justifyContent: 'center' },
  intro: { position: 'absolute', left: 0, right: 0, bottom: 16, display: 'flex', gap: 14, justifyContent: 'center', pointerEvents: 'none' },
  sheet: { width: 'min(40%,320px)', background: '#0b1020dd', borderRadius: 10, padding: '8px 14px', fontSize: 12.5 },
  cut: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, textAlign: 'left' },
  line: { background: '#ffffff14', borderRadius: 10, padding: '7px 14px' },
  list: { flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, touchAction: 'pan-y' },
  row: { display: 'flex', gap: 8, alignItems: 'center', padding: '7px 12px', borderRadius: 8, fontSize: 14, flexShrink: 0 },
  big: { minWidth: 240, padding: '12px 20px', borderRadius: 12, fontWeight: 800, fontSize: 16 },
};
