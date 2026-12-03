import { useCallback, useEffect, useRef, useState } from 'react';

/** Jednoduché načítanie dát s možnosťou obnovy. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | undefined; loading: boolean; error: string | null; reload: () => Promise<void>; setData: (v: T) => void } {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const my = ++seq.current;
    try {
      const v = await fnRef.current();
      if (my === seq.current) { setData(v); setError(null); }
    } catch (e) {
      if (my === seq.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, []);
  useEffect(() => { setLoading(true); void reload(); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, loading, error, reload, setData };
}

/** Oneskorené uloženie (napr. pri písaní do poľa) */
export function useDebounced<T extends unknown[]>(fn: (...a: T) => void, ms = 500) {
  const t = useRef<number>();
  const f = useRef(fn);
  f.current = fn;
  useEffect(() => () => window.clearTimeout(t.current), []);
  return useCallback((...a: T) => {
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => f.current(...a), ms);
  }, [ms]);
}

export function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const h = () => setM(mq.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [q]);
  return m;
}
