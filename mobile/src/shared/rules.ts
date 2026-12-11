// Backend bilan bir xil qoidalar. Raqamlar als_rules.json dan (backend/app/als_rules.json nusxasi).
import type { CardStyle } from '@/theme/colors';

import RULES from './als_rules.json';

export { RULES };

export type StatKey =
  | 'speed'
  | 'acceleration'
  | 'stamina'
  | 'strength'
  | 'control'
  | 'passing'
  | 'shooting'
  | 'tackling';

export const STAT_KEYS = RULES.stat_keys as StatKey[];
export const STAT_SHORT = RULES.stat_short as Record<StatKey, string>;
export const MAX_UPGRADE = RULES.max_upgrade;

export type FormationSlot = { pos: string; x: number; y: number };
export const FORMATIONS = RULES.formations as Record<string, FormationSlot[]>;

export function alsBaseRating(source: number): number {
  return source > RULES.keep_max ? source + RULES.bonus_above_keep : source;
}

const clampLevel = (level: number) => Math.max(0, Math.min(RULES.max_upgrade, level));

export function currentRating(base: number, level: number): number {
  return base + clampLevel(level);
}

export function cardStyle(base: number, level: number): CardStyle {
  const rating = currentRating(base, level);
  if (level >= RULES.max_upgrade && base >= RULES.black_card_base_min && base <= RULES.black_card_base_max) return 'black';
  if (rating < RULES.card_thresholds.olive) return 'red';
  if (rating < RULES.card_thresholds.bluegreen) return 'olive';
  return 'bluegreen';
}

/** Butun sonli formula (backend bilan bir xil): v * (100 + 5*level) / 100, yaxlitlash, max 150. */
export function growStat(value: number, level: number): number {
  const pct = 100 + RULES.stat_growth_percent_per_level * clampLevel(level);
  return Math.min(RULES.stat_cap, Math.floor((value * pct + 50) / 100));
}

export function lineOf(position: string): 'GK' | 'DEF' | 'MID' | 'ATT' {
  for (const [line, list] of Object.entries(RULES.position_lines)) {
    if ((list as string[]).includes(position)) return line as 'GK' | 'DEF' | 'MID' | 'ATT';
  }
  return 'MID';
}

/** backend rules.auto_lineup bilan bir xil: aniq pozitsiya -> shu chiziq -> GK emas -> har qanday. */
export function autoLineup(
  formation: string,
  players: { owned_id: number; position: string; rating: number }[],
): (number | null)[] {
  const slots = FORMATIONS[formation];
  const pool = [...players].sort((a, b) => b.rating - a.rating);
  const used = new Set<number>();
  const result: (number | null)[] = slots.map(() => null);
  const fits = (stage: number, pos: string, slotPos: string) =>
    stage === 0
      ? pos === slotPos
      : stage === 1
        ? lineOf(pos) === lineOf(slotPos)
        : stage === 2
          ? slotPos === 'GK' || pos !== 'GK'
          : true;
  for (let stage = 0; stage < 4; stage++) {
    slots.forEach((slot, i) => {
      if (result[i] != null) return;
      const p = pool.find((x) => !used.has(x.owned_id) && fits(stage, x.position, slot.pos));
      if (p) {
        result[i] = p.owned_id;
        used.add(p.owned_id);
      }
    });
  }
  return result;
}
