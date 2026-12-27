import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, API_URL } from '@/api/client';
import { Button, Screen, styles as ui } from '@/components/ui';
import { errorKey, useProfile } from '@/hooks/useGame';
import { useI18n } from '@/i18n/I18nProvider';
import { LANGUAGES } from '@/i18n/translations';
import { loadSound, saveSound } from '@/lib/soundPref';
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
  const [sound, setSound] = useState(true);
  useEffect(() => {
    loadSound().then(setSound);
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
          <Text style={ui.h2}>{t('sound')}</Text>
          <View style={s.langGrid}>
            {[true, false].map((on) => (
              <Pressable
                key={String(on)}
                onPress={() => {
                  setSound(on);
                  saveSound(on);
                }}
                style={[s.lang, sound === on && s.langOn]}>
                <Text style={[s.langText, sound === on && { color: '#06121a' }]}>{t(on ? 'on' : 'off')}</Text>
              </Pressable>
            ))}
          </View>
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

const s = StyleSheet.create({
  section: { backgroundColor: C.panel, borderRadius: 16, padding: 14, gap: 10 },
  langGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  lang: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: C.panelHi },
  langOn: { backgroundColor: C.accent },
  langText: { color: C.text, fontWeight: '700' },
  input: { backgroundColor: C.bgAlt, color: C.text, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border },
  mono: { color: C.text, fontFamily: 'monospace' },
});
