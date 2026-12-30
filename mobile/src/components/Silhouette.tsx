import Svg, { Circle, Path } from 'react-native-svg';

/** Rasm bo'lmasa yoki hali yuklanmagan bo'lsa ko'rinadigan futbolchi soyasi. */
export function Silhouette({ size, gold }: { size: number; gold?: boolean }) {
  const skin = gold ? '#c9a23a' : '#aeb9d6';
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Circle cx={24} cy={17} r={9} fill={skin} />
      <Path d="M6 48c1-13 8-19 18-19s17 6 18 19H6Z" fill={gold ? '#6d5312' : '#5f6d94'} />
      <Path d="M19 29.500 24 35l5-5.500" stroke={skin} strokeWidth={2} fill="none" />
    </Svg>
  );
}
