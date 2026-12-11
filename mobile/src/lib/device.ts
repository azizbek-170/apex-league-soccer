import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'als.deviceId';
let cached: string | null = null;

// Har bir qurilma uchun tasodifiy ID: backend profilni shu bilan ajratadi (parol emas).
export async function getDeviceId(): Promise<string> {
  if (cached) return cached;
  let id = await AsyncStorage.getItem(KEY);
  if (!id) {
    id = `als-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    await AsyncStorage.setItem(KEY, id);
  }
  cached = id;
  return id;
}
