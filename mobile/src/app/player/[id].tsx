import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { api } from '@/api/client';
import { STAT_KEYS } from '@/api/types';
import { PlayerCard } from '@/components/PlayerCard';
import { Icon } from '@/components/Icon';
import { Button, CurrencyBar, ErrorView, Loading, Screen, StatBar, styles as ui } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { errorKey, useProfile } from '@/hooks/useGame';
import { useI18n } from '@/i18n/I18nProvider';
import { ask } from '@/lib/ask';
import { MAX_UPGRADE } from '@/shared/rules';
import { C } from '@/theme/colors';

export default function PlayerScreen() {
  const { t } = useI18n();
  const { id, owned } = useLocalSearchParams<{ id: string; owned?: string }>();
  const ownedId = owned ? Number(owned) : null;
  const [previewLevel, setPreviewLevel] = useState(0);
  const [busy, setBusy] = useState<'dollars' | 'diamonds' | null>(null);
  const profile = useProfile();

  const ownedQ = useAsync(
    async () => (ownedId ? ((await api.squad()).find((p) => p.owned_id === ownedId) ?? null) : null),
    [ownedId],
  );
  const catalogQ = useAsync(() => api.player(Number(id), previewLevel), [id, previewLevel], false);

  const me = ownedQ.data;
  const player = me ?? catalogQ.data;
  const loading = (ownedId ? ownedQ.loading && !me : catalogQ.loading && !catalogQ.data) || false;
  const error = ownedId ? ownedQ.error : catalogQ.error;

  const upgrade = async (currency: 'dollars' | 'diamonds') => {
    if (!me) return;
    setBusy(currency);
    try {
      const up = await api.upgrade(me.owned_id, currency);
      ownedQ.setData(up);
      profile.reload();
      Haptics.notificationAsync(
        up.is_maxed ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
      ).catch(() => {});
    } catch (e) {
      Alert.alert(t('errorTitle'), t(errorKey(e)));
    } finally {
      setBusy(null);
    }
  };

  const confirmUpgrade = (currency: 'dollars' | 'diamonds') => {
    if (!me) return;
    const cost =
      currency === 'dollars'
        ? t('upgradeCoins', { cost: me.upgrade_cost.toLocaleString('en-US') })
        : t('upgradeGems', { cost: me.upgrade_cost_diamonds });
    ask(`${me.name} · ${me.rating} → ${me.rating + 1}`, cost, t('confirm'), t('cancel'), () => upgrade(currency));
  };

  const release = () => {
    if (!me) return;
    Alert.alert(me.name, t('releaseConfirm', { n: me.refund.toLocaleString('en-US') }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('release'),
        style: 'destructive',
        onPress: async () => {
          try {
            await api.release(me.owned_id);
            router.back();
          } catch (e) {
            Alert.alert(t('errorTitle'), t(errorKey(e)));
          }
        },
      },
    ]);
  };

  return (
    <Screen>
      <View style={s.header}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Icon name="close" color={C.text} />
        </Pressable>
        <CurrencyBar dollars={profile.data?.dollars} diamonds={profile.data?.diamonds} />
      </View>
      {loading ? (
        <Loading />
      ) : error || !player ? (
        <ErrorView error={error} onRetry={ownedId ? ownedQ.reload : catalogQ.reload} />
      ) : (
        <ScrollView contentContainerStyle={s.wide}>
          <View style={s.colL}>
          <PlayerCard player={player} size="lg" />
          </View>
          <View style={s.colR}>
          <Text style={ui.h1}>{player.name}</Text>
          <Text style={ui.dim}>
            {player.position} · {player.club} · {player.nation}
          </Text>
          <View style={s.badges}>
            <Text style={s.badge}>
              {t('baseRating')} {player.base_rating}
            </Text>
            <Text style={s.badge}>
              {t('level')} +{player.level}/{player.max_level}
            </Text>
            {player.star && <Text style={[s.badge, { color: C.gold }]}>★ {t('maxed')}</Text>}
          </View>

          {!me && (
            <View style={s.preview}>
              <Button title="−" variant="ghost" onPress={() => setPreviewLevel((l) => Math.max(0, l - 1))} style={s.step} />
              <Text style={s.previewText}>
                {t('level')} +{previewLevel}
              </Text>
              <Button title="+" variant="ghost" onPress={() => setPreviewLevel((l) => Math.min(MAX_UPGRADE, l + 1))} style={s.step} />
            </View>
          )}

          <View style={s.stats}>
            {STAT_KEYS.map((k) => (
              <StatBar key={k} label={t(k)} value={player.stats[k]} />
            ))}
          </View>

          {me && (
            <View style={{ alignSelf: 'stretch', gap: 10 }}>
              {me.is_maxed ? (
                <Text style={[s.badge, { color: C.gold, textAlign: 'center' }]}>★ {t('maxed')}</Text>
              ) : (
                <>
                  <Button
                    title={t('upgradeCoins', { cost: me.upgrade_cost.toLocaleString('en-US') })}
                    onPress={() => confirmUpgrade('dollars')}
                    disabled={busy !== null}
                    loading={busy === 'dollars'}
                    variant="gold"
                  />
                  <Button
                    title={t('upgradeGems', { cost: me.upgrade_cost_diamonds })}
                    onPress={() => confirmUpgrade('diamonds')}
                    disabled={busy !== null}
                    loading={busy === 'diamonds'}
                    variant="ghost"
                  />
                </>
              )}
              <Button title={t('release')} variant="ghost" onPress={release} />
            </View>
          )}
        </View>
        </ScrollView>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  // yotiq ekran: chapda karta va animatsiya, o'ngda ma'lumot
  wide: { padding: 12, paddingBottom: 24, flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  colL: { alignItems: 'center', gap: 10, width: 260 },
  colR: { flex: 1, alignItems: 'center', gap: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14 },
  badges: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' },
  badge: { color: C.text, backgroundColor: C.panel, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, fontWeight: '700' },
  stats: { alignSelf: 'stretch', backgroundColor: C.panel, borderRadius: 16, padding: 14 },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  step: { width: 48, paddingVertical: 8 },
  previewText: { color: C.text, fontWeight: '800', fontSize: 16, minWidth: 90, textAlign: 'center' },
});
