import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokenStore } from './api';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

// per-user UI state: must never leak to the next person who signs in on the same browser
const clearUserState = () => ['yge_media', 'yge_run', 'yge_email'].forEach((k) => localStorage.removeItem(k));

export function AppProvider({ children }) {
  const [token, setToken] = useState(tokenStore.get());
  const [email, setEmail] = useState(localStorage.getItem('yge_email') || '');
  const [mediaId, setMediaId] = useState(localStorage.getItem('yge_media') || '');
  const [runId, setRunId] = useState(localStorage.getItem('yge_run') || '');
  const [connection, setConnection] = useState(null);   // null = not connected yet
  const [isAdmin, setIsAdmin] = useState(false);
  const [appName] = useState('Master Growth Engine');
  const [ready, setReady] = useState(!tokenStore.get()); // false while we ask the backend who this user is

  useEffect(() => { document.title = appName; }, [appName]);

  const reset = useCallback(() => {
    clearUserState();
    setMediaId(''); setRunId(''); setEmail(''); setConnection(null); setIsAdmin(false);
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const d = await api.me();
      setEmail(d.email || '');
      setIsAdmin(!!d.is_admin);
      setConnection(d.connection || null);
    } catch { /* a 401 already logs the user out */ } finally { setReady(true); }
  }, []);

  useEffect(() => {
    const out = () => { reset(); setToken(''); setReady(true); };
    const noConn = () => refreshMe();
    window.addEventListener('yge-logout', out);
    window.addEventListener('yge-no-connection', noConn);
    return () => { window.removeEventListener('yge-logout', out); window.removeEventListener('yge-no-connection', noConn); };
  }, [reset, refreshMe]);

  useEffect(() => { if (token) refreshMe(); }, [token, refreshMe]);

  // right after connecting, posts/insights/comments sync in the background -> poll until it finishes
  useEffect(() => {
    if (!token || !connection || connection.status !== 'active' || connection.last_synced_at) return undefined;
    let n = 0;
    const t = setInterval(async () => {
      n += 1;
      try { const c = await api.connection(); if (c) setConnection(c); if (!c || c.last_synced_at || c.status !== 'active') clearInterval(t); } catch { /* retry */ }
      if (n > 45) clearInterval(t);
    }, 4000);
    return () => clearInterval(t);
  }, [token, connection]);

  const startSession = useCallback((d) => {
    const prev = localStorage.getItem('yge_email');
    if (prev && prev !== d.email) clearUserState();   // different person on this browser
    tokenStore.set(d.access_token);
    localStorage.setItem('yge_email', d.email);
    setEmail(d.email);
    setReady(false);
    setToken(d.access_token);
  }, []);

  const login = useCallback(async (e, p) => startSession(await api.login(e, p)), [startSession]);
  const signup = useCallback(async (e, p, code) => startSession(await api.signup(e, p, code)), [startSession]);

  const logout = useCallback(() => {
    tokenStore.clear();
    reset();
    setToken('');
  }, [reset]);

  const connect = useCallback(async (accountId, accessToken) => {
    const c = await api.connect(accountId, accessToken);
    localStorage.removeItem('yge_media'); localStorage.removeItem('yge_run');
    setMediaId(''); setRunId('');
    setConnection(c);
    return c;
  }, []);

  const disconnect = useCallback(async (deleteData) => {
    await api.disconnect(deleteData);
    localStorage.removeItem('yge_media'); localStorage.removeItem('yge_run');
    setMediaId(''); setRunId('');
    setConnection(null);
  }, []);

  const select = useCallback((m, r = '') => {
    localStorage.setItem('yge_media', m || '');
    localStorage.setItem('yge_run', r || '');
    setMediaId(m || '');
    setRunId(r || '');
  }, []);

  const value = useMemo(
    () => ({ token, ready, email, isAdmin, appName, connection, setConnection, mediaId, runId, login, signup, logout, connect, disconnect, refreshMe, select }),
    [token, ready, email, isAdmin, appName, connection, mediaId, runId, login, signup, logout, connect, disconnect, refreshMe, select],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}