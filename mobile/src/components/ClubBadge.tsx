import Svg, { ClipPath, Defs, G, Path, Rect, Text } from 'react-native-svg';

import { clubColors } from '@/game3d/kits';

const SHIELD = 'M4 3h32v19c0 10-7 16-16 20C11 38 4 32 4 22V3Z';

/** O'zimiz chizgan oddiy qalqon: klub ranglari va nomining bosh harflari (haqiqiy emblema emas). */
export function ClubBadge({ name, size = 26, mine }: { name: string; size?: number; mine?: boolean }) {
  const [main, second, ink] = clubColors(mine ? null : name);
  const words = name.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean);
  const text = (words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] ?? '?').slice(0, 3)).slice(0, 3).toUpperCase();
  const id = `b${[...name].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 1e7, 7)}`;
  return (
    <Svg width={size * 0.9} height={size} viewBox="0 0 40 44">
      <Defs>
        <ClipPath id={id}>
          <Path d={SHIELD} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${id})`}>
        <Rect width={40} height={44} fill={main} />
        <Rect y={28} width={40} height={16} fill={second} />
      </G>
      <Path d={SHIELD} fill="none" stroke="#ffffffcc" strokeWidth={2} />
      <Text x={20} y={22} fontSize={text.length > 2 ? 13 : 16} fontWeight="900" fontFamily="sans-serif" fill={ink} textAnchor="middle">
        {text}
      </Text>
    </Svg>
  );
}
