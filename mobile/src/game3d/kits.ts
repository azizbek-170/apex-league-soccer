// Formalar: faqat oddiy ranglar, klub belgilari va naqshlari ishlatilmaydi.
import type { Kit } from './body';

type Pal = [shirt: string, trim: string, shorts: string, pattern?: Kit['pattern'], socks?: string];
const RED = '#d5202c', WHITE = '#f2f4f8', BLACK = '#17191f', SKY = '#6fb7ec', BLUE = '#1f55cf', NAVY = '#182a5c';
const YELLOW = '#f7d117', WINE = '#7c1733', ORANGE = '#f2612b', GREEN = '#1e9a50', PURPLE = '#6a2fa8';

const CLUBS: Record<string, Pal> = {
  'Manchester City': [SKY, WHITE, WHITE], Arsenal: [RED, WHITE, WHITE], Liverpool: ['#b9101f', YELLOW, '#b9101f'], Chelsea: [BLUE, WHITE, BLUE],
  'Manchester United': ['#d0141f', BLACK, WHITE], Newcastle: [WHITE, BLACK, BLACK, 'halves'], 'Aston Villa': [WINE, SKY, WHITE],
  'Real Madrid': [WHITE, '#c9a227', WHITE], Barcelona: ['#a3123f', NAVY, NAVY, 'halves'], 'Atlético Madrid': [RED, WHITE, BLUE, 'halves'],
  'Athletic Club': [RED, WHITE, BLACK, 'halves'], 'Real Sociedad': [BLUE, WHITE, WHITE, 'halves'], Villarreal: [YELLOW, NAVY, YELLOW], 'Real Betis': [GREEN, WHITE, WHITE, 'halves'],
  Inter: ['#1746a8', BLACK, BLACK, 'halves'], Napoli: ['#2d9be0', WHITE, WHITE], Juventus: [WHITE, BLACK, WHITE, 'halves'], Milan: ['#c4161c', BLACK, WHITE, 'halves'],
  Atalanta: ['#2057b0', BLACK, BLACK, 'halves'], Roma: ['#8e1f2f', '#f0a500', WHITE], Fiorentina: [PURPLE, WHITE, PURPLE],
  'Bayern München': ['#dc052d', WHITE, '#dc052d'], 'Bayer Leverkusen': [RED, BLACK, BLACK], 'Borussia Dortmund': [YELLOW, BLACK, BLACK],
  'RB Leipzig': [WHITE, RED, RED], Stuttgart: [WHITE, RED, WHITE, 'hoops'], Wolfsburg: ['#61b03a', WHITE, GREEN], Hoffenheim: [BLUE, WHITE, BLUE],
  'Paris SG': [NAVY, RED, NAVY], Marseille: [WHITE, '#2faee0', WHITE], Lens: [YELLOW, RED, BLACK, 'halves'], Lille: ['#c8102e', NAVY, NAVY],
  Lyon: [WHITE, BLUE, WHITE], Nice: [RED, BLACK, BLACK, 'halves'], Rennes: ['#d2232a', BLACK, BLACK],
  Galatasaray: ['#a32638', '#fdb912', '#a32638', 'halves'], 'Fenerbahçe': [YELLOW, NAVY, WHITE, 'halves'], 'Beşiktaş': [WHITE, BLACK, BLACK],
  Trabzonspor: [WINE, SKY, SKY, 'halves'], 'İstanbul Başakşehir': [ORANGE, NAVY, ORANGE], 'Kasımpaşa': [NAVY, WHITE, NAVY], 'Eyüpspor': ['#8a5bc7', YELLOW, '#8a5bc7'],
};

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h: string) => rgb(h).reduce((s, v, i) => s + v * [0.3, 0.59, 0.11][i], 0);
const gap = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));

const make = ([shirt, trim, shorts, pattern = 'plain', socks = shirt]: Pal): Kit => ({
  shirt, trim, shorts, socks, pattern, number: lum(shirt) > 140 ? '#14161c' : '#ffffff',
});

const HOME: Pal = ['#1c49dc', WHITE, WHITE, 'plain', '#ff5a1f'];
/** Maydon yashil, shuning uchun darvozabonlar undan ham, o'yinchilardan ham ajralib tursin. */
const KEEPERS: Pal[] = [['#d9e021', BLACK, BLACK], ['#c23bd1', WHITE, '#3a1140'], [ORANGE, BLACK, BLACK], ['#23c4c9', BLACK, '#0c4a4d'], [BLACK, WHITE, BLACK]];

/** Mezbon doim o'z formasida; raqibniki o'xshab qolsa, zaxira formasi (oq, qora yoki sariq) kiyiladi. */
export function pickKits(opponent: string) {
  let away = CLUBS[opponent] ?? [ORANGE, NAVY, NAVY, 'hoops'];
  if (gap(away[0], HOME[0]) < 150) {
    const alt: Pal[] = [[WHITE, away[0], WHITE], [YELLOW, BLACK, BLACK]];
    away = alt.sort((a, b) => gap(b[0], HOME[0]) - gap(a[0], HOME[0]))[0];
  }
  const free = KEEPERS.filter((k) => gap(k[0], away[0]) > 130 && gap(k[0], HOME[0]) > 130);
  return { home: make(HOME), away: make(away), gkHome: make(free[0]), gkAway: make(free[1]) };
}
export type Kits = ReturnType<typeof pickKits>;
export const REF_KIT: Kit = { shirt: '#22252e', trim: '#ffd23d', shorts: '#17191f', socks: '#17191f', number: '#17191f', pattern: 'plain' };

/** Menyudagi klub belgisi uchun: asosiy rang, ikkinchi rang, yozuv rangi. null = foydalanuvchi jamoasi. */
export function clubColors(name: string | null): [string, string, string] {
  const [main, trim, shorts] = (name && CLUBS[name]) || HOME;
  const second = gap(main, trim) > 80 ? trim : shorts;
  return [main, second, lum(main) > 140 ? '#14161c' : '#ffffff'];
}
