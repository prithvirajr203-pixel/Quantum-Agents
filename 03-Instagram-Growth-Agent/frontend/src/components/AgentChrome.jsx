import { Link } from 'react-router-dom';
import { Loader2, Play, Sparkles } from 'lucide-react';
import { fmtDateTime, isActive } from '../utils';
import { CopyBtn, RunBar } from './Report';
import { Empty, ErrorNote, Markdown, Skeleton } from './Bits';

/**
 * Shared agent workspace scaffold: renders RunBar + live state banner (loading, running,
 * error, or empty prompt) and passes parsed run/post context to the bespoke workspace body.
 */
export function AgentWorkspaceBody({ st, stepKey, agentLabel, emptyTitle, children }) {
  const { mediaId, run, loading, error } = st;

  if (!mediaId) {
    return (
      <Empty seed="yge-selected-lens" title={emptyTitle || `Select an Instagram post for ${agentLabel}`}>
        Pick any post in <b>Selected Post Analysis</b> or from your synced gallery to activate the <b>{agentLabel}</b> workspace.
        <br />
        <Link className="btn primary" to="/selected" style={{ marginTop: 16 }}>
          <Play size={15} /> Go to Selected Post Analysis
        </Link>
      </Empty>
    );
  }

  const res = run?.results?.[stepKey];

  return (
    <>
      <RunBar st={st} />
      {loading && <Skeleton h={240} />}
      {error && <ErrorNote msg={error} />}

      {!loading && !error && !run && (
        <div className="card empty">
          <Sparkles size={26} color="#f472b6" style={{ margin: '0 auto 10px' }} />
          <h3>No run saved yet for Post {mediaId}</h3>
          <p>Run the 10-agent Instagram pipeline on this post so {agentLabel} can populate live insights.</p>
          <Link className="btn primary" to="/selected" style={{ marginTop: 8 }}>
            <Play size={15} /> Run all agents
          </Link>
        </div>
      )}

      {!loading && !error && run && isActive(run.status) && !res?.text && (
        <div className="card empty">
          <Loader2 className="spin" size={28} color="#f472b6" style={{ margin: '0 auto 12px' }} />
          <h3>{agentLabel} is analyzing Post {mediaId}</h3>
          <p>Workflow status: <b>{run.status}</b> · {run.progress}% complete. Refreshing automatically…</p>
        </div>
      )}

      {!loading && !error && run?.status === 'failed' && !res?.text && (
        <ErrorNote msg={`Run failed: ${run.error_message || 'unknown error'}. Check Workflow History.`} />
      )}

      {children({ run, res, text: res?.text || '' })}

      {res?.text && (
        <details className="card agent-full-md">
          <summary className="agent-md-summary">
            <div>
              <b>Full {agentLabel} Report</b>
              <span>Generated {fmtDateTime(res.created_at)} · AI recommendation based on your real Instagram data</span>
            </div>
            <CopyBtn text={res.text} label="Copy full brief" />
          </summary>
          <div style={{ marginTop: 18 }}>
            <Markdown>{res.text}</Markdown>
          </div>
        </details>
      )}
    </>
  );
}

export function InsightListCard({ icon: Icon, title, subtitle, items, emptyText, accent = 'rose' }) {
  return (
    <div className={`card insight-card accent-${accent}`}>
      <div className="card-head" style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {Icon && <span className={`insight-ico ${accent}`}><Icon size={17} /></span>}
          <div>
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
        </div>
      </div>
      {items?.length ? (
        <ul className="insight-list">
          {items.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      ) : (
        <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13.5 }}>{emptyText || 'Not reported in this run yet.'}</p>
      )}
    </div>
  );
}
