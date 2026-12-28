import AsyncStorage from '@react-native-async-storage/async-storage';

import type { MatchMode, Player } from '@/api/types';

/** Tugamagan yoki natijasi hali yuborilmagan o'yin. Ilova yopilsa ham shu joydan davom etadi. */
export type SavedMatch = {
  key: string;
  mode: MatchMode;
  home: Player[];
  homeFormation: string;
  bench: Player[];
  away: Player[];
  awayFormation: string;
  teamName: string;
  opponentName: string;
  /** Dvigatel holati (JSON). */
  state: string | null;
  /** Yakuniy hisob: server qabul qilguncha saqlanadi. */
  score: [number, number] | null;
  /** Kubokda durang: o'ynalgan penaltilar seriyasi. */
  pens?: [number, number];
};

const slot = (mode: MatchMode) => `als.match.${mode}`;

export const newMatchKey = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export async function loadMatch(mode: MatchMode): Promise<SavedMatch | null> {
  try {
    const raw = await AsyncStorage.getItem(slot(mode));
    return raw ? (JSON.parse(raw) as SavedMatch) : null;
  } catch {
    return null;
  }
}

export const saveMatch = (m: SavedMatch) => AsyncStorage.setItem(slot(m.mode), JSON.stringify(m)).catch(() => {});
export const clearMatch = (mode: MatchMode) => AsyncStorage.removeItem(slot(mode)).catch(() => {});
