import { useState } from 'react';
import { FlaskConical, Loader2, Plus } from 'lucide-react';
import { api } from '../api';
import { Delta, Empty, ErrorNote } from '../components/Bits';
import PageHero from '../components/PageHero';
import { fmtDate, fmtNum, useAsync } from '../utils';

const METRICS = { followers_count: 'Followers', total_views: 'Views', total_likes: 'Likes', total_shares: 'Shares', total_saves: 'Saves', total_comments: 'Comments', reach_day: 'Reach (per day)', profile_views_day: 'Profile visits (per day)' };

export default function Experiments() {
  const { data, error, reload } = useAsync(api.experiments, []);
  const [f, setF] = useState({ title: '', hypothesis: '', metric: 'followers_count', duration_days: 7 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const create = async () => {
    setBusy(true); setErr('');
    try { await api.createExperiment({ ...f, duration_days: Number(f.duration_days) }); setF({ ...f, title: '', hypothesis: '' }); reload(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHero seed="yge-experiments-lab" icon={FlaskConical} title="Growth Experiments" subtitle="Try one change at a time (for example, a new posting time) and measure what happened." />
      <div className="card">
        <div className="card-head"><div><h3>Start an experiment</h3><p>The starting value is taken from your latest daily snapshot. Results come from later snapshots only.</p></div></div>
        <div className="row">
          <div className="field"><label htmlFor="t">What are you testing?</label><input id="t" className="input" placeholder="e.g. Post Reels at 7 PM for a week" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div className="field"><label htmlFor="m">Measure</label><select id="m" className="input" value={f.metric} onChange={(e) => setF({ ...f, metric: e.target.value })}>{Object.entries(METRICS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="field" style={{ maxWidth: 130, minWidth: 110 }}><label htmlFor="d">Days</label><input id="d" className="input" type="number" min="1" max="90" value={f.duration_days} onChange={(e) => setF({ ...f, duration_days: e.target.value })} /></div>
        </div>
        <div className="field" style={{ marginTop: 12 }}><label htmlFor="h">Hypothesis (optional)</label><input id="h" className="input" placeholder="What do you expect to happen, and why?" value={f.hypothesis} onChange={(e) => setF({ ...f, hypothesis: e.target.value })} /></div>
        <div style={{ marginTop: 14, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn primary" disabled={busy || !f.title.trim()} onClick={create}>{busy ? <Loader2 size={16} className="spin" /> : <Plus size={16} />} Start experiment</button>
          <ErrorNote msg={err} />
        </div>
      </div>
      <ErrorNote msg={error} />
      {data && !data.length && <Empty seed="yge-no-experiments" title="No experiments yet">Start with one small, clear change. Run it for at least 7 days before judging.</Empty>}
      <div className="grid g2">
        {(data || []).map((e) => {
          const r = e.result; const p = e.progress;
          return (
            <div key={e.id} className="card">
              <div className="card-head" style={{ marginBottom: 8 }}>
                <div><h3>{e.title}</h3><p>{METRICS[e.metric] || e.metric} · {e.duration_days} days from {fmtDate(e.start_date)}</p></div>
                <span className={`pill ${e.status === 'running' ? 'running' : e.status === 'completed' ? 'approved' : ''}`}><i className="dot" />{e.status}</span>
              </div>
              {e.hypothesis && <p style={{ margin: '0 0 10px', color: 'var(--muted)' }}>{e.hypothesis}</p>}
              <div className="metrics-row" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                <div><b>{fmtNum(e.baseline?.value)}</b><span>Start</span></div>
                <div><b>{fmtNum(r ? r.end_value : p?.current_value)}</b><span>{r ? 'End' : 'Now'}</span></div>
                <div><b><Delta change={r ? r.change : p?.change} pct={r?.pct} /></b><span>Change</span></div>
              </div>
              {r && <p style={{ color: 'var(--muted)', fontSize: 13, margin: '12px 0 0' }}>{r.note}</p>}
              {e.status === 'running' && <button className="btn sm bad" style={{ marginTop: 12 }} onClick={() => api.cancelExperiment(e.id).then(reload)}>Cancel</button>}
            </div>
          );
        })}
      </div>
    </>
  );
}