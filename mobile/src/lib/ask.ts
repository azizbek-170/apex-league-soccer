import { Alert, Platform } from 'react-native';

/** Tasdiqlash oynasi. Web'da Alert ishlamaydi, shuning uchun u yerda brauzer oynasi chiqadi. */
export function ask(title: string, message: string, ok: string, cancel: string, action: () => void, danger = false) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n${message}`)) action();
    return;
  }
  Alert.alert(title, message, [
    { text: cancel, style: 'cancel' },
    { text: ok, style: danger ? 'destructive' : 'default', onPress: action },
  ]);
}
