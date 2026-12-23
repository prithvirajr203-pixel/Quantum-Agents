import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Check, ExternalLink, Eye, Heart, Loader2, MessageCircle, Play, ScanSearch, Share2 } from 'lucide-react';
import { api } from '../api';
import { ErrorNote, StatusPill } from '../components/Bits';
import PageHero from '../components/PageHero';
import PostMedia, { Thumb } from '../components/PostMedia';
import Img from '../components/Img';
import { NAV } from '../nav';
import { useApp } from '../store';
import { fmtCompact, fmtDate, fmtDateTime, fmtDuration, isActive, useAsync } from '../utils';

export default function SelectedPost() {
  const { mediaId, runId, select } = useApp();
  const [input, setInput] = useState(mediaId);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [run, setRun] = useState(null);
  const [, tick] = useState(0);
  const posts = useAsync(api.posts, []);
  const history = useAsync(() => (mediaId ? api.postRuns(mediaId) : Promise.resolve([])), [mediaId, run?.status]);

  const preview = (posts.data || []).find((p) => p.media_id === input.trim());

  // poll the selected run
  useEffect(() => {
    if (!runId) { setRun(null); return; }
    let stop = false, t;
    const load = async () => {
      try {
        const r = await api.run(runId);
        if (stop) return;
        setRun(r); setErr('');
        if (isActive(r.status)) t = setTimeout(load, 5000);
      } catch (e) { if (!stop) { setErr(e.message); t = setTimeout(load, 10000); } }
    };
    load();
    return () => { stop = true; clearTimeout(t); };
  }, [runId]);

  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);

  const submit = async () => {
    setBusy(true); setErr('');
    try {
      const id = input.trim();
      const r = await api.createRun(id);
      select(id, r.id);
      setRun(null);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const active = isActive(run?.status);
  const firstPending = run?.steps?.findIndex((s) => !s.done);
  const boards = NAV.filter((n) => n.step);

  return (
    <>
      <PageHero seed="yge-selected-lens" icon={ScanSearch} title="Selected Post Analysis" subtitle="Enter a post ID, preview it, then run all 10 agents on that exact post." />
      <div className="grid g-main">
        <div className="card">
          <div className="card-head"><div><h3>1. Choose a post</h3><p>Type or paste a post ID, or tap a thumbnail.</p></div></div>
          {posts.data?.length > 0 && (
            <div className="picker" style={{ marginBottom: 14 }}>
              {posts.data.slice(0, 25).map((p) => (
                <button key={p.media_id} className={input.trim() === p.media_id ? 'on' : ''} onClick={() => setInput(p.media_id)} title={p.media_id}><Thumb post={p} /></button>
              ))}
            </div>
          )}
          <div className="row">
            <div className="field"><label htmlFor="pid">Post ID</label>
              <input id="pid" className="input" placeholder="e.g. 18174710398399386" value={input} onChange={(e) => setInput(e.target.value)} inputMode="numeric" /></div>
            <button className="btn primary" disabled={busy || active || !/^\d{6,32}$/.test(input.trim())} onClick={submit} style={{ padding: '12px 22px' }}>
              {busy || active ? <Loader2 size={16} className="spin" /> : <Play size={16} />} {active ? 'Agents running…' : 'Run all agents'}
            </button>
          </div>
          <div style={{ marginTop: 10 }}><ErrorNote msg={err} /></div>

          <div className="preview" style={{ marginTop: 20 }}>
            <PostMedia post={preview || { media_id: input || 'preview' }} />
            <div>
              <h3>{preview ? 'Post preview' : 'Preview'}</h3>
              {preview ? (
                <>
                  <p style={{ color: 'var(--muted)', margin: '4px 0 10px' }}>{preview.media_type} · {fmtDate(preview.media_timestamp)}</p>
                  <p style={{ margin: 0 }}>{preview.caption || 'No caption'}</p>
                  <div className="metrics-row">
                    <div><b><Heart size={14} /> {fmtCompact(preview.like_count)}</b><span>Likes</span></div>
                    <div><b><MessageCircle size={14} /> {fmtCompact(preview.comments_count)}</b><span>Comments</span></div>
                    <div><b><Share2 size={14} /> {fmtCompact(preview.share_count)}</b><span>Shares</span></div>
                    <div><b><Bookmark size={14} /> {fmtCompact(preview.save_count)}</b><span>Saves</span></div>
                    <div><b><Eye size={14} /> {fmtCompact(preview.views_count)}</b><span>Views</span></div>
                  </div>
                  {preview.permalink && <a className="btn sm" style={{ marginTop: 14 }} href={preview.permalink} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open on Instagram</a>}
                </>
              ) : (
                <p style={{ color: 'var(--muted)' }}>{input.trim() ? 'This ID is not in the synced posts list, so no preview is available. You can still run it: n8n fetches the post live from Instagram.' : 'Pick a post to see its preview here.'}</p>
              )}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head"><div><h3>Run history for this post</h3><p>Tap a run to open its results.</p></div></div>
          {(history.data || []).map((r) => (
            <div key={r.id} className="run-row" style={{ cursor: 'pointer' }} onClick={() => select(mediaId, r.id)}>
              <div className="grow"><b>{fmtDateTime(r.created_at)}</b><small>{r.id === runId ? 'Currently open' : fmtDuration(r.started_at || r.created_at, r.completed_at)}</small></div>
              <StatusPill status={r.status} />
            </div>
          ))}
          {mediaId && history.data && !history.data.length && <p style={{ color: 'var(--muted)' }}>No runs for this post yet.</p>}
          {!mediaId && <p style={{ color: 'var(--muted)' }}>Run your first analysis to see history here.</p>}
        </div>
      </div>

      {run && (
        <div className="card">
          <div className="card-head"><div><h3>2. Agents progress</h3><p>Post {run.media_id} · started {fmtDateTime(run.started_at || run.created_at)} · {fmtDuration(run.started_at || run.created_at, run.completed_at)}</p></div><StatusPill status={run.status} /></div>
          <div className="run-head">
            <div className="ring" style={{ '--p': run.progress }}><div>{run.progress}%</div></div>
            <div style={{ flex: 1, minWidth: 240 }}>
              {active && <p style={{ margin: 0 }}>The 10 agents run one after another, so this takes several minutes. You can leave this page — progress is saved.</p>}
              {run.status === 'PENDING_HUMAN_APPROVAL' && <p style={{ margin: 0 }}>All agents finished. The Master Growth Report is waiting for your approval. No action has been taken on Instagram.</p>}
              {run.status === 'failed' && <div className="note err">Run failed: {run.error_message || 'unknown error'}</div>}
            </div>
          </div>
          <div className="stepper">
            {run.steps.map((s, i) => {
              const now = active && i === firstPending;
              return (
                <div key={s.key} className={`step ${s.done ? 'done' : now ? 'now' : ''}`}>
                  <span className="si">{s.done ? <Check size={15} /> : now ? <Loader2 size={15} className="spin" /> : i + 1}</span>
                  {s.label}<small>{s.done ? 'Done' : now ? 'Working' : 'Waiting'}</small>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {run && run.progress > 0 && (
        <div>
          <h3 style={{ fontSize: 20, marginBottom: 14 }}>3. Open the results</h3>
          <div className="grid g4">
            {boards.map((n) => (
              <Link key={n.to} to={n.to} className="tile" style={{ minHeight: 120 }}>
                <Img className="tile-img" seed={n.seed} w={500} h={320} alt="" />
                {run.results?.[n.step] && <span className="pill approved tile-state"><i className="dot" />Ready</span>}
                <div className="tile-body"><b><n.icon size={16} />{n.label}</b></div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
