import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Loads data with fn() and keeps loading / error state.
 * reload({ silent: true }) refreshes without showing the spinner (used for live updates).
 */
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const reload = useCallback(async ({ silent = false } = {}) => {
    const my = ++seq.current;
    if (!silent) setState(s => ({ ...s, loading: true, error: null }));
    try {
      const data = await fnRef.current();
      if (my === seq.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (my === seq.current) setState(s => ({ data: silent ? s.data : null, error, loading: false }));
    }
  }, []);

  useEffect(() => { reload(); return () => { seq.current++; }; }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  const setData = useCallback(updater => setState(s => ({ ...s, data: typeof updater === 'function' ? updater(s.data) : updater })), []);
  return { ...state, reload, setData };
}

export function useDebounced(fn, ms) {
  const t = useRef();
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => () => clearTimeout(t.current), []);
  return useCallback((...a) => { clearTimeout(t.current); t.current = setTimeout(() => ref.current(...a), ms); }, [ms]);
}

export function useDocumentTitle(title) {
  useEffect(() => {
    const prev = document.title;
    document.title = title ? `${title} · Bracketline` : 'Bracketline · Tournament management';
    return () => { document.title = prev; };
  }, [title]);
}
