import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export interface ListSort {
  key: string;
  dir: 'asc' | 'desc';
}

const SEARCH_PARAM = 'search';
const SORT_PARAM = 'sort';
const DIR_PARAM = 'dir';
const PAGE_PARAM = 'page';
const SEPARATOR = '\u0001';

export function useListUrlState<F extends object>(
  empty: F,
  paramNames: { [K in keyof F]: string },
) {
  const location = useLocation();
  const navigate = useNavigate();
  const latest = useRef(location.search);
  const pathRef = useRef(location.pathname);
  const stateRef = useRef<unknown>(location.state);
  latest.current = location.search;
  pathRef.current = location.pathname;
  stateRef.current = location.state;

  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const fieldKeys = useMemo(() => Object.keys(paramNames) as (keyof F & string)[], [paramNames]);

  const term = params.get(SEARCH_PARAM) ?? '';
  const filterSig = fieldKeys.map((k) => params.get(paramNames[k]) ?? '').join(SEPARATOR);
  const sortKey = params.get(SORT_PARAM) ?? '';
  const sortDir = params.get(DIR_PARAM) === 'desc' ? 'desc' : 'asc';
  const pageParam = Number(params.get(PAGE_PARAM));

  const filters = useMemo(() => {
    const values = filterSig.split(SEPARATOR);
    const out: Record<string, string> = { ...(empty as Record<string, string>) };
    fieldKeys.forEach((k, i) => {
      out[k] = values[i] ?? '';
    });
    return out as unknown as F;
  }, [filterSig, fieldKeys, empty]);

  const sort = useMemo<ListSort | null>(
    () => (sortKey ? { key: sortKey, dir: sortDir } : null),
    [sortKey, sortDir],
  );

  const page = Number.isInteger(pageParam) && pageParam > 1 ? pageParam - 1 : 0;

  const write = useCallback(
    (mutate: (next: URLSearchParams) => void) => {
      const next = new URLSearchParams(latest.current);
      mutate(next);
      const raw = next.toString();
      const search = raw ? `?${raw}` : '';
      if (search === latest.current) return;
      latest.current = search;
      navigate(
        { pathname: pathRef.current, search },
        { replace: true, state: stateRef.current },
      );
    },
    [navigate],
  );

  const setFilters = useCallback(
    (next: F) => {
      write((p) => {
        fieldKeys.forEach((k) => {
          const value = (next as Record<string, string>)[k] ?? '';
          if (value) p.set(paramNames[k], value);
          else p.delete(paramNames[k]);
        });
        p.delete(PAGE_PARAM);
      });
    },
    [write, fieldKeys, paramNames],
  );

  const setSort = useCallback(
    (next: ListSort | null) => {
      write((p) => {
        if (next) {
          p.set(SORT_PARAM, next.key);
          p.set(DIR_PARAM, next.dir);
        } else {
          p.delete(SORT_PARAM);
          p.delete(DIR_PARAM);
        }
        p.delete(PAGE_PARAM);
      });
    },
    [write],
  );

  const setPage = useCallback(
    (next: number) => {
      write((p) => {
        if (next > 0) p.set(PAGE_PARAM, String(next + 1));
        else p.delete(PAGE_PARAM);
      });
    },
    [write],
  );

  const [input, setInput] = useState(term);
  const seen = useRef(term);

  useEffect(() => {
    if (term === seen.current) return;
    seen.current = term;
    setInput(term);
  }, [term]);

  const submit = useCallback(
    (next: string) => {
      seen.current = next;
      setInput(next);
      write((p) => {
        if (next.trim()) p.set(SEARCH_PARAM, next);
        else p.delete(SEARCH_PARAM);
        p.delete(PAGE_PARAM);
      });
    },
    [write],
  );

  const hasCriteria = term.trim() !== '' || filterSig.split(SEPARATOR).some((v) => v !== '');

  const criteria = useMemo(() => {
    const out = new URLSearchParams();
    if (term.trim()) out.set(SEARCH_PARAM, term);
    fieldKeys.forEach((k, i) => {
      const value = filterSig.split(SEPARATOR)[i];
      if (value) out.set(paramNames[k], value);
    });
    return out.toString();
  }, [term, filterSig, fieldKeys, paramNames]);

  const searchHref = useMemo(() => {
    const out = new URLSearchParams(criteria);
    if (sortKey) {
      out.set(SORT_PARAM, sortKey);
      out.set(DIR_PARAM, sortDir);
    }
    const raw = out.toString();
    return `${location.pathname}${raw ? `?${raw}` : ''}`;
  }, [criteria, sortKey, sortDir, location.pathname]);

  return {
    term,
    input,
    setInput,
    submit,
    filters,
    setFilters,
    sort,
    setSort,
    page,
    setPage,
    params,
    hasCriteria,
    criteria,
    searchHref,
  };
}
