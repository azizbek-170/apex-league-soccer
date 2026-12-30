import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { I18nProvider } from '@/i18n/I18nProvider';
import { C } from '@/theme/colors';

SplashScreen.preventAutoHideAsync();

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: C.bg, card: C.bgAlt, primary: C.accent, text: C.text, border: C.border },
};

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync();
    // o'yin to'liq yotiq ekranda (telefon yonga qilinadi), menyular ham
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
  }, []);

  return (
    <SafeAreaProvider>
      <I18nProvider>
        <ThemeProvider value={theme}>
          <StatusBar style="light" />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="player/[id]" options={{ presentation: 'modal' }} />
            <Stack.Screen name="league" />
            <Stack.Screen name="cup" />
            <Stack.Screen name="credits" />
            <Stack.Screen name="match" options={{ presentation: 'fullScreenModal', gestureEnabled: false, animation: 'fade' }} />
          </Stack>
        </ThemeProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
