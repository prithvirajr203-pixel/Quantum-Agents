import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Loader2, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../store';
import { brandText, fmtDateTime, isActive } from '../utils';
import { Empty, ErrorNote, Markdown, Skeleton, StatusPill } from './Bits';
import { Thumb } from './PostMedia';

/** Loads the selected post + its runs + the chosen run (polls while running). */
export function useSelectedRun() {
  const { mediaId, runId, select } = useApp();
  const [st, setSt] = useState({ post: null, runs: [], run: null, loading: !!mediaId, error: null });

  const load = useCallback(async () => {
    if (!mediaId) return setSt((s) => ({ ...s, loading: false }));
    try {
      const [post, runs] = await Promise.all([api.post(mediaId).catch(() => null), api.postRuns(mediaId)]);
      const rid = runs.find((r) => r.id === runId)?.id || runs[0]?.id;
      const run = rid ? await api.run(rid) : null;
      if (rid && rid !== runId) select(mediaId, rid);
      setSt({ post, runs, run, loading: false, error: null });
    } catch (e) {
      setSt((s) => ({ ...s, loading: false, error: e.message }));
    }
  }, [mediaId, runId, select]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!isActive(st.run?.status)) return;
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, [st.run?.status, load]);
  return { ...st, reload: load, mediaId };
}

export function RunBar({ st }) {
  const { select } = useApp();
  const { post, runs, run, mediaId } = st;
  return (
    <div className="card runbar">
      <Thumb post={post || { media_id: mediaId }} />
      <div className="meta">
        <b>Post {mediaId}</b>
        <span>{post?.caption || 'Caption not available'}</span>
      </div>
      {runs.length > 0 && (
        <select className="input" style={{ width: 'auto', maxWidth: 270 }} value={run?.id || ''} onChange={(e) => select(mediaId, e.target.value)} aria-label="Choose run">
          {runs.map((r) => <option key={r.id} value={r.id}>{fmtDateTime(r.created_at)} · {r.status}</option>)}
        </select>
      )}
      {run && <StatusPill status={run.status} />}
      <button className="btn sm" onClick={st.reload}><RefreshCw size={14} /> Refresh</button>
    </div>
  );
}

export function CopyBtn({ text, label = 'Copy' }) {
  const [ok, setOk] = useState(false);
  return (
    <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(brandText(text || '')); setOk(true); setTimeout(() => setOk(false), 1400); }}>
      {ok ? <Check size={14} /> : <Copy size={14} />} {ok ? 'Copied' : label}
    </button>
  );
}

export function ReportBody({ st, stepKey }) {
  const { run, loading, error } = st;
  if (loading) return <Skeleton h={260} />;
  if (error) return <ErrorNote msg={error} />;
  const res = run?.results?.[stepKey];
  if (res?.text) {
    return (
      <div className="card">
        <div className="card-head">
          <div><h3>Agent report</h3><p>Generated {fmtDateTime(res.created_at)} · AI-generated recommendation, not a measured result</p></div>
          <CopyBtn text={res.text} label="Copy report" />
        </div>
        <Markdown>{res.text}</Markdown>
      </div>
    );
  }
  if (isActive(run?.status)) {
    return (
      <div className="card empty"><Loader2 className="spin" size={28} />
        <h3>This agent is still working</h3>
        <p>The run is {run.status}. This page refreshes automatically — {run.progress}% complete.</p>
      </div>
    );
  }
  if (run?.status === 'failed') return <ErrorNote msg={`Run failed: ${run.error_message || 'unknown error'}. Check Workflow History.`} />;
  return <Empty title="No report for this agent yet">The run finished without saving this report. Run the analysis again from Selected Post Analysis.</Empty>;
}

/** Whole page body for an agent board. */
export default function RunReport({ stepKey, banner }) {
  const st = useSelectedRun();
  if (!st.mediaId) {
    return <Empty seed="yge-pick-post" title="Select a post first">Choose a post and run the agents — the results then appear here. <br /><Link className="btn primary" to="/selected" style={{ marginTop: 14 }}>Go to Selected Post Analysis</Link></Empty>;
  }
  if (!st.loading && !st.run && !st.error) {
    return <Empty seed="yge-no-run" title="No analysis yet for this post">Post {st.mediaId} has not been analysed. <br /><Link className="btn primary" to="/selected" style={{ marginTop: 14 }}>Run all agents</Link></Empty>;
  }
  return (
    <>
      <RunBar st={st} />
      {banner && st.run && banner(st.run, st.reload)}
      <ReportBody st={st} stepKey={stepKey} />
    </>
  );
}
