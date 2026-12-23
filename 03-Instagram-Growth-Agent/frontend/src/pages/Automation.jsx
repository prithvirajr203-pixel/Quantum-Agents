import { useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Loader2, Save, XCircle } from 'lucide-react';
import { api } from '../api';
import { ErrorNote, Skeleton } from '../components/Bits';
import PageHero from '../components/PageHero';
import { fmtDateTime, useAsync } from '../utils';

const Light = ({ ok, warn, label, detail }) => (
  <div className="card" style={{ padding: 18 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700 }}>
      {ok ? <CheckCircle2 color="var(--up)" size={20} /> : warn ? <AlertTriangle color="var(--warn)" size={20} /> : <XCircle color="var(--down)" size={20} />} {label}
    </div>
    <div style={{ color: 'var(--muted)', fontSize: 13, marginTop: 6, wordBreak: 'break-word' }}>{detail}</div>
  </div>
);

export default function Automation() {
  const mon = useAsync(api.monitoring, []);
  const audit = useAsync(api.audit, []);
  const [s, setS] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (mon.data?.settings) setS((x) => x || mon.data.settings); }, [mon.data]);
  useEffect(() => { const t = setInterval(mon.reload, 30000); return () => clearInterval(t); }, [mon.reload]);

  const m = mon.data;
  const ig = m?.services.instagram;
  const done = (m?.runs_last_7_days?.PENDING_HUMAN_APPROVAL || 0) + (m?.runs_last_7_days?.APPROVED || 0) + (m?.runs_last_7_days?.REJECTED || 0);
  const save = async () => {
    setBusy(true); setMsg('');
    try {
      const body = { ...s };
      ['auto_max_age_hours', 'morning_hour', 'afternoon_hour', 'evening_hour', 'comment_minutes'].forEach((k) => { body[k] = Number(body[k]); });
      setS(await api.saveSettings(body)); setMsg('Saved. The schedule has been updated.'); mon.reload(); audit.reload();
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const hourSel = (k) => <select className="input" value={s[k]} onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })}>{hours.map((h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select>;

  return (
    <>
      <PageHero seed="yge-automation-control" icon={Activity} title="Automation Monitoring" subtitle="Is everything connected, what ran last, and what runs next." />
      <ErrorNote msg={mon.error} />
      {!m && <Skeleton h={160} />}
      {m && (
        <>
          <div className="grid g4">
            <Light ok label="Backend" detail="API is running" />
            <Light ok={m.services.n8n} label="n8n" detail={m.services.n8n ? 'Reachable' : 'Not reachable. Start n8n.'} />
            <Light ok={m.services.gemini} label="Gemini" detail={m.services.gemini ? 'API key configured' : 'GEMINI_API_KEY missing in .env'} />
            <Light ok={ig.status === 'ok' && !ig.stale} warn={ig.stale && ig.status !== 'error'} label="Instagram API"
              detail={ig.status === 'error' ? `Error: ${ig.message}. The access token may have expired. Refresh it and update the n8n credential.` : ig.stale ? 'No recent check. Is the Monitor workflow active in n8n?' : `Connected · checked ${ig.age_minutes} min ago`} />
          </div>
          <div className="note info">Instagram long-lived access tokens expire after about 60 days. When the Instagram card turns red, refresh the token and update the “Client Instagram Access Token” credential in n8n.</div>
          {m.new_posts_waiting > 0 && <div className="note">{m.new_posts_waiting} new post(s) detected and waiting. Auto-analysis is {m.settings.auto_analyze_new_posts ? 'on, they start when no run is active' : 'off: analyse them from the Overview page'}.</div>}

          <div className="grid g3">
            <div className="card"><div className="label" style={{ color: 'var(--muted)', fontWeight: 600 }}>Completed runs (7 days)</div><h2 style={{ fontSize: 34 }}>{done}</h2></div>
            <div className="card"><div className="label" style={{ color: 'var(--muted)', fontWeight: 600 }}>Failed runs (7 days)</div><h2 style={{ fontSize: 34, color: m.runs_last_7_days.failed ? 'var(--down)' : undefined }}>{m.runs_last_7_days.failed || 0}</h2></div>
            <div className="card"><div className="label" style={{ color: 'var(--muted)', fontWeight: 600 }}>Active run</div><h2 style={{ fontSize: 20, marginTop: 8 }}>{m.active_run ? <><Loader2 className="spin" size={18} /> Post {m.active_run.media_id}</> : 'None'}</h2><small style={{ color: 'var(--muted)' }}>Last sync snapshot: {m.last_sync?.snapshot_date || 'none yet'}</small></div>
          </div>

          <div className="grid g-main">
            <div className="card">
              <div className="card-head"><div><h3>Agents</h3><p>Last time each agent saved a result</p></div></div>
              <table className="t"><thead><tr><th>Agent</th><th>Last result saved</th></tr></thead>
                <tbody>{m.agents.map((a) => <tr key={a.label}><td><b>{a.label}</b></td><td>{a.last_run ? fmtDateTime(a.last_run) : 'Never'}</td></tr>)}</tbody></table>
            </div>
            <div className="card">
              <div className="card-head"><div><h3>Schedule and switches</h3><p>Times use the timezone below</p></div></div>
              {s && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 700 }}><input type="checkbox" checked={!!s.auto_analyze_new_posts} onChange={(e) => setS({ ...s, auto_analyze_new_posts: e.target.checked })} /> Analyse every new post automatically</label>
                  <div className="field"><label>Ignore new posts older than (hours)</label><input className="input" type="number" min="1" value={s.auto_max_age_hours} onChange={(e) => setS({ ...s, auto_max_age_hours: e.target.value })} /></div>
                  <div className="field"><label>Morning briefing</label>{hourSel('morning_hour')}</div>
                  <div className="field"><label>Afternoon comment check</label>{hourSel('afternoon_hour')}</div>
                  <div className="field"><label>Evening report</label>{hourSel('evening_hour')}</div>
                  <div className="field"><label>Comment analysis every (minutes)</label><input className="input" type="number" min="5" value={s.comment_minutes} onChange={(e) => setS({ ...s, comment_minutes: e.target.value })} /></div>
                  <div className="field"><label>Timezone</label><input className="input" value={s.timezone} onChange={(e) => setS({ ...s, timezone: e.target.value })} /></div>
                  <button className="btn primary" disabled={busy} onClick={save}>{busy ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Save settings</button>
                  {msg && <div className="note info">{msg}</div>}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <div className="card">
        <div className="card-head"><div><h3>Audit log</h3><p>Every action taken through the system</p></div></div>
        <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
          <table className="t"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
            <tbody>{(audit.data || []).map((a) => (
              <tr key={a.id}><td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(a.at)}</td><td>{a.actor}</td><td><b>{a.action}</b></td>
                <td style={{ color: 'var(--muted)', fontSize: 13, wordBreak: 'break-word' }}>{a.detail && Object.keys(a.detail).length ? JSON.stringify(a.detail).slice(0, 140) : '—'}</td></tr>
            ))}</tbody></table>
        </div>
      </div>
    </>
  );
}