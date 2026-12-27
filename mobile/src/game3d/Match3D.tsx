'use dom';
'use no memo';
// O'yinning 3D ekrani. WebView ichida ishlaydi: dvigatel, grafika (WebGL) va tugmalar bitta joyda,
// shuning uchun har kadrda React Native'ga hech narsa uzatilmaydi. Menyu va natija ekrani native'da qoladi.
import { useEffect, useRef, useState } from 'react';

import type { Player } from '@/api/types';
import { attackingButtons, CHARGE_TIME, createGame, type GameState, type Input, minuteOf, step } from '@/game/engine';

import { capture, type Frame, Recorder, STRIDE } from './frame';
import { Sound } from './sound';
import { type Shot, World } from './world';

export type Match3DText = Record<
  'kickoff' | 'half' | 'corner' | 'throwIn' | 'goalKick' | 'freeKick' | 'penalty' | 'offside' | 'yellowCard' | 'redCard' | 'resumed' | 'sound' | 'on' | 'off' | 'woodwork' | 'keeperSave' | 'goal' | 'replay' | 'hint' | 'pause' | 'resume' | 'quit' |
  'btnShoot' | 'btnPass' | 'btnLob' | 'btnTackle' | 'btnPress' | 'btnSwitch',
  string
>;
export type Perf = { fps: number; worst: number; step: number; draw: number; tier: number; calls: number; tris: number; w: number; h: number; dpr: number };

type Props = {
  home: Player[];
  homeFormation: string;
  away: Player[];
  awayFormation: string;
  teamName: string;
  opponentName: string;
  text: Match3DText;
  inset: { left: number; right: number; top: number };
  /** Saqlangan o'yin (GameState JSON) yoki null. */
  saved: string | null;
  sound: boolean;
  /** Har oshganda o'yin pauzaga o'tadi (Android "orqaga" tugmasi). */
  pauseSignal: number;
  onReady: () => Promise<void>;
  onFail: (reason: string) => Promise<void>;
  onFinish: (goalsFor: number, goalsAgainst: number) => Promise<void>;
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
const PAD: Record<Btn, { r: number; right: number; bottom: number; color: string }> = {
  a: { r: 36, right: 62, bottom: 58, color: '#ff4d5e' },
  b: { r: 30, right: 142, bottom: 44, color: '#4d8dff' },
  c: { r: 28, right: 52, bottom: 134, color: '#ffc94a' },
};
const JOY = 50;
const REPLAY_BEFORE = 3.4;
const REPLAY_AFTER = 0.9;
const REPLAY_SPEED = 0.6;

export default function Match3D(props: Props) {
  const { text, inset } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const tagRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLSpanElement>(null);
  const powerRef = useRef<HTMLDivElement>(null);
  const joyRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Partial<Record<Btn, HTMLDivElement | null>>>({});
  const pad = useRef({ x: 0, y: 0, tap: { a: false, b: false, c: false }, held: { a: false, b: false, c: false } });
  const pausedRef = useRef(false);
  const skipRef = useRef(false);
  const soundRef = useRef<Sound | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const [hud, setHud] = useState({ a: 0, b: 0, min: 0, attack: true });
  const [toast, setToast] = useState<{ text: string; card?: string } | null>(null);
  const [sound, setSound] = useState(props.sound);
  const [goal, setGoal] = useState<{ scorer: string; mine: boolean } | null>(null);
  const [replay, setReplay] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hint, setHint] = useState(true);
  pausedRef.current = paused;
  const [signal, setSignal] = useState(props.pauseSignal);
  if (signal !== props.pauseSignal) {
    setSignal(props.pauseSignal);
    setPaused(true);
  }

  // o'yin sikli
  useEffect(() => {
    const cv = canvasRef.current!;
    const p0 = propsRef.current;
    let g = createGame(p0.home, p0.homeFormation, p0.away, p0.awayFormation);
    if (p0.saved) {
      try {
        const old = JSON.parse(p0.saved) as GameState;
        if (old.players.length === g.players.length && !old.finished && old.players.every((p) => Number.isFinite(p.x + p.y + p.vx + p.vy))) g = old;
      } catch {
        // buzilgan yozuv: o'yin boshidan boshlanadi
      }
    }
    const resumed = g.clock > 0;
    let world: World;
    try {
      world = new World(cv, g.players);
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
    say(resumed ? p0.text.resumed : p0.text.kickoff);
    if (resumed) setPaused(true);
    else audio.whistle(0.5);
    timers.push(setTimeout(() => setHint(false), 7000));

    const rec = new Recorder();
    let goalAt = 0;
    let goalX = 0;
    let play: { frames: Frame[]; t: number } | null = null;
    let last = performance.now();
    let raf = 0;
    let ready = false;
    let lastHud = '';
    let mapT = 0;
    let lead = 0;
    let saveT = 0;
    let toastHold = 0;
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

      if (play) {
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
        shot = { kind: 'replay', goalX };
      } else {
        const q = pad.current;
        const input: Input = { jx: q.y, jy: -q.x, a: q.tap.a || q.held.a, b: q.tap.b || q.held.b, c: q.tap.c || q.held.c };
        q.tap.a = q.tap.b = q.tap.c = false;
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
            goalX = Math.sign(-g.ball.y + 52.5) * 52.5;
            timers.push(
              setTimeout(() => setGoal({ scorer: ev.scorer, mine: ev.team === 0 }), 700),
              setTimeout(() => setGoal(null), 4000),
            );
            P.onBuzz('goal');
          } else if (ev.type === 'half') {
            say(P.text.half);
            audio.whistle(0.4, 0.8);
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
          } else if (ev.type === 'full') {
            audio.whistle(0.3, 0.3, 0.9);
            P.onFinish(g.score[0], g.score[1]);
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
        lead += (Math.max(-5, Math.min(5, -g.ball.vy * 0.32)) - lead) * (1 - Math.exp(-3 * dt));
        shot = play ? { kind: 'replay', goalX }
          : g.phase === 'goal' && g.phaseT > 1 && g.scorer != null ? { kind: 'hero', idx: g.scorer }
          : { kind: 'play', lead };
      }
      const t1 = performance.now();
      world.draw(frame, animDt, shot, g.phase === 'goal' || !!play);
      const t2 = performance.now();

      // yozuvlar: faqat o'zgarganda React'ga beriladi
      const attack = attackingButtons(g);
      const min = minuteOf(g);
      const sig = `${g.score[0]}:${g.score[1]}:${min}:${attack}`;
      if (sig !== lastHud) {
        lastHud = sig;
        setHud({ a: g.score[0], b: g.score[1], min, attack });
      }
      const tag = tagRef.current!;
      const me = g.players[g.controlled];
      if (shot.kind === 'play' && me) {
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
      } else tag.style.opacity = '0';
      if ((mapT += dt) > 0.08) {
        mapT = 0;
        drawMap(mapRef.current, frame, g.players);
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
            tier: world.quality, calls: info.calls, tris: info.triangles, w: cv.width, h: cv.height, dpr: window.devicePixelRatio,
          });
        }
        n = sum = worst = stepMs = drawMs = 0;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(toastT);
      timers.forEach(clearTimeout);
      window.removeEventListener('resize', fit);
      document.removeEventListener('visibilitychange', hide);
      audio.dispose();
      world.dispose();
    };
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
    if (replay) {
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
    if (!best) return;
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
      showJoy(0, 0, false);
    } else if (f) {
      pad.current.held[f] = false;
      btnRefs.current[f]!.style.scale = '1';
    }
  };

  const labels: Record<Btn, string> = hud.attack
    ? { a: text.btnShoot, b: text.btnPass, c: text.btnLob }
    : { a: text.btnTackle, b: text.btnPress, c: text.btnSwitch };
  const controls = !replay && !goal;

  return (
    <div style={S.root} onContextMenu={(e) => e.preventDefault()}>
      <style>{CSS}</style>
      <canvas ref={canvasRef} style={S.fill} />
      <div ref={tagRef} style={S.tag}>
        <div style={S.power}>
          <div ref={powerRef} style={{ height: '100%' }} />
        </div>
        <span ref={nameRef} />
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
                borderColor: c.color, background: c.color + '2e', visibility: controls ? 'visible' : 'hidden',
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
          <b style={{ ...S.team, borderLeft: '4px solid #1f5fe0' }}>{props.teamName}</b>
          <b style={S.score}>{hud.a} - {hud.b}</b>
          <b style={{ ...S.team, borderRight: '4px solid #f2612b' }}>{props.opponentName}</b>
          <b style={S.clock}>{String(hud.min).padStart(2, '0')}&apos;</b>
        </div>
      </div>
      <canvas ref={mapRef} width={240} height={156} style={{ ...S.map, right: inset.right + 10, visibility: controls ? 'visible' : 'hidden' }} />

      {toast && controls && <div style={S.toast}>
          {toast.card && <i style={{ display: 'inline-block', width: 12, height: 17, borderRadius: 2, background: toast.card, marginRight: 8, verticalAlign: -3 }} />}
          {toast.text}
        </div>}
      {hint && controls && <div style={S.hint}>{text.hint}</div>}
      {goal && (
        <div style={S.goal} className="als-pop">
          <b style={{ fontSize: 54, lineHeight: 1, color: goal.mine ? '#3df5a0' : '#ff8a5c' }}>{text.goal}</b>
          <b style={{ fontSize: 20 }}>{goal.scorer}</b>
        </div>
      )}
      {replay && <div style={S.replay}>▶ {text.replay}</div>}
      {paused && (
        <div style={S.modal}>
          <b style={{ fontSize: 26 }}>{text.pause}</b>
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

function drawMap(cv: HTMLCanvasElement | null, f: Frame, players: { team: 0 | 1 }[]) {
  const c = cv?.getContext('2d');
  if (!cv || !c) return;
  const w = cv.width;
  const h = cv.height;
  const X = (x: number) => (x / 105 + 0.5) * (w - 8) + 4;
  const Y = (z: number) => (z / 68 + 0.5) * (h - 8) + 4;
  c.clearRect(0, 0, w, h);
  c.fillStyle = 'rgba(8,20,16,.6)';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(255,255,255,.5)';
  c.lineWidth = 2;
  c.strokeRect(3, 3, w - 6, h - 6);
  c.beginPath();
  c.moveTo(w / 2, 3);
  c.lineTo(w / 2, h - 3);
  c.stroke();
  players.forEach((p, i) => {
    c.fillStyle = p.team === 0 ? '#5b9bff' : '#ff8a4d';
    c.beginPath();
    c.arc(X(f.p[i * STRIDE]), Y(f.p[i * STRIDE + 1]), i === f.controlled ? 7 : 5, 0, 7);
    c.fill();
    if (i === f.controlled) {
      c.strokeStyle = '#fff';
      c.stroke();
    }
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
  map: { position: 'absolute', top: 8, width: 96, height: 62, borderRadius: 5, opacity: 0.85, pointerEvents: 'none' },
  toast: { position: 'absolute', top: 48, left: '50%', transform: 'translateX(-50%)', padding: '5px 16px', borderRadius: 14, background: '#000a', fontWeight: 800, fontSize: 15, pointerEvents: 'none' },
  hint: { position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)', width: '40%', textAlign: 'center', fontSize: 11, fontWeight: 600, padding: '4px 10px', borderRadius: 10, background: '#0009', pointerEvents: 'none' },
  goal: { position: 'absolute', top: 52, left: '50%', transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, textShadow: '0 3px 12px #000', pointerEvents: 'none' },
  replay: { position: 'absolute', bottom: 14, right: 18, padding: '7px 14px', borderRadius: 6, background: '#0b1020cc', fontWeight: 800, fontSize: 13, pointerEvents: 'none' },
  modal: { position: 'absolute', inset: 0, background: '#0b1020d8', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', justifyContent: 'center' },
  big: { minWidth: 240, padding: '12px 20px', borderRadius: 12, fontWeight: 800, fontSize: 16 },
};
