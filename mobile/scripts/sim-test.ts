// Dvigatelni UI'siz sinash (11x11): node --import ./scripts/node-hooks.mjs scripts/sim-test.ts [N] [mech|even|strong|bot|hard]
// Rejimlar bir-biriga bog'liq emas: tezroq bo'lishi uchun parallel ishga tushirish mumkin.
// 1) mexanika testlari, 2) N ta AI-AI va N ta "bot foydalanuvchi" o'yini. Urug' (seed) qat'iy: natija takrorlanadi.
import {
  createGame, dist, type GameState, type Input, MATCH_SECONDS, pensWinner, setRandom, solveGround, step, substitute, W,
} from '../src/game/engine';
import { Quality } from '../src/game3d/quality';
import { groundPass, lob, shoot } from '../src/game/actions';
import { FORMATIONS, STAT_KEYS } from '../src/shared/rules';

function seed(a: number) {
  setRandom(() => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
}

function team(rating: number, formation: string) {
  return FORMATIONS[formation].map((slot, i) => {
    const s = rating;
    return {
      id: i + rating * 100, name: `P${i}`, position: slot.pos, nation: '', club: '', source_rating: s, base_rating: s,
      rating: s, level: 0, max_level: 10, is_maxed: false, star: false, card: 'red' as const,
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, s])) as Record<(typeof STAT_KEYS)[number], number>,
      is_legend: false, fame: null, price: 0, photo_url: null,
    };
  });
}

let fails = 0;
function check(name: string, ok: boolean, info = '') {
  if (!ok) fails++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${info ? ` (${info})` : ''}`);
}

const DT = 1 / 120;
const idle: Input = { jx: 0, jy: 0 };
const run = (g: GameState, s: number, input: Input | ((g: GameState) => Input) = idle, until?: () => boolean) => {
  for (let t = 0; t < s; t += DT) {
    step(g, DT, typeof input === 'function' ? input(g) : input);
    if (until?.()) return t;
  }
  return s;
};
/** Faqat bitta futbolchimiz to'p bilan, qolganlar uzoqda. */
function lab(x: number, y: number, rating = 80) {
  const g = createGame(team(rating, '4-3-3'), '4-3-3', team(66, '4-3-3'), '4-3-3');
  g.pausedFor = 0;
  const me = g.players[10];
  for (const p of g.players) if (p !== me && !p.isGK) Object.assign(p, { x: p.team ? 2 : 66, y: 100, stunT: 60 });
  Object.assign(g.players[12], { y: 1 }); // burchakdagi himoyachi: sheriklar ofsaydda qolmaydi
  Object.assign(me, { x, y, vx: 0, vy: 0, hx: 0, hy: -1 });
  g.ball.owner = me.idx;
  g.ball.x = x;
  g.ball.y = y - 0.6;
  g.controlled = me.idx;
  return { g, me };
}

const only = process.argv[3];
const want = (m: string) => !only || only === m;

// ------------------------------------------------ mexanika
if (want('mech')) mechanics();
function mechanics() {
{
  seed(1);
  const { g, me } = lab(34, 80);
  run(g, 1.2, { jx: 0, jy: -1 });
  const v = Math.hypot(me.vx, me.vy);
  check('joystick: tez tezlanish', v > 6, `${v.toFixed(1)} m/s`);
  let maxGap = 0;
  let jump = 0;
  let px = g.ball.x;
  let py = g.ball.y;
  run(g, 0.8, (s) => {
    maxGap = Math.max(maxGap, dist(me.x, me.y, s.ball.x, s.ball.y));
    jump = Math.max(jump, dist(px, py, s.ball.x, s.ball.y));
    px = s.ball.x;
    py = s.ball.y;
    return { jx: 1, jy: 0 };
  });
  check("burilish: to'p oyoqda qoladi va sakramaydi", g.ball.owner === me.idx && maxGap < 1.9 && jump < 0.2, `gap ${maxGap.toFixed(2)}, qadam ${jump.toFixed(2)}`);
}
{
  const speeds: number[] = [];
  for (const hold of [0.08, 0.6]) {
    seed(2);
    const { g } = lab(34, 20);
    run(g, hold, { jx: 0, jy: -1, a: true });
    run(g, 0.05, { jx: 0, jy: -1 });
    speeds.push(Math.hypot(g.ball.vx, g.ball.vy));
  }
  check("zarba: ushlab turilsa kuchliroq", speeds[1] > speeds[0] + 4, speeds.map((v) => v.toFixed(1)).join(' < '));
}
{
  let goals = 0;
  let saves = 0;
  let over = 0;
  const N = 300;
  for (let i = 0; i < N; i++) {
    seed(100 + i);
    const { g, me } = lab(34 + (i % 3) * 5 - 5, 17);
    shoot(g, me, 0.55);
    run(g, 2, idle, () => g.phase !== 'play' || g.ball.owner != null);
    if (g.score[0]) goals++;
    if (g.events.some((e) => e.type === 'save')) saves++;
    seed(100 + i);
    const o = lab(34, 20);
    shoot(o.g, o.me, 1);
    run(o.g, 2, idle, () => o.g.phase !== 'play' || o.g.ball.owner != null);
    if (!o.g.score[0]) over++;
  }
  check("17 m dan zarba: gol ham, seyv ham bo'ladi", goals > N * 0.2 && goals < N * 0.65 && saves > N * 0.15, `gol ${goals}/${N}, seyv ${saves}/${N}`);
  check("haddan tashqari kuch: ko'pi o'tmaydi", over > N * 0.6, `${over}/${N}`);
}
{
  seed(3);
  const { g, me } = lab(34, 70);
  const m = g.players[8];
  Object.assign(m, { x: 30, y: 52, stunT: 0, vx: 0, vy: 0 });
  groundPass(g, me, 'pass', { x: -0.2, y: -1 });
  const t = run(g, 4, idle, () => g.ball.owner === m.idx);
  check('past pas sherikka yetadi', g.ball.owner === m.idx && Math.abs(t - solveGround(18, 6.5).t) < 0.8, `${t.toFixed(2)} s`);
}
{
  seed(4);
  const { g, me } = lab(34, 80);
  const m = g.players[9];
  Object.assign(m, { x: 20, y: 48, stunT: 0 });
  check('oshirma pas: sherik topiladi', lob(g, me, { x: -0.35, y: -1 }));
  let maxZ = 0;
  run(g, 4, () => {
    maxZ = Math.max(maxZ, g.ball.z);
    return idle;
  }, () => g.ball.owner != null);
  check('oshirma pas: baland uchadi va qabul qilinadi', maxZ > 2.5 && g.ball.owner === m.idx, `max z ${maxZ.toFixed(1)} m`);
}
{
  seed(5);
  const { g, me } = lab(34, 40);
  const m = g.players[9];
  Object.assign(m, { x: 34, y: 18, stunT: 0 });
  Object.assign(g.players[15], { x: 2, y: 8 }); // ofsayd bo'lmasin
  groundPass(g, me, 'pass', { x: 0, y: -1 });
  run(g, 0.1, { jx: 0, jy: -1, a: true });
  run(g, 3, { jx: 0, jy: -1 }, () => g.ball.shot || g.phase !== 'play');
  check('birinchi tegishda zarba (bufer)', g.ball.shot && g.ball.lastKicker === m.idx);
}
{
  seed(6);
  const { g, me } = lab(66, 50);
  g.ball.owner = null;
  g.ball.vx = 9;
  me.kickCooldown = 9;
  run(g, 1, idle, () => g.phase === 'set');
  check('aut beriladi', g.set?.kind === 'throwIn' && g.set.team === 1);
}
{
  // penalti: qoidabuzarlik jarima maydonida, 60-90% gol
  let goals = 0;
  let pens = 0;
  const N = 200;
  for (let i = 0; i < N; i++) {
    seed(700 + i);
    const { g } = lab(34, 14, 78);
    g.auto = true;
    const d = g.players.find((p) => p.team === 1 && !p.isGK)!;
    g.foul = { by: d.idx, x: 34, y: 13, card: 0 };
    step(g, DT, idle);
    if (g.set?.kind === 'penalty') pens++;
    run(g, 9, idle, () => g.phase === 'goal' || (g.phase === 'play' && !g.ball.shot && g.ball.age > 0.8));
    if (g.score[0]) goals++;
  }
  check('penalti beriladi va hayotiy foizda kiradi', pens === N && goals > N * 0.6 && goals < N * 0.92, `gol ${goals}/${N}`);
}
{
  // foydalanuvchi penaltini A bilan tepadi
  seed(8);
  const { g } = lab(34, 14, 85);
  const d = g.players.find((p) => p.team === 1 && !p.isGK)!;
  g.foul = { by: d.idx, x: 34, y: 13, card: 2 };
  step(g, DT, idle);
  const red = g.events.some((e) => e.type === 'card' && e.red);
  run(g, 4.5, idle);
  const waits = g.phase === 'set' && g.set?.ready === true;
  run(g, 0.4, { jx: 0, jy: 0, a: true });
  run(g, 0.05, idle);
  check('foydalanuvchi penaltisi: kutadi, A bilan tepiladi', waits && g.ball.shot);
  check("qizil kartochka: futbolchi maydondan chiqadi", red && d.off && d.x < -100);
}
{
  seed(9);
  const { g, me } = lab(34, 40);
  const m = g.players[9];
  Object.assign(m, { x: 34, y: 18, stunT: 0 });
  for (const p of g.players) if (p.team === 1 && !p.isGK) Object.assign(p, { x: 4, y: 34, stunT: 9 });
  groundPass(g, me, 'pass', { x: 0, y: -1 });
  run(g, 3, idle, () => g.phase === 'set');
  check('ofsayd chalinadi', g.events.some((e) => e.type === 'offside') && g.set?.team === 1);
}

{
  const { g } = lab(34, 60);
  const sub = { ...team(90, '4-3-3')[5], id: 555, name: 'Ali Zaxira' };
  let n = 0;
  for (let i = 0; i < 7; i++) if (substitute(g, 5, sub)) n++;
  check("almashtirish: 5 tadan oshmaydi, yangi odam o'rniga kiradi", n === 5 && g.players[5].name === 'Zaxira' && g.players[5].rating === 90);
}
{
  const speeds = [false, true].map((sprint) => {
    seed(12);
    const { g, me } = lab(34, 90);
    run(g, 1.5, () => ({ jx: 0, jy: -1, run: sprint }));
    return Math.hypot(me.vx, me.vy);
  });
  check('sprint tezroq', speeds[1] > speeds[0] * 1.08, speeds.map((v) => v.toFixed(1)).join(' < '));
}
{
  // 5 daqiqalik o'yin haqiqatan 5 daqiqa davom etadi, natija saqlab-tiklansa ham o'yin davom etadi
  seed(13);
  let g = createGame(team(70, '4-3-3'), '4-3-3', team(70, '4-4-2'), '4-4-2', true, { minutes: 5 });
  run(g, 60);
  g = JSON.parse(JSON.stringify(g));
  const t = run(g, 900, idle, () => g.finished) + 60;
  check("o'yin uzunligi va saqlab-tiklash", g.finished && t > 300 && t < 480, `${t.toFixed(0)} s`);
}
}

// ------------------------------------------------ to'liq o'yinlar
type Tally = { goals: [number, number]; shots: number; saves: number; posts: number; corners: number; outs: number; kicks: number; passOk: number; passAll: number; tackles: number; fouls: number; pens: number; cards: number; offs: number; poss: [number, number]; ms: number; steps: number };

function play(auto: boolean, r0: number, r1: number, s: number): Tally {
  seed(s);
  const forms = Object.keys(FORMATIONS);
  const hf = forms[s % forms.length];
  const af = forms[(s + 1) % forms.length];
  const g = createGame(team(r0, hf), hf, team(r1, af), af, auto);
  if (g.players.length !== 22) throw new Error('expected 22 players');
  const t: Tally = { goals: [0, 0], shots: 0, saves: 0, posts: 0, corners: 0, outs: 0, kicks: 0, passOk: 0, passAll: 0, tackles: 0, fouls: 0, pens: 0, cards: 0, offs: 0, poss: [0, 0], ms: 0, steps: 0 };
  let wasShot = false;
  let recv: number | null = null;
  let hold = 0;
  let last: number | null = null;
  const t0 = performance.now();
  while (!g.finished) {
    if (++t.steps > MATCH_SECONDS * 120 * 3) throw new Error("o'yin tugamadi");
    let input: Input = idle;
    if (!auto) {
      // oddiy odamga o'xshash bot: olib yuradi, yaqinda ushlab zarba beradi, siqilsa pas beradi
      const me = g.players[g.controlled];
      const has = g.ball.owner === me.idx;
      const tx = has ? W / 2 - me.x : g.ball.x - me.x;
      const ty = has ? -2 - me.y : g.ball.y - me.y;
      const d = Math.hypot(tx, ty) || 1;
      const press = has && g.players.some((o) => o.team === 1 && dist(o.x, o.y, me.x, me.y) < 2.5);
      const wantShot = has && dist(me.x, me.y, W / 2, 0) < 21;
      hold = wantShot ? hold + DT : 0;
      const beat = t.steps % 60;
      input = { jx: tx / d, jy: ty / d, a: wantShot && hold < 0.4, b: has ? press && !wantShot && beat < 10 : true };
    }
    step(g, DT, input);
    if (g.ball.shot && !wasShot) t.shots++;
    wasShot = g.ball.shot;
    if (g.receiver != null && recv == null) t.passAll++;
    if (recv != null && g.receiver == null && g.ball.owner != null && g.players[g.ball.owner].team === g.players[recv].team) t.passOk++;
    recv = g.receiver;
    if (g.ball.owner != null) {
      const o = g.players[g.ball.owner];
      t.poss[o.team]++;
      if (last != null && last !== o.team) t.tackles++;
      last = o.team;
    }
    for (const p of g.players) if (!Number.isFinite(p.x + p.y + p.vx + p.vy + g.ball.x + g.ball.z)) throw new Error('NaN');
    for (const e of g.events.splice(0)) {
      if (e.type === 'save') t.saves++;
      if (e.type === 'post') t.posts++;
      if (e.type === 'kick') t.kicks++;
      if (e.type === 'foul') t.fouls++;
      if (e.type === 'card') t.cards++;
      if (e.type === 'offside') t.offs++;
      if (e.type === 'set' && e.kind === 'penalty') t.pens++;
      if (e.type === 'set') e.kind === 'corner' ? t.corners++ : t.outs++;
    }
  }
  t.ms = performance.now() - t0;
  t.goals = g.score;
  return t;
}

const N = Number(process.argv[2] ?? 20);
const S0 = Number(process.argv[4] ?? 0); // urug' siljishi: katta tanlovni parallel bo'laklarga bo'lish uchun
const report = (name: string, auto: boolean, r0: number, r1: number) => {
  const all = Array.from({ length: N }, (_, i) => play(auto, r0, r1, S0 + i + 1));
  const avg = (f: (t: Tally) => number) => all.reduce((s, t) => s + f(t), 0) / N;
  const g0 = avg((t) => t.goals[0]);
  const g1 = avg((t) => t.goals[1]);
  console.log(
    `${name}: gol ${g0.toFixed(2)}-${g1.toFixed(2)} | zarba ${avg((t) => t.shots).toFixed(1)} seyv ${avg((t) => t.saves).toFixed(1)} ustun ${avg((t) => t.posts).toFixed(1)} burchak ${avg((t) => t.corners).toFixed(1)} aut/d.zarbasi ${avg((t) => t.outs).toFixed(1)} | pas ${avg((t) => t.passAll).toFixed(0)} aniq ${((100 * avg((t) => t.passOk)) / avg((t) => t.passAll)).toFixed(0)}% | to'p almashishi ${avg((t) => t.tackles).toFixed(0)} | egalik ${((100 * avg((t) => t.poss[0])) / avg((t) => t.poss[0] + t.poss[1])).toFixed(0)}% | ${(all.reduce((s, t) => s + t.ms, 0) / all.reduce((s, t) => s + t.steps, 0)).toFixed(4)} ms/qadam`,
  );
  console.log(`    jarima ${avg((t) => t.fouls).toFixed(2)} penalti ${avg((t) => t.pens).toFixed(2)} kartochka ${avg((t) => t.cards).toFixed(2)} ofsayd ${avg((t) => t.offs).toFixed(2)}`);
  console.log('   ', all.slice(0, 14).map((t) => t.goals.join(':')).join('  '));
  return { g0, g1, pass: avg((t) => t.passOk) / avg((t) => t.passAll) };
};
/** Kubok: 90 daqiqa durang tugagan, seriya o'ynaladi. mode: foydalanuvchi qanday o'ynaydi. */
function shootout(n: number, auto: boolean, mode: 'idle' | 'left' | 'guess') {
  seed(500 + n);
  const g = createGame(team(75, '4-3-3'), '4-3-3', team(75, '4-3-3'), '4-3-3', auto, { cup: true });
  g.half = 2;
  g.time = MATCH_SECONDS;
  g.pausedFor = 0;
  let t = 0;
  let hold = 0;
  while (!g.finished && t < 400) {
    const ready = !!g.set?.ready && g.controlled === g.set.taker;
    hold = ready ? hold + 0.0125 : 0;
    const side = (g.pens?.marks[1].length ?? 0) % 2 ? 1 : -1;
    const dive = g.pens?.turn === 1 && mode !== 'idle' ? (mode === 'left' ? -1 : side) : 0;
    step(g, 0.0125, { jx: ready ? side * 0.7 : dive, jy: ready ? -0.7 : 0, a: ready && hold < 0.4, b: false, c: false });
    g.events.length = 0;
    t += 0.0125;
  }
  return g;
}
if (want('mech')) {
  const rate = (gs: GameState[], k: 0 | 1) => {
    const all = gs.flatMap((g) => g.pens!.marks[k]);
    return all.reduce((a, b) => a + b, 0) / all.length;
  };
  let lazy = 1; // darvozabon joyida tursa raqib shuncha foiz kiritadi
  for (const [name, auto, mode] of [['AI', true, 'idle'], ['foydalanuvchi, darvozabon qimirlamaydi', false, 'idle'], ['foydalanuvchi sakraydi', false, 'guess']] as const) {
    const gs = Array.from({ length: 150 }, (_, i) => shootout(i, auto, mode));
    console.log(`  seriya (${name}): biz ${(100 * rate(gs, 0)).toFixed(0)}% raqib ${(100 * rate(gs, 1)).toFixed(0)}%`);
    check(`seriya tugaydi va g'olib bor (${name})`, gs.every((g) => g.finished && pensWinner(g.pens!.marks) != null));
    check(`seriya hisobi mumkin bo'lgan hisob (${name})`, gs.every((g) => {
      const [a, b] = g.pens!.marks.map((m) => m.reduce((x, y) => x + y, 0));
      const d = Math.abs(a - b);
      return Math.max(a, b) > 5 ? d === 1 : d >= 1 && d <= 3;
    }));
    check(`seriya asosiy hisob va bayonnomaga qo'shilmaydi (${name})`, gs.every((g) => g.score[0] === 0 && g.score[1] === 0 && g.log.length === 0 && g.stats[0].shots === 0));
    if (mode === 'idle' && !auto) lazy = rate(gs, 1);
    else check(`penalti aniqligi hayotiy 50-90% (${name})`, [0, 1].every((k) => rate(gs, k as 0 | 1) > 0.5 && rate(gs, k as 0 | 1) < 0.9));
    if (mode === 'guess') check('darvozabon bilan sakrash foyda beradi', rate(gs, 1) < lazy - 0.05);
  }
  const q = new Quality();
  const run = (n: number, avg: number, work = 4) => { for (let i = 0; i < n; i++) q.second(avg, work); };
  run(4, 200);
  check('sifat: yuklanishdagi qotish hisobga olinmaydi', q.tier === 3);
  run(40, 16.7);
  check('sifat: bo\'sh telefonda yuqoriga chiqadi', q.tier === 4 && !q.half);
  run(2, 30);
  check('sifat: sekinlashsa pasayadi', q.tier === 3);
  run(12, 16.7);
  check('sifat: tushgandan keyin darrov qaytmaydi', q.tier === 3);
  run(20, 16.7);
  check('sifat: keyinroq yana ko\'tariladi', q.tier === 4);
  run(30, 33);
  check('sifat: juda kuchsiz telefon 30 FPS va soya bilan', q.half && q.tier === 2);
  const light = new Quality();
  light.choose(1);
  check('sifat: yengil rejim 30 FPS', light.half && !light.second(100, 50) && light.tier === 2);
}
if (want('even')) {
  const eq = report('AI-AI teng (70-70)', true, 70, 70);
  check('teng jamoalar: natija muvozanatda', Math.abs(eq.g0 - eq.g1) < 1.1 && eq.g0 + eq.g1 > 0.8 && eq.g0 + eq.g1 < 5);
  check('pas aniqligi hayotiy', eq.pass > 0.6 && eq.pass < 0.95);
}
if (want('strong')) {
  const strong = report('AI-AI kuchli (88-66)', true, 88, 66);
  check('kuchli jamoa ustun', strong.g0 > strong.g1);
}
if (want('bot')) report('bot-AI teng (70-70)', false, 70, 70);
if (want('hard')) report('bot-AI kuchli raqib (70-88)', false, 70, 88);
console.log(fails ? `\n${fails} ta xato` : '\nHammasi OK');
if (fails) process.exit(1);
