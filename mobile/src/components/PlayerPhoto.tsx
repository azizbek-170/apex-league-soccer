import { useState, type ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { photoSource } from '@/api/client';

type Props = {
  url: string | null | undefined;
  size: number;
  /** Rasm yo'q, yuklanayotgan yoki yuklanmagan paytda ko'rinadigan sprite. */
  fallback: ReactNode;
  name?: string;
};

/**
 * Futbolchi rasmi. Sprite doim ostida turadi; rasm yuklangach ustini yopadi.
 * Rasm yo'q yoki xato bo'lsa sprite qoladi, shuning uchun ilova kutib qotmaydi.
 */
export function PlayerPhoto({ url, size, fallback, name }: Props) {
  const src = photoSource(url);
  const [state, setState] = useState<{ src: string | null; status: 'loading' | 'ok' | 'error' }>({ src, status: 'loading' });
  const current = state.src === src ? state.status : 'loading';
  if (state.src !== src) setState({ src, status: 'loading' });

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {current !== 'ok' ? fallback : null}
      {src && current !== 'error' ? (
        <Image
          source={{ uri: src }}
          style={[StyleSheet.absoluteFill, { width: size, height: size, opacity: current === 'ok' ? 1 : 0 }]}
          resizeMode="cover"
          onLoad={() => setState({ src, status: 'ok' })}
          onError={() => setState({ src, status: 'error' })}
          accessibilityLabel={name}
        />
      ) : null}
    </View>
  );
}
