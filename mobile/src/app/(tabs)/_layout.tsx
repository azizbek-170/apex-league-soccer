import { Tabs } from 'expo-router';

import { Icon, type IconName } from '@/components/Icon';
import { useI18n } from '@/i18n/I18nProvider';
import { C } from '@/theme/colors';

const icon = (name: IconName) =>
  function TabIcon({ color }: { color: unknown }) {
    return <Icon name={name} color={color as string} size={24} />;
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
        tabBarStyle: { backgroundColor: C.bgAlt, borderRightColor: C.border, width: 116 },
        tabBarItemStyle: { paddingHorizontal: 0 },
        tabBarLabelStyle: { fontWeight: '700', fontSize: 11, marginHorizontal: 0 },
      }}>
      <Tabs.Screen name="index" options={{ title: t('tabHome'), tabBarIcon: icon('home') }} />
      <Tabs.Screen name="squad" options={{ title: t('tabSquad'), tabBarIcon: icon('team') }} />
      <Tabs.Screen name="market" options={{ title: t('tabMarket'), tabBarIcon: icon('swap') }} />
      <Tabs.Screen name="rewards" options={{ title: t('tabRewards'), tabBarIcon: icon('star') }} />
      <Tabs.Screen name="settings" options={{ title: t('tabSettings'), tabBarIcon: icon('gear') }} />
    </Tabs>
  );
}
