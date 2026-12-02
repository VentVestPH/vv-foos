import { useEffect, useRef } from 'react';
import { useRecentlyViewed } from './useRecentlyViewed';

const SAVE_DELAY_MS = 800;
const LABEL_MAX = 90;

interface RecordSearchOptions {
  type: string;
  active: boolean;
  criteria: string;
  href: string;
  label: string;
}

export function useRecordSearch({ type, active, criteria, href, label }: RecordSearchOptions) {
  const { record } = useRecentlyViewed();
  const recordRef = useRef(record);
  recordRef.current = record;
  const labelRef = useRef(label);
  labelRef.current = label;

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => {
      const text = labelRef.current;
      recordRef.current({
        type,
        id: criteria,
        label: text.length > LABEL_MAX ? `${text.slice(0, LABEL_MAX - 1)}…` : text,
        href,
      });
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [type, active, criteria, href]);
}
