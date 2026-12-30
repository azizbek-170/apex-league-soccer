import Svg, { Path } from 'react-native-svg';

/** Ilovaning o'z belgilar to'plami (24x24, chiziqli). */
const PATHS = {
  home: 'M3 11.5 12 4l9 7.5M5.5 9.8V20h13V9.8M10 20v-6h4v6',
  team: 'M8 4 3 7l1.8 4L7 10v10h10V10l2.2 1L21 7l-5-3c-1 2-7 2-8 0Z',
  swap: 'M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4',
  star: 'm12 3 2.7 5.8 6.3.8-4.6 4.3 1.2 6.3L12 17.1l-5.6 3.1 1.2-6.3L3 9.6l6.3-.8L12 3Z',
  gear: 'M12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4ZM10.5 3h3l.5 2.6 1.9 1.1 2.5-.9 1.5 2.6-2 1.7v2l2 1.7-1.5 2.6-2.5-.9-1.9 1.1-.5 2.6h-3l-.5-2.6-1.9-1.1-2.5.9-1.5-2.6 2-1.7v-2l-2-1.7 1.5-2.6 2.5.9L10 5.6l.5-2.6Z',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 11v6M12 7.5v.2',
  play: 'M7 4.5v15l12-7.5-12-7.5Z',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.3 15.3 21 21',
  agent: 'M12 3.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4.5 20.5c.6-4 3.6-6 7.5-6s6.900 2 7.500 6M12 14.500v5',
  gem: 'M7 4h10l4 5.500L12 20.500 3 9.500 7 4ZM3 9.500h18M9 9.500l3 11 3-11L12 4 9 9.500Z',
  ball: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 8l3.800 2.800-1.500 4.400H9.700l-1.500-4.400L12 8ZM12 8V3.200M15.800 10.800l4.700-1.500M14.300 15.200l2.800 4M9.700 15.200l-2.800 4M8.200 10.800 3.500 9.300',
  cup: 'M7 4h10v6a5 5 0 0 1-10 0V4ZM7 6H3.500c0 3.500 1.300 5 4 5.300M17 6h3.500c0 3.500-1.300 5-4 5.300M12 15v3.500M8 20.500h8M9.500 18.500h5',
  league: 'M4 20V11h4v9M10 20V5h4v15M16 20v-6h4v6M2.500 20h19',
  cone: 'M12 4 6.500 19h11L12 4ZM4 19.500h16M9.900 10h4.200M8.300 14.500h7.400',
  lock: 'M6 11h12v9H6v-9ZM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  check: 'm5 12.500 4.500 4.500L19 7.500',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22, color, fill }: { name: IconName; size?: number; color: string; fill?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={PATHS[name]} stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" fill={fill ? color : 'none'} />
    </Svg>
  );
}
