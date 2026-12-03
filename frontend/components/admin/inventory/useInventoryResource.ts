import { useCallback, useEffect, useRef, useState } from "react";

/** Independent inventory reads retain only data belonging to the current query. */
export function useInventoryResource<T>(key: string | null, read: () => Promise<T>, failureMessage: string) {
  const current = useRef({ key, read, failureMessage });
  current.current = { key, read, failureMessage };
  const generation = useRef(0);
  const mounted = useRef(false);
  const [state, setState] = useState<{ key: string | null; data?: T; loading: boolean; error: string | null }>({
    key, loading: key !== null, error: null,
  });

  const reload = useCallback(async () => {
    if (!mounted.current || key === null || current.current.key !== key) return;
    const request = ++generation.current;
    setState((previous) => ({ key, data: previous.key === key ? previous.data : undefined, loading: true, error: null }));
    try {
      const data = await current.current.read();
      if (generation.current === request && current.current.key === key) {
        setState({ key, data, loading: false, error: null });
      }
    } catch (error) {
      if (generation.current === request && current.current.key === key) {
        setState((previous) => ({
          ...previous, loading: false, error: error instanceof Error ? error.message : current.current.failureMessage,
        }));
      }
    }
  }, [key]);

  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => { mounted.current = false; generation.current += 1; };
  }, [reload]);

  const matches = state.key === key;
  const data = matches && key !== null ? state.data : undefined;
  const loading = key !== null && (!matches || state.loading);
  const error = matches ? state.error : null;
  return { data, loading, error, ready: data !== undefined && !loading && !error, reload };
}
