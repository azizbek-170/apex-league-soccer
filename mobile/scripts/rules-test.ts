// Frontend qoidalari backend testlari bilan bir xil natija berishini tekshiradi:
//   node --import ./scripts/node-hooks.mjs scripts/rules-test.ts
import { alsBaseRating, autoLineup, cardStyle, currentRating, FORMATIONS, growStat } from '../src/shared/rules';

let fails = 0;
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}: ${JSON.stringify(got)}${ok ? '' : ` (kutilgan ${JSON.stringify(want)})`}`);
}

// +4 qoidasi (backend tests/test_als.py bilan bir xil)
eq('DLS 60 -> 60', alsBaseRating(60), 60);
eq('DLS 70 -> 70', alsBaseRating(70), 70);
eq('DLS 71 -> 75', alsBaseRating(71), 75);
eq('DLS 86 -> 90 (Haaland/Mbappe)', alsBaseRating(86), 90);
eq('Antony 80 -> 84', alsBaseRating(80), 84);
eq('Antony +3 -> 87', currentRating(alsBaseRating(80), 3), 87);
eq('Antony +10 -> 94', currentRating(alsBaseRating(80), 10), 94);
eq('+10 dan oshmaydi', currentRating(84, 15), 94);

// kartalar
eq('64 red', cardStyle(64, 0), 'red');
eq('74 olive', cardStyle(74, 0), 'olive');
eq('84 bluegreen', cardStyle(84, 0), 'bluegreen');
eq('84 max black', cardStyle(84, 10), 'black');
eq('90 max black', cardStyle(90, 10), 'black');
eq('75 max not black', cardStyle(75, 10) === 'black', false);
eq('92 max not black', cardStyle(92, 10) === 'black', false);

// stat formulasi: backend STAT_CASES bilan bir xil
const STAT_CASES: [number, number, number][] = [
  [100, 0, 100], [100, 10, 150], [99, 10, 149], [60, 10, 90], [77, 3, 89], [85, 7, 115], [91, 5, 114],
];
for (const [v, lvl, want] of STAT_CASES) eq(`growStat(${v}, ${lvl})`, growStat(v, lvl), want);
eq('150 cap', growStat(140, 10), 150);

// autoLineup
const pool = FORMATIONS['4-3-3'].map((s, i) => ({ owned_id: i + 1, position: s.pos, rating: 60 + i }));
const lu = autoLineup('4-3-3', pool);
eq('autoLineup 11 ta, takrorsiz', new Set(lu).size === 11 && lu.every((x) => x != null), true);
eq('autoLineup GK birinchi', lu[0], 1);

console.log(fails ? `\n${fails} ta xato` : '\nHammasi OK');
if (fails) process.exit(1);
