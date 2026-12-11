// Dvigatelni UI'siz sinash (11x11): node --import ./scripts/node-hooks.mjs scripts/sim-test.ts [N]
// To'liq o'yinlarni simulyatsiya qiladi va gollar, xatolar va natijalarni tekshiradi.
import { createGame, lob, MATCH_SECONDS, step } from '../src/game/engine';
import { FORMATIONS, STAT_KEYS } from '../src/shared/rules';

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

const forms = Object.keys(FORMATIONS);
const totals = [0, 0];
const N = Number(process.argv[2] ?? 20);
for (let m = 0; m < N; m++) {
  const hf = forms[m % forms.length];
  const af = forms[(m + 1) % forms.length];
  const g = createGame(team(m % 2 ? 80 : 66, hf), hf, team(66, af), af);
  if (g.players.length !== 22) throw new Error('expected 22 players');
  let frames = 0;
  const poss = [0, 0];
  const anims = new Set<string>();
  while (!g.finished && frames < 60 * MATCH_SECONDS * 2) {
    // "bot" foydalanuvchi: to'p bo'lsa darvozaga yuguradi va yaqinda zarba beradi
    const me = g.players[g.controlled];
    const hasBall = g.ball.owner === me.idx;
    const tx = hasBall ? 34 - me.x : g.ball.x - me.x;
    const ty = hasBall ? 0 - me.y : g.ball.y - me.y;
    const d = Math.hypot(tx, ty) || 1;
    step(g, 1 / 60, {
      jx: tx / d, jy: ty / d,
      shoot: hasBall && me.y < 22,
      pass: hasBall && Math.random() < 0.01,
      lob: hasBall && Math.random() < 0.004,
      press: !hasBall,
    });
    if (g.ball.owner != null) poss[g.players[g.ball.owner].team]++;
    for (const p of g.players) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error('NaN position');
      if (p.action) anims.add(p.action);
    }
    g.events.length = 0;
    frames++;
  }
  totals[0] += g.score[0];
  totals[1] += g.score[1];
  console.log(
    `match ${m} ${hf} vs ${af} (${m % 2 ? 'strong' : 'equal'}): ${g.score[0]}-${g.score[1]}  possession ${Math.round((100 * poss[0]) / (poss[0] + poss[1]))}%  actions ${[...anims].join(',')}`,
  );
}
console.log('avg goals', (totals[0] / N).toFixed(2), (totals[1] / N).toFixed(2));

// C (oshirma pas): to'p havoda uchadi, yo'lda hech kim ushlamaydi va sherik yoniga tushadi
{
  const g = createGame(team(75, '4-3-3'), '4-3-3', team(75, '4-3-3'), '4-3-3');
  g.pausedFor = 0;
  const gk = g.players.find((p) => p.team === 0 && p.isGK)!;
  g.ball.owner = gk.idx;
  if (!lob(g, gk, 0, -1)) throw new Error('lob: sherik topilmadi');
  const flight = g.ball.air;
  if (!(flight > 0.6) || g.ball.owner !== null) throw new Error('lob: to\'p havoda emas');
  let t = 0;
  let maxZ = 0;
  while (g.ball.air > 0 && t < 3) {
    step(g, 1 / 60, { jx: 0, jy: 0, shoot: false, pass: false });
    if (g.ball.air > 0 && g.ball.owner !== null) throw new Error('lob: havodagi to\'p ushlandi');
    maxZ = Math.max(maxZ, g.ball.z);
    t += 1 / 60;
  }
  if (maxZ < 2) throw new Error('lob: balandlik yo\'q');
  console.log(`lob OK: ${flight.toFixed(2)}s havoda, max z ${maxZ.toFixed(1)}m`);
}
