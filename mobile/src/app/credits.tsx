import { router } from 'expo-router';
import { FlatList, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { api } from '@/api/client';
import { ErrorView, Loading, Screen, styles as ui } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { useI18n } from '@/i18n/I18nProvider';
import { C } from '@/theme/colors';

/** Wikimedia Commons rasmlari: muallif, litsenziya va manba (CC BY / BY-SA talabi). */
export default function Credits() {
  const { t } = useI18n();
  const credits = useAsync(() => api.photoCredits(), [], false);
  return (
    <Screen>
      <View style={s.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Text style={s.back}>‹</Text>
        </Pressable>
        <Text style={[ui.h1, { flex: 1, fontSize: 20 }]} numberOfLines={1}>
          {t('photoCredits')}
        </Text>
      </View>
      <Text style={[ui.dim, s.note]}>{t('photoCreditsNote')}</Text>
      {credits.loading && !credits.data ? (
        <Loading />
      ) : credits.error && !credits.data ? (
        <ErrorView error={credits.error} onRetry={credits.reload} />
      ) : (
        <FlatList
          data={credits.data ?? []}
          keyExtractor={(c) => c.name}
          contentContainerStyle={{ padding: 14, paddingBottom: 40, gap: 6 }}
          renderItem={({ item }) => (
            <Pressable onPress={() => item.source && Linking.openURL(item.source)} style={s.row}>
              <Text style={s.name}>{item.name}</Text>
              <Text style={s.meta} numberOfLines={2}>
                {item.author} · {item.license} · Wikimedia Commons
              </Text>
            </Pressable>
          )}
        />
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  back: { color: C.text, fontSize: 30, fontWeight: '700', paddingHorizontal: 6 },
  note: { textAlign: 'left', paddingHorizontal: 14 },
  row: { backgroundColor: C.panel, borderRadius: 12, padding: 10, gap: 2 },
  name: { color: C.text, fontWeight: '800' },
  meta: { color: C.textDim, fontSize: 11 },
});
