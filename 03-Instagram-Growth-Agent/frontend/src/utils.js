import { useCallback, useEffect, useState } from 'react';

export const fmtNum = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('en-IN'));
export const fmtCompact = (n) =>
  n === null || n === undefined ? '—' : Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
export const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
export const fmtShortDate = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '');

export function fmtDuration(start, end) {
  if (!start) return '—';
  const s = Math.max(0, Math.round(((end ? new Date(end) : new Date()) - new Date(start)) / 1000));
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
}

export const stock = (seed, w = 800, h = 500) => `https://picsum.photos/seed/${encodeURIComponent(seed)}/${w}/${h}`;
export const isActive = (s) => s === 'queued' || s === 'running';

export function useAsync(fn, deps = []) {
  const [s, setS] = useState({ data: null, error: null, loading: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(() => {
    setS((x) => ({ ...x, loading: true }));
    return fn()
      .then((d) => setS({ data: d, error: null, loading: false }))
      .catch((e) => setS({ data: null, error: e.message, loading: false }));
  }, deps);
  useEffect(() => {
    reload();
  }, [reload]);
  return { ...s, reload };
}

export const brandText = (text = '') =>
  String(text).replace(/PRITHIVIRAJ(?:\s+AI)?\s+GROWTH\s+ENGINE/gi, (m) =>
    m === m.toUpperCase() ? 'MASTER GROWTH ENGINE' : 'Master Growth Engine'
  );

const ART_KNOWN_LIST = [
  'yge-overview-city', 'yge-profile-cover', 'yge-posts-gallery', 'yge-selected-lens', 'yge-analysis-desk', 'yge-audience-crowd',
  'yge-hashtag-neon', 'yge-competitor-chess', 'yge-engagement-talk', 'yge-distribution-roads', 'yge-followers-mountain',
  'yge-analytics-skyline', 'yge-optimize-sunrise', 'yge-master-summit', 'yge-history-library', 'yge-reports-notebook',
  'yge-experiments-lab', 'yge-automation-control', 'yge-reels-studio', 'yge-login-aurora', 'yge-avatar', 'yge-login-a', 'yge-login-b', 'yge-login-c', 'yge-login-d',
];
const ART_KNOWN = new Set(ART_KNOWN_LIST);
/** Local artwork (public/art). Maps every known seed to its exact image and hashes unknown seeds across the artwork pool. */
export function artUrl(seed = '') {
  if (ART_KNOWN.has(seed)) return `/art/${seed}.jpg`;
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `/art/${ART_KNOWN_LIST[h % ART_KNOWN_LIST.length]}.jpg`;
}