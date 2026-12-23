import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, History as HistoryIcon } from 'lucide-react';
import { api } from '../api';
import { Empty, ErrorNote, Skeleton, StatusPill } from '../components/Bits';
import PageHero from '../components/PageHero';
import { Thumb } from '../components/PostMedia';
import { useApp } from '../store';
import { fmtDateTime, fmtDuration, isActive, useAsync } from '../utils';

export default function History() {
  const { data, loading, error, reload } = useAsync(() => api.runs(100), []);
  const { select } = useApp();
  const nav = useNavigate();
  const [filter, setFilter] = useState('all');
  const anyActive = (data || []).some((r) => isActive(r.status));
  useEffect(() => { if (!anyActive) return; const t = setInterval(reload, 10000); return () => clearInterval(t); }, [anyActive, reload]);
  const rows = (data || []).filter((r) => filter === 'all' || r.status === filter);
  return (
    <>
      <PageHero seed="yge-history-library" icon={HistoryIcon} title="Workflow History" subtitle="Every post you have analysed, with its status and run time." />
      <div className="chips">{['all', 'running', 'PENDING_HUMAN_APPROVAL', 'APPROVED', 'REJECTED', 'failed'].map((f) => <button key={f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>{f === 'all' ? 'All' : f.replaceAll('_', ' ').toLowerCase()}</button>)}</div>
      <ErrorNote msg={error} />
      {loading && !data && <Skeleton h={240} />}
      {data && !rows.length && <Empty seed="yge-no-history" title="No runs yet">When you run agents on a post, each run is listed here.</Empty>}
      {rows.length > 0 && (
        <div className="card table-wrap">
          <table className="t">
            <thead><tr><th>Post</th><th>Post ID</th><th>Started</th><th>Duration</th><th>Status</th><th>Details</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Thumb post={r.post || { media_id: r.media_id }} /></td>
                  <td><code>{r.media_id}</code></td>
                  <td>{fmtDateTime(r.created_at)}</td>
                  <td>{fmtDuration(r.started_at || r.created_at, r.completed_at)}</td>
                  <td><StatusPill status={r.status} /></td>
                  <td style={{ maxWidth: 260, color: 'var(--muted)', fontSize: 13 }}>{r.error_message || (r.n8n_execution_id ? `n8n execution ${r.n8n_execution_id}` : '—')}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn sm" onClick={() => { select(r.media_id, r.id); nav('/master'); }}>Open <ExternalLink size={13} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
