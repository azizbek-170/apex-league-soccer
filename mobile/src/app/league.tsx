import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { api } from '@/api/client';
import { Button, ErrorView, Loading, Screen, styles as ui } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { errorKey, useLeague } from '@/hooks/useGame';
import { useI18n } from '@/i18n/I18nProvider';
import { C } from '@/theme/colors';

const COUNTRY_KEY: Record<string, 'countryEngland' | 'countrySpain' | 'countryItaly' | 'countryGermany' | 'countryFrance' | 'countryTurkey'> = {
  England: 'countryEngland',
  Spain: 'countrySpain',
  Italy: 'countryItaly',
  Germany: 'countryGermany',
  France: 'countryFrance',
  Turkey: 'countryTurkey',
};

export default function LeagueScreen() {
  const { t } = useI18n();
  const league = useLeague();
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const options = useAsync(() => api.leagues(), [], false);
  const lg = league.data;

  const choose = (id: string, name: string) => {
    if (id === lg?.league_id) return setPicking(false);
    const apply = async () => {
      setBusy(true);
      try {
        league.setData(await api.selectLeague(id));
        setPicking(false);
      } catch (e) {
        Alert.alert(t('errorTitle'), t(errorKey(e)));
      } finally {
        setBusy(false);
      }
    };
    // mavsum boshlangan bo'lsa ogohlantiramiz
    if (lg && lg.round > 0 && !lg.finished) {
      Alert.alert(t('chooseLeague'), t('changeLeagueConfirm', { name }), [
        { text: t('cancel'), style: 'cancel' },
        { text: t('change'), onPress: apply },
      ]);
      return;
    }
    apply();
  };

  const newSeason = async () => {
    setBusy(true);
    try {
      league.setData(await api.newSeason());
    } catch (e) {
      Alert.alert(t('errorTitle'), t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  const place = lg ? lg.table.findIndex((r) => r.is_user) + 1 : 0;

  return (
    <Screen>
      <View style={s.header}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={s.back}>‹</Text>
        </Pressable>
        <Text style={[ui.h1, { flex: 1 }]} numberOfLines={1}>
          {lg?.league_name ?? t('careerLeague')}
        </Text>
        <Button title={t('chooseLeague')} variant="ghost" onPress={() => setPicking((v) => !v)} style={{ paddingVertical: 8 }} />
      </View>
      {league.loading && !lg ? (
        <Loading />
      ) : league.error && !lg ? (
        <ErrorView error={league.error} onRetry={league.reload} />
      ) : lg ? (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40, gap: 12 }}>
          {picking ? (
            <View style={s.picker}>
              {(options.data ?? []).map((o) => {
                const on = o.id === lg.league_id;
                return (
                  <Pressable
                    key={o.id}
                    disabled={busy}
                    onPress={() => choose(o.id, o.name)}
                    style={[s.option, on && s.optionOn]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={s.optName}>
                        {o.name} · {t(COUNTRY_KEY[o.country] ?? 'countryEngland')}
                      </Text>
                      <Text style={s.optTeams} numberOfLines={2}>
                        {o.teams.join(', ')}
                      </Text>
                    </View>
                    {on ? <Text style={s.current}>{t('currentLeague')}</Text> : null}
                  </Pressable>
                );
              })}
              {options.loading ? <Loading /> : null}
            </View>
          ) : null}
          <View style={s.card}>
            <Text style={s.season}>
              {t('seasonN', { n: lg.season })} · {t('round', { r: Math.min(lg.round + 1, lg.rounds), n: lg.rounds })}
            </Text>
            {lg.finished ? (
              <>
                <Text style={s.next}>{t('leagueFinished', { n: place })}</Text>
                <Button title={t('newSeason')} variant="gold" loading={busy} onPress={newSeason} />
              </>
            ) : (
              <>
                <Text style={s.next}>{t('nextMatch', { team: lg.next_opponent ?? '—' })}</Text>
                <Button
                  title={`▶  ${t('playLeague')}`}
                  onPress={() => router.push({ pathname: '/match', params: { mode: 'league' } })}
                />
              </>
            )}
          </View>

          <View style={s.table}>
            <View style={[s.tr, s.th]}>
              <Text style={[s.cell, s.pos]}>#</Text>
              <Text style={[s.cell, s.team]}>{t('tblTeam')}</Text>
              {(['tblP', 'tblW', 'tblD', 'tblL', 'tblGD', 'tblPts'] as const).map((k) => (
                <Text key={k} style={[s.cell, s.num]}>
                  {t(k)}
                </Text>
              ))}
            </View>
            {lg.table.map((r, i) => (
              <View key={r.team} style={[s.tr, r.is_user && s.me]}>
                <Text style={[s.cell, s.pos]}>{i + 1}</Text>
                <Text style={[s.cell, s.team, r.is_user && { color: C.accent }]} numberOfLines={1}>
                  {r.team}
                </Text>
                <Text style={[s.cell, s.num]}>{r.played}</Text>
                <Text style={[s.cell, s.num]}>{r.won}</Text>
                <Text style={[s.cell, s.num]}>{r.drawn}</Text>
                <Text style={[s.cell, s.num]}>{r.lost}</Text>
                <Text style={[s.cell, s.num]}>{r.gf - r.ga}</Text>
                <Text style={[s.cell, s.num, { fontWeight: '900', color: C.text }]}>{r.points}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 },
  back: { color: C.text, fontSize: 34, fontWeight: '300', marginTop: -6 },
  card: { backgroundColor: C.panel, borderRadius: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: C.border },
  season: { color: C.gold, fontWeight: '900' },
  next: { color: C.text, fontWeight: '800', fontSize: 16 },
  table: { backgroundColor: C.panel, borderRadius: 16, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: C.border },
  th: { borderTopWidth: 0, backgroundColor: C.panelHi },
  me: { backgroundColor: C.accent + '22' },
  cell: { color: C.textDim, fontSize: 13 },
  pos: { width: 22, fontWeight: '800' },
  team: { flex: 1, color: C.text, fontWeight: '700' },
  num: { width: 30, textAlign: 'center' },
  picker: { gap: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: C.panel,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: C.border,
  },
  optionOn: { borderColor: C.accent, backgroundColor: C.accent + '18' },
  optName: { color: C.text, fontWeight: '900', fontSize: 15 },
  optTeams: { color: C.textDim, fontSize: 11 },
  current: { color: C.accent, fontWeight: '900', fontSize: 12 },
});
