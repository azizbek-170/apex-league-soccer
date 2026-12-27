import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'als.sound';

export const loadSound = () =>
  AsyncStorage.getItem(KEY)
    .then((v) => v !== 'off')
    .catch(() => true);
export const saveSound = (on: boolean) => AsyncStorage.setItem(KEY, on ? 'on' : 'off').catch(() => {});
