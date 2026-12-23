import { useState } from 'react';
import { KeyRound, Loader2, LogOut, Rocket, ShieldCheck } from 'lucide-react';
import Img from '../components/Img';
import { useApp } from '../store';

/** The form itself - used on the first-time Connect screen and for Reconnect on the Account page. */
export function ConnectForm({ onDone, submitLabel = 'Connect Instagram' }) {
  const { connect } = useApp();
  const [accountId, setAccountId] = useState('');
  const [token, setToken] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      await connect(accountId, token);
      setToken('');                // do not keep the token in memory longer than needed
      onDone?.();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="field"><label htmlFor="igid">Instagram account ID</label>
        <input id="igid" className="input" inputMode="numeric" placeholder="e.g. 28416739337993172" required
          value={accountId} onChange={(e) => setAccountId(e.target.value)} autoComplete="off" /></div>
      <div className="field"><label htmlFor="igtk">Access token</label>
        <textarea id="igtk" className="input" rows={3} placeholder="IGAA..." required spellCheck={false} autoComplete="off"
          style={{ resize: 'vertical', fontFamily: 'ui-monospace, monospace', fontSize: 12.5 }}
          value={token} onChange={(e) => setToken(e.target.value)} /></div>
      {err && <div className="note err">{err}</div>}
      <button className="btn primary" disabled={busy} style={{ padding: 13 }}>
        {busy ? <Loader2 size={16} className="spin" /> : <KeyRound size={16} />} {busy ? 'Checking with Instagram…' : submitLabel}
      </button>
      <div className="note info" style={{ alignItems: 'center' }}>
        <ShieldCheck size={18} style={{ flex: 'none' }} />
        <span>Your token is checked with Instagram, then stored encrypted. It is never shown again, and you can disconnect (and delete your data) any time.</span>
      </div>
    </form>
  );
}

/** Full-screen first-time step: shown right after sign-up until an Instagram account is connected. */
export default function Connect() {
  const { email, logout } = useApp();
  return (
    <div className="login">
      <Img className="login-bg" seed="yge-login-aurora" w={1920} h={1080} alt="" />
      <div className="login-card" style={{ maxWidth: 500 }}>
        <div className="brand-mark" style={{ width: 54, height: 54 }}><Rocket size={26} /></div>
        <h1>Connect your Instagram</h1>
        <p>Paste your Instagram access token and account ID. We verify them with Instagram and open your profile right away.</p>
        <ConnectForm />
        <details style={{ marginTop: 16, fontSize: 13.5, color: 'var(--muted)' }}>
          <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Where do I find these?</summary>
          <ol style={{ paddingLeft: 18, lineHeight: 1.7 }}>
            <li>Use an Instagram <b>Business or Creator</b> account.</li>
            <li>In Meta for Developers, open your app → Instagram → API setup with Instagram login.</li>
            <li>Generate an access token for your account and copy it, together with the account ID shown next to it.</li>
            <li>Prefer a <b>long-lived</b> token (valid 60 days). We refresh it automatically before it runs out.</li>
          </ol>
        </details>
        <div style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, color: 'var(--muted)' }}>
          <span>Signed in as {email}</span>
          <button className="btn sm" onClick={logout}><LogOut size={14} /> Log out</button>
        </div>
      </div>
    </div>
  );
}