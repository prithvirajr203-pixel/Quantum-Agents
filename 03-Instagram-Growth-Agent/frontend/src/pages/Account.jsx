import { useState } from 'react';
import { CheckCircle2, Link2Off, Loader2, RefreshCw, Settings, TriangleAlert } from 'lucide-react';
import { api } from '../api';
import { ErrorNote } from '../components/Bits';
import PageHero from '../components/PageHero';
import { useApp } from '../store';
import { fmtDateTime } from '../utils';
import { ConnectForm } from './Connect';

export default function Account() {
  const { email, connection, setConnection, disconnect } = useApp();
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [reconnect, setReconnect] = useState(connection?.status === 'error');
  const [confirm, setConfirm] = useState(false);
  const [wipe, setWipe] = useState(false);
  const ok = connection?.status === 'active';

  const sync = async () => {
    setBusy('sync'); setErr(''); setMsg('');
    try {
      const d = await api.syncNow();
      if (d.connection) setConnection(d.connection);
      d.result?.ok ? setMsg(`Synced ${d.result.posts} posts and ${d.result.comments} comments.`) : setErr(d.result?.error || d.result?.note || 'Sync failed');
    } catch (x) { setErr(x.message); } finally { setBusy(''); }
  };
  const doDisconnect = async () => {
    setBusy('disc'); setErr('');
    try { await disconnect(wipe); } catch (x) { setErr(x.message); setBusy(''); }
  };

  return (
    <>
      <PageHero seed="yge-account-desk" icon={Settings} title="Account" subtitle="Your login and the Instagram account connected to it" />
      <ErrorNote msg={err} />
      {msg && <div className="note info">{msg}</div>}

      <div className="card" style={{ display: 'grid', gap: 14 }}>
        <div className="card-head" style={{ marginBottom: 0 }}>
          <div><h3>@{connection?.username || '—'}</h3><p>Instagram account ID {connection?.account_id}</p></div>
          <span className={`pill ${ok ? 'approved' : 'failed'}`}><i className="dot" />{ok ? 'Connected' : 'Needs attention'}</span>
        </div>
        {!ok && connection?.last_error && (
          <div className="note err"><TriangleAlert size={18} style={{ flex: 'none' }} /><span>{connection.last_error}</span></div>
        )}
        <div className="mini-stats">
          <div><b>{email}</b><span>Signed in as</span></div>
          <div><b>…{connection?.token_last4 || '----'}</b><span>Token (last 4)</span></div>
          <div><b>{connection?.last_synced_at ? fmtDateTime(connection.last_synced_at) : 'Syncing…'}</b><span>Last sync</span></div>
          <div><b>{fmtDateTime(connection?.connected_at)}</b><span>Connected</span></div>
        </div>
        <div className="toolbar" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn" onClick={sync} disabled={!!busy || !ok}>{busy === 'sync' ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />} Sync now</button>
          <button className="btn" onClick={() => setReconnect((v) => !v)}><CheckCircle2 size={15} /> {reconnect ? 'Cancel' : 'Update token / Reconnect'}</button>
          <button className="btn bad" onClick={() => setConfirm((v) => !v)}><Link2Off size={15} /> Disconnect</button>
        </div>
      </div>

      {reconnect && (
        <div className="card" style={{ maxWidth: 560 }}>
          <h3 style={{ marginBottom: 12 }}>Paste a new token</h3>
          <ConnectForm submitLabel="Save and reconnect" onDone={() => { setReconnect(false); setMsg('Reconnected. Syncing your latest data…'); }} />
        </div>
      )}

      {confirm && (
        <div className="card" style={{ maxWidth: 560, display: 'grid', gap: 12 }}>
          <h3>Disconnect @{connection?.username}?</h3>
          <p style={{ margin: 0, color: 'var(--muted)' }}>We delete the stored token right now. Nothing is posted or changed on Instagram.</p>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
            <input type="checkbox" checked={wipe} onChange={(e) => setWipe(e.target.checked)} />
            Also delete all my synced posts, snapshots, comments and growth reports
          </label>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn bad" onClick={doDisconnect} disabled={!!busy}>{busy === 'disc' && <Loader2 size={15} className="spin" />} Yes, disconnect</button>
            <button className="btn" onClick={() => setConfirm(false)}>Keep connected</button>
          </div>
        </div>
      )}
    </>
  );
}