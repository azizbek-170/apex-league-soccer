import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Player } from '@/api/types';
import { useI18n } from '@/i18n/I18nProvider';
import { CARD_THEME } from '@/theme/colors';

import { PlayerPhoto } from './PlayerPhoto';
import { PlayerSpriteAnimator, SpriteFrame } from './PlayerSpriteAnimator';

type Props = { player: Player; size?: 'sm' | 'md' | 'lg'; onPress?: () => void };

const SIZES = { sm: 96, md: 120, lg: 190 };

/** ALS futbolchi kartasi. Rang backend'dan keladi (red / olive / bluegreen / black). */
export function PlayerCard({ player, size = 'md', onPress }: Props) {
  const { t } = useI18n();
  const w = SIZES[size];
  const h = w * 1.38;
  const theme = CARD_THEME[player.card];
  const k = w / 120;
  const lastName = player.name.split(' ').slice(-1)[0];
  const kit = player.card === 'black' || player.is_legend ? 'legend' : 'home';
  const av = 58 * k;

  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <LinearGradient
        colors={theme.colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.card, { width: w, height: h, borderColor: theme.border, borderRadius: 14 * k }]}>
        {/* diagonal yaltiroq chiziq */}
        <View style={[styles.shine, { width: w * 0.35, height: h * 1.6, left: w * 0.55 }]} />
        <View style={styles.top}>
          <View>
            <View style={styles.ratingRow}>
              <Text style={[styles.rating, { color: theme.text, fontSize: 30 * k }]}>{player.rating}</Text>
              {player.star && <Text style={[styles.star, { fontSize: 18 * k }]}>★</Text>}
            </View>
            <Text style={[styles.pos, { color: theme.text, fontSize: 12 * k }]}>{player.position}</Text>
          </View>
          {player.is_legend && (
            <View style={[styles.badge, player.fame === 'icon' && styles.badgeIcon]}>
              <Text style={[styles.badgeText, { fontSize: 8 * k }]}>
                {player.fame === 'icon' ? t('icon') : t('legend')}
              </Text>
            </View>
          )}
        </View>

        {/* litsenziyali rasm bo'lsa rasm; bo'lmasa yoki yuklanmasa original piksel sprite (fallback) */}
        <View style={[styles.avatar, { width: av, height: av, borderRadius: av / 2, borderColor: theme.border }]}>
          <PlayerPhoto
            url={player.photo_url}
            size={av}
            name={player.name}
            fallback={
              size === 'lg' ? (
                <PlayerSpriteAnimator kit={kit} anim="idle" size={56 * k} />
              ) : (
                <SpriteFrame sheet="moves" kit={kit} anim="idle" frame={0} size={56 * k} />
              )
            }
          />
        </View>

        <Text numberOfLines={1} style={[styles.name, { color: theme.text, fontSize: 13 * k }]}>
          {lastName.toUpperCase()}
        </Text>
        <View style={styles.pips}>
          {Array.from({ length: player.max_level }).map((_, i) => (
            <View
              key={i}
              style={[
                styles.pip,
                { width: 6 * k, height: 3 * k },
                i < player.level && { backgroundColor: player.card === 'black' ? '#FFC94A' : '#fff' },
              ]}
            />
          ))}
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 2, padding: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'space-between' },
  shine: { position: 'absolute', top: -40, backgroundColor: '#ffffff18', transform: [{ rotate: '25deg' }] },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', alignItems: 'flex-start' },
  ratingRow: { flexDirection: 'row', alignItems: 'flex-start' },
  rating: { fontWeight: '900', lineHeight: undefined },
  star: { color: '#FFD86B', marginLeft: 1, marginTop: 2 },
  pos: { fontWeight: '800', marginTop: -2, opacity: 0.9 },
  badge: { backgroundColor: '#ffffff30', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6 },
  badgeIcon: { backgroundColor: '#FFC94A' },
  badgeText: { color: '#0b1020', fontWeight: '900' },
  avatar: { backgroundColor: '#00000033', borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  name: { fontWeight: '900', letterSpacing: 0.5 },
  pips: { flexDirection: 'row', gap: 2 },
  pip: { backgroundColor: '#00000055', borderRadius: 2 },
});
