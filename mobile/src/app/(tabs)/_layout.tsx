import { Tabs } from 'expo-router';
import { Text } from 'react-native';

import { useI18n } from '@/i18n/I18nProvider';
import { C } from '@/theme/colors';

const icon = (glyph: string) =>
  function TabIcon({ color }: { color: unknown }) {
    return <Text style={{ color: color as string, fontSize: 18, fontWeight: '900' }}>{glyph}</Text>;
  };

export default function TabLayout() {
  const { t } = useI18n();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.accent,
        tabBarInactiveTintColor: C.textDim,
        // yotiq ekran: menyu chap tomonda vertikal panel
        tabBarPosition: 'left',
        tabBarVariant: 'material',
        tabBarLabelPosition: 'below-icon',
        tabBarStyle: { backgroundColor: C.bgAlt, borderRightColor: C.border, width: 96 },
        tabBarLabelStyle: { fontWeight: '700', fontSize: 10 },
      }}>
      <Tabs.Screen name="index" options={{ title: t('tabHome'), tabBarIcon: icon('⌂') }} />
      <Tabs.Screen name="squad" options={{ title: t('tabSquad'), tabBarIcon: icon('▦') }} />
      <Tabs.Screen name="market" options={{ title: t('tabMarket'), tabBarIcon: icon('⇄') }} />
      <Tabs.Screen name="rewards" options={{ title: t('tabRewards'), tabBarIcon: icon('★') }} />
      <Tabs.Screen name="settings" options={{ title: t('tabSettings'), tabBarIcon: icon('⚙') }} />
    </Tabs>
  );
}
