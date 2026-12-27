import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, API_URL } from '@/api/client';
import { Button, Screen, styles as ui } from '@/components/ui';
import { errorKey, useProfile } from '@/hooks/useGame';
import { useI18n } from '@/i18n/I18nProvider';
import { LANGUAGES } from '@/i18n/translations';
import { loadPrefs, type Prefs, savePrefs } from '@/lib/prefs';
import { C } from '@/theme/colors';

export default function Settings() {
  const { t, lang, setLang } = useI18n();
  const profile = useProfile();
  const [edited, setName] = useState<string | null>(null);
  const name = edited ?? profile.data?.team_name ?? '';
  const [health, setHealth] = useState<string>('…');

  const ping = () =>
    api
      .health()
      .then((h) => setHealth(`✓ ${h.status} · ${h.players}`))
      .catch((e) => setHealth(`✕ ${t(errorKey(e))}`));
  const check = () => {
    setHealth('…');
    ping();
  };
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const put = (p: Partial<Prefs>) => savePrefs(p).then(setPrefs);
  useEffect(() => {
    loadPrefs().then(setPrefs);
    ping();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    try {
      await api.renameTeam(name.trim());
      await profile.reload();
      Alert.alert(t('saved'));
    } catch (e) {
      Alert.alert(t('errorTitle'), t(errorKey(e)));
    }
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 14, gap: 18, paddingBottom: 40 }}>
        <Text style={ui.h1}>{t('tabSettings')}</Text>

        <View style={s.section}>
          <Text style={ui.h2}>{t('language')}</Text>
          <View style={s.langGrid}>
            {LANGUAGES.map((l) => (
              <Pressable key={l.code} onPress={() => setLang(l.code)} style={[s.lang, lang === l.code && s.langOn]}>
                <Text style={[s.langText, lang === l.code && { color: '#06121a' }]}>{l.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={s.section}>
          <Choice title={t('sound')} value={prefs?.sound} options={[[true, t('on')], [false, t('off')]]} onPick={(sound) => put({ sound })} />
          <Choice title={t('difficulty')} value={prefs?.level} options={[[0, t('easy')], [1, t('normal')], [2, t('hard')]]} onPick={(level) => put({ level })} />
          <Choice
            title={t('matchLength')}
            value={prefs?.minutes}
            options={[2, 3, 5, 8].map((n) => [n, t('minutesN', { n })] as [number, string])}
            onPick={(minutes) => put({ minutes })}
          />
        </View>

        <View style={s.section}>
          <Text style={ui.h2}>{t('teamName')}</Text>
          <TextInput value={name} onChangeText={setName} maxLength={24} style={s.input} placeholderTextColor={C.textDim} />
          <Button title={t('save')} onPress={save} disabled={name.trim().length < 2} />
        </View>

        <View style={s.section}>
          <Text style={ui.h2}>{t('apiServer')}</Text>
          <Text style={s.mono}>{API_URL || '—'}</Text>
          <Text style={ui.dim}>{health}</Text>
          <Button title={t('retry')} variant="ghost" onPress={check} />
        </View>

        <View style={s.section}>
          <Text style={ui.h2}>{t('database')}</Text>
          <Text style={s.mono}>{profile.data?.dataset ?? '—'}</Text>
          {profile.data?.dataset === 'real' ? <Text style={[ui.dim, { textAlign: 'left' }]}>{t('realDataNotice')}</Text> : null}
          <Button title={t('photoCredits')} variant="ghost" onPress={() => router.push('/credits')} />
        </View>

        <Text style={[ui.dim, { fontSize: 11 }]}>{t('ratingRules')}</Text>
        <Text style={[ui.dim, { fontSize: 11 }]}>Apex League Soccer · v1.0.0</Text>
      </ScrollView>
    </Screen>
  );
}

function Choice<T extends string | number | boolean>({ title, value, options, onPick }: { title: string; value?: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <>
      <Text style={ui.h2}>{title}</Text>
      <View style={s.langGrid}>
        {options.map(([v, label]) => (
          <Pressable key={String(v)} onPress={() => onPick(v)} style={[s.lang, value === v && s.langOn]}>
            <Text style={[s.langText, value === v && { color: '#06121a' }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}

const s = StyleSheet.create({
  section: { backgroundColor: C.panel, borderRadius: 16, padding: 14, gap: 10 },
  langGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  lang: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: C.panelHi },
  langOn: { backgroundColor: C.accent },
  langText: { color: C.text, fontWeight: '700' },
  input: { backgroundColor: C.bgAlt, color: C.text, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border },
  mono: { color: C.text, fontFamily: 'monospace' },
});
