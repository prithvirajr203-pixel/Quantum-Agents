import { useState } from 'react';
import { FileText, Loader2, Moon, Sun } from 'lucide-react';
import { api } from '../api';
import { Empty, ErrorNote, Markdown, Skeleton } from '../components/Bits';
import PageHero from '../components/PageHero';
import { CopyBtn } from '../components/Report';
import { fmtDate, fmtDateTime, useAsync } from '../utils';

export default function Reports() {
  const { data, loading, error, reload } = useAsync(api.reports, []);
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const cur = (data || []).find((r) => r.id === pick) || (data || [])[0];

  const make = async (kind) => {
    setBusy(kind); setErr('');
    try { const r = await api.generateReport(kind); setPick(r.id); await reload(); } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  return (
    <>
      <PageHero seed="yge-reports-notebook" icon={FileText} title="Daily Reports" subtitle="Morning briefing and evening report, built only from metrics actually retrieved from Instagram.">
        <button className="btn glass" disabled={!!busy} onClick={() => make('morning')}>{busy === 'morning' ? <Loader2 size={16} className="spin" /> : <Sun size={16} />} Morning briefing</button>
        <button className="btn glass" disabled={!!busy} onClick={() => make('evening')}>{busy === 'evening' ? <Loader2 size={16} className="spin" /> : <Moon size={16} />} Evening report</button>
      </PageHero>
      <ErrorNote msg={error || err} />
      {loading && <Skeleton h={300} />}
      {data && !data.length && <Empty seed="yge-no-reports" title="No reports yet">Reports are generated automatically at the morning and evening times set in Automation Monitoring. You can also generate one now with the buttons above.</Empty>}
      {cur && (
        <div className="grid g-main">
          <div className="card">
            <div className="card-head"><div><h3>{cur.kind === 'morning' ? 'Morning briefing' : 'Daily report'} · {fmtDate(cur.report_date)}</h3><p>Generated {fmtDateTime(cur.created_at)}</p></div><CopyBtn text={cur.markdown} label="Copy report" /></div>
            <Markdown>{cur.markdown}</Markdown>
          </div>
          <div className="card">
            <div className="card-head"><div><h3>History</h3></div></div>
            {data.map((r) => (
              <div key={r.id} className={r.id === cur.id ? 'run-row row-selected' : 'run-row'} style={{ cursor: 'pointer' }} onClick={() => setPick(r.id)}>
                <div className="grow"><b>{fmtDate(r.report_date)}</b><small>{r.kind === 'morning' ? 'Morning briefing' : 'Evening report'}</small></div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}