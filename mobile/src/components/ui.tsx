import { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { API_URL, type ApiError } from '@/api/client';
import { Icon, type IconName } from '@/components/Icon';
import { errorKey } from '@/hooks/useGame';
import { useI18n } from '@/i18n/I18nProvider';
import { C } from '@/theme/colors';

export function Screen({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return (
    <SafeAreaView edges={['top']} style={[styles.screen, style]}>
      {children}
    </SafeAreaView>
  );
}

export function Button({
  title,
  onPress,
  disabled,
  variant = 'primary',
  style,
  loading,
  icon,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'ghost' | 'danger' | 'gold';
  style?: ViewStyle;
  loading?: boolean;
  icon?: IconName;
}) {
  const bg = { primary: C.accent, ghost: C.panelHi, danger: C.danger, gold: C.gold }[variant];
  const fg = variant === 'ghost' ? C.text : '#06121a';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={18} color={fg} /> : null}
          {title ? (
            <Text style={[styles.btnText, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit>
              {title}
            </Text>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

export function Loading() {
  const { t } = useI18n();
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={C.accent} />
      <Text style={styles.dim}>{t('loading')}</Text>
    </View>
  );
}

export function ErrorView({ error, onRetry }: { error: ApiError | null; onRetry: () => void }) {
  const { t } = useI18n();
  const key = errorKey(error);
  return (
    <View style={styles.center}>
      <Text style={styles.errTitle}>{t('errorTitle')}</Text>
      {key !== 'errorTitle' && <Text style={styles.dim}>{t(key)}</Text>}
      {error?.code === 'network' || error?.code === 'config' ? (
        <Text style={[styles.dim, { fontSize: 12 }]}>{API_URL || '—'}</Text>
      ) : null}
      <Button title={t('retry')} onPress={onRetry} style={{ marginTop: 16, minWidth: 160 }} />
    </View>
  );
}

export function Empty() {
  const { t } = useI18n();
  return (
    <View style={styles.center}>
      <Text style={styles.dim}>{t('empty')}</Text>
    </View>
  );
}

/** Dollar formatlash: $12,500 */
export const usd = (n: number | undefined | null) => (n == null ? '—' : `$${n.toLocaleString('en-US')}`);

export function CoinBadge({ dollars }: { dollars?: number }) {
  return (
    <View style={styles.coin}>
      <Text style={styles.coinText}>{usd(dollars)}</Text>
    </View>
  );
}

export function CurrencyBar({ dollars, diamonds }: { dollars?: number; diamonds?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      <CoinBadge dollars={dollars} />
      <View style={styles.coin}>
        <View style={styles.gemDot} />
        <Text style={[styles.coinText, { color: '#7CE7FF' }]}>{diamonds?.toLocaleString() ?? '—'}</Text>
      </View>
    </View>
  );
}

export function StatBar({ label, value, short }: { label: string; value: number; short?: string }) {
  const pct = Math.min(1, value / 150);
  const color = value > 100 ? C.gold : value >= 80 ? C.accent : value >= 65 ? '#9fd356' : '#f39c4a';
  return (
    <View style={styles.statRow}>
      <Text style={styles.statLabel}>
        {short ? <Text style={{ color: C.text, fontWeight: '800' }}>{short} </Text> : null}
        {label}
      </Text>
      <View style={styles.statTrack}>
        <View style={[styles.statFill, { width: `${pct * 100}%`, backgroundColor: color }]} />
        <View style={styles.stat100} />
      </View>
      <Text style={[styles.statValue, value > 100 && { color: C.gold }]}>{value}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  dim: { color: C.textDim, textAlign: 'center' },
  errTitle: { color: C.text, fontSize: 18, fontWeight: '700' },
  btn: { paddingVertical: 13, paddingHorizontal: 18, borderRadius: 14, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontWeight: '800', fontSize: 15, letterSpacing: 0.3, flexShrink: 1 },
  coin: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: C.panel,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
  },
  coinDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: C.gold, borderWidth: 2, borderColor: '#b8861b' },
  coinText: { color: '#5BE38B', fontWeight: '800' },
  gemDot: { width: 12, height: 12, backgroundColor: '#3fd6ff', transform: [{ rotate: '45deg' }], borderWidth: 2, borderColor: '#1b8fb0' },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 },
  statLabel: { color: C.textDim, width: 110, fontSize: 13 },
  statTrack: { flex: 1, height: 8, backgroundColor: C.panelHi, borderRadius: 4, overflow: 'hidden' },
  statFill: { height: 8, borderRadius: 4 },
  stat100: { position: 'absolute', left: `${(100 / 150) * 100}%`, top: 0, bottom: 0, width: 2, backgroundColor: '#ffffff55' },
  statValue: { color: C.text, width: 36, textAlign: 'right', fontWeight: '700' },
  h1: { color: C.text, fontSize: 24, fontWeight: '900' },
  h2: { color: C.text, fontSize: 18, fontWeight: '800' },
});
