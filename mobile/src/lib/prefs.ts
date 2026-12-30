import AsyncStorage from '@react-native-async-storage/async-storage';

/** Telefonda saqlanadigan o'yin sozlamalari. */
export type Prefs = {
  sound: boolean;
  /** O'yinning haqiqiy davomiyligi, daqiqa. */
  minutes: number;
  /** Raqib darajasi: 0 oson, 1 o'rta, 2 qiyin. */
  level: 0 | 1 | 2;
  /** Grafika: 0 avtomatik, 1 yengil, 2 yuqori. */
  graphics: 0 | 1 | 2;
  /** Tugmalar o'lchami (ko'paytiruvchi). */
  pad: number;
  /** Boshqaruv yo'riqnomasi ko'rsatilganmi. */
  helpSeen: boolean;
};
const KEY = 'als.prefs';
const DEFAULTS: Prefs = { sound: true, minutes: 3, level: 1, graphics: 0, pad: 1, helpSeen: false };

export async function loadPrefs(): Promise<Prefs> {
  try {
    return { ...DEFAULTS, ...JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

export async function savePrefs(patch: Partial<Prefs>) {
  const next = { ...(await loadPrefs()), ...patch };
  await AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  return next;
}
