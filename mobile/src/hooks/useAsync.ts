import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/api/client';

export type AsyncState<T> = {
  data: T | undefined;
  loading: boolean;
  error: ApiError | null;
  reload: () => Promise<void>;
  setData: (d: T) => void;
};

/** Oddiy so'rov hook'i: loading / error / data holatlari va ekranga qaytganda yangilash. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = [], refreshOnFocus = true): AsyncState<T> {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  const first = useRef(true);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fnRef.current());
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError('unknown', 0));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // so'rovni boshlash: loading holatini shu yerda yoqish kutilgan xatti-harakat
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      if (refreshOnFocus) reload();
    }, [reload, refreshOnFocus]),
  );

  return { data, loading, error, reload, setData };
}
