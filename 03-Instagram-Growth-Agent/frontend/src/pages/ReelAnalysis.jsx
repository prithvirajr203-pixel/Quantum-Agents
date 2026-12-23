import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Film, Loader2, Play, Sparkles } from 'lucide-react';
import { api } from '../api';
import { Empty, ErrorNote, Skeleton } from '../components/Bits';
import PageHero from '../components/PageHero';
import PostMedia, { Thumb } from '../components/PostMedia';
import { CopyBtn } from '../components/Report';
import { useApp } from '../store';
import { fmtCompact, fmtDate, fmtDateTime, useAsync } from '../utils';

const arr = (x) => (Array.isArray(x) ? x : x ? [String(x)] : []);
const List = ({ items }) => (arr(items).length ? <ul style={{ margin: 0, paddingLeft: 20 }}>{arr(items).map((i, k) => <li key={k}>{typeof i === 'string' ? i : JSON.stringify(i)}</li>)}</ul> : <span style={{ color: 'var(--muted)' }}>None reported</span>);
const Block = ({ title, children }) => <div className="card"><h3 style={{ marginBottom: 10 }}>{title}</h3>{children}</div>;
const strengthPill = { strong: 'approved', medium: 'running', weak: 'failed', unclear: '' };

export default function ReelAnalysis() {
  const { mediaId, select } = useApp();
  const posts = useAsync(api.posts, []);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const reels = (posts.data || []).filter((p) => p.media_type === 'VIDEO');
  const post = (posts.data || []).find((p) => p.media_id === mediaId);
  const isReel = post?.media_type === 'VIDEO';

  useEffect(() => {
    if (!mediaId) return;
    setLoading(true); setErr('');
    api.reelAnalysis(mediaId).then(setData).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  }, [mediaId]);

  const run = async () => {
    setBusy(true); setErr('');
    try { setData(await api.analyzeReel(mediaId)); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const a = data?.analysis;
  const hook = a?.hook || {};
  return (
    <>
      <PageHero seed="yge-reels-studio" icon={Film} title="Reel Analysis" subtitle="Gemini watches the whole Reel and listens to the audio. The same findings are given to all 10 agents." />

      <div className="card">
        <div className="card-head"><div><h3>Your Reels</h3><p>Pick a Reel to see its analysis. Metrics are real Instagram numbers.</p></div></div>
        {posts.loading && <Skeleton h={120} />}
        {!posts.loading && !reels.length && <p style={{ color: 'var(--muted)' }}>No Reels found in the synced posts yet.</p>}
        {reels.length > 0 && (
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Reel</th><th>Post ID</th><th>Date</th><th className="num">Views</th><th className="num">Reach</th><th className="num">Likes</th><th className="num">ER</th><th /></tr></thead>
            <tbody>{reels.map((r) => (
              <tr key={r.media_id} className={r.media_id === mediaId ? 'row-selected' : undefined}>
                <td><Thumb post={r} /></td><td><code>{r.media_id}</code></td><td>{fmtDate(r.media_timestamp)}</td>
                <td className="num">{fmtCompact(r.views_count)}</td><td className="num">{r.reach_count != null ? fmtCompact(r.reach_count) : 'n/a'}</td>
                <td className="num">{fmtCompact(r.like_count)}</td><td className="num">{r.engagement_rate != null ? `${r.engagement_rate}%` : 'n/a'}</td>
                <td><button className="btn sm primary" onClick={() => select(r.media_id)}>Open</button></td>
              </tr>))}</tbody>
          </table></div>
        )}
      </div>

      <ErrorNote msg={err} />
      {!mediaId && <Empty seed="yge-reels-studio" title="Select a Reel">Choose a Reel from the table above, or from Instagram Posts.</Empty>}
      {mediaId && posts.data && !isReel && <div className="note">Post {mediaId} is not a Reel. Pick a Reel from the table above.</div>}

      {mediaId && isReel && (
        <div className="card">
          <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr auto', gap: 18, alignItems: 'center' }}>
            <PostMedia post={post} />
            <div>
              <h3>Reel {mediaId}</h3>
              <p style={{ margin: '6px 0', color: 'var(--muted)' }}>{post.caption || 'No caption'}</p>
              {data?.created_at && <small style={{ color: 'var(--muted)' }}>Last analysed {fmtDateTime(data.created_at)} · {data.source === 'pipeline' ? 'during an agent run' : 'manual'} · {data.model}</small>}
            </div>
            <button className="btn primary" disabled={busy} onClick={run}>{busy ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />} {a ? 'Analyse again' : 'Analyse this Reel'}</button>
          </div>
          {busy && <div className="note info" style={{ marginTop: 14 }}>Downloading the video and sending it to Gemini. This usually takes 1-3 minutes.</div>}
          {data?.status === 'failed' && <div className="note err" style={{ marginTop: 14 }}>The last analysis failed: {data.error}</div>}
        </div>
      )}

      {loading && <Skeleton h={200} />}
      {a && isReel && (
        <>
          <div className="grid g-main">
            <Block title="Summary"><p style={{ margin: 0 }}>{a.summary || 'n/a'}</p>{a.duration_seconds ? <p style={{ color: 'var(--muted)', marginBottom: 0 }}>Duration: about {a.duration_seconds} seconds</p> : null}</Block>
            <Block title="Hook (first 3 seconds)">
              <span className={`pill ${strengthPill[hook.strength] || ''}`}><i className="dot" />{hook.strength || 'unclear'}</span>
              <p style={{ margin: '10px 0 4px' }}>{hook.first_3_seconds || 'n/a'}</p><small style={{ color: 'var(--muted)' }}>{hook.why}</small>
            </Block>
          </div>
          {arr(a.scenes).length > 0 && (
            <Block title="Scene timeline">
              {a.scenes.map((s, k) => <div key={k} className="run-row"><span className="pill queued">{s.time || '?'}</span><div className="grow">{s.description}</div></div>)}
            </Block>
          )}
          <div className="grid g2">
            <Block title="Pacing"><p style={{ margin: 0 }}>{a.pacing || 'n/a'}</p></Block>
            <Block title="Visual style"><p style={{ margin: 0 }}>{a.visual_style || 'n/a'}</p></Block>
            <Block title="On-screen text"><List items={a.on_screen_text} /></Block>
            <Block title="Spoken content"><p style={{ margin: 0 }}>{a.spoken_content || 'n/a'}</p></Block>
            <Block title="Audio and music"><p style={{ margin: 0 }}>{a.audio_and_music || 'n/a'}</p></Block>
            <Block title="Call to action"><p style={{ margin: 0 }}>{a.call_to_action || 'n/a'}</p></Block>
            <Block title="Strengths"><List items={a.strengths} /></Block>
            <Block title="Weaknesses"><List items={a.weaknesses} /></Block>
            <Block title="Retention risks"><List items={a.retention_risks} /></Block>
            <Block title="Ideas for the next Reel"><List items={a.improvement_ideas} /></Block>
          </div>
          <Block title="What could not be determined"><List items={a.uncertainties} /></Block>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <CopyBtn text={data.summary_text} label="Copy full analysis" />
            <Link className="btn primary" to="/selected" onClick={() => select(mediaId)}><Play size={15} /> Run all agents on this Reel</Link>
            <small style={{ color: 'var(--muted)' }}>This is an AI description of the video, not measured performance.</small>
          </div>
        </>
      )}
    </>
  );
}