import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bookmark, Check, Copy, Eye, ExternalLink, Heart, LayoutGrid, List, MessageCircle, Search, Share2, Images } from 'lucide-react';
import { api } from '../api';
import { Empty, ErrorNote, Skeleton } from '../components/Bits';
import PageHero from '../components/PageHero';
import PostMedia, { Thumb } from '../components/PostMedia';
import { useApp } from '../store';
import { fmtCompact, fmtDate, useAsync } from '../utils';

const TYPES = { ALL: 'All', IMAGE: 'Photos', VIDEO: 'Reels', CAROUSEL_ALBUM: 'Carousels' };

function IdChip({ id }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="post-id" title="Instagram media ID">
      <span>ID</span><code>{id}</code>
      <button onClick={() => { navigator.clipboard?.writeText(id); setOk(true); setTimeout(() => setOk(false), 1200); }} aria-label="Copy post ID">{ok ? <Check size={14} /> : <Copy size={14} />}</button>
    </div>
  );
}

export default function Posts() {
  const { data, loading, error } = useAsync(api.posts, []);
  const [q, setQ] = useState('');
  const [type, setType] = useState('ALL');
  const [view, setView] = useState('grid');
  const { select } = useApp();
  const nav = useNavigate();
  const go = (id) => { select(id); nav('/selected'); };

  const list = useMemo(() => (data || []).filter((m) => (type === 'ALL' || m.media_type === type) &&
    (!q || m.media_id?.includes(q) || (m.caption || '').toLowerCase().includes(q.toLowerCase()))), [data, q, type]);

  return (
    <>
      <PageHero seed="yge-posts-gallery" icon={Images} title="Instagram Posts" subtitle={`${data?.length ?? '…'} posts synced from your account, each with its post ID.`} />
      <div className="toolbar">
        <label className="search"><Search size={16} /><input placeholder="Search by post ID or caption" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="chips">{Object.entries(TYPES).map(([k, v]) => <button key={k} className={`chip ${type === k ? 'on' : ''}`} onClick={() => setType(k)}>{v}</button>)}</div>
        <div className="seg" style={{ marginLeft: 'auto' }}>
          <button className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')} aria-label="Grid"><LayoutGrid size={16} /></button>
          <button className={view === 'table' ? 'on' : ''} onClick={() => setView('table')} aria-label="Table"><List size={16} /></button>
        </div>
      </div>
      <ErrorNote msg={error} />
      {loading && <div className="posts-grid">{[1, 2, 3, 4].map((i) => <Skeleton key={i} h={360} />)}</div>}
      {!loading && !list.length && <Empty seed="yge-no-posts" title="No posts to show">Run the “YGE - Scheduled Analytics Sync” workflow in n8n to bring your Instagram posts here.</Empty>}

      {view === 'grid' && (
        <div className="posts-grid">
          {list.map((m) => (
            <article key={m.media_id} className="post-card">
              <PostMedia post={m} />
              <div className="post-body">
                <IdChip id={m.media_id} />
                <p className="post-cap">{m.caption || 'No caption'}</p>
                <div className="mini-stats">
                  <span title="Likes"><Heart size={14} />{fmtCompact(m.like_count)}</span><span title="Comments"><MessageCircle size={14} />{fmtCompact(m.comments_count)}</span>
                  <span title="Shares"><Share2 size={14} />{fmtCompact(m.share_count)}</span><span title="Saves"><Bookmark size={14} />{fmtCompact(m.save_count)}</span>
                  <span title="Views"><Eye size={14} />{fmtCompact(m.views_count)}</span>
                </div>
                <div className="mini-stats">
                  <span title="Reach">Reach {m.reach_count != null ? fmtCompact(m.reach_count) : 'n/a'}</span>
                  <span title="(likes+comments+shares+saves)/reach">ER {m.engagement_rate != null ? `${m.engagement_rate}%` : 'n/a'}</span>
                  <span title="Followers gained from this post (not available for Reels)">Follows {m.follow_count ?? 'n/a'}</span>
                </div>
                <small style={{ color: 'var(--muted)' }}>{fmtDate(m.media_timestamp)}</small>
                <div className="post-actions">
                  <button className="btn primary sm" onClick={() => go(m.media_id)}>Analyze</button>
                  {m.permalink && <a className="btn sm" href={m.permalink} target="_blank" rel="noreferrer" aria-label="Open on Instagram"><ExternalLink size={14} /></a>}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {view === 'table' && list.length > 0 && (
        <div className="card table-wrap">
          <table className="t">
            <thead><tr><th>Post</th><th>Post ID</th><th>Type</th><th>Date</th><th className="num">Likes</th><th className="num">Comments</th><th className="num">Shares</th><th className="num">Saves</th><th className="num">Views</th><th className="num">Reach</th><th className="num">ER</th><th className="num">Profile visits</th><th className="num">Follows</th><th className="num">Visit to follow</th><th /></tr></thead>
            <tbody>
              {list.map((m) => (
                <tr key={m.media_id}>
                  <td><Thumb post={m} /></td><td><code>{m.media_id}</code></td><td>{m.media_type}</td><td>{fmtDate(m.media_timestamp)}</td>
                  <td className="num">{m.like_count}</td><td className="num">{m.comments_count}</td><td className="num">{m.share_count}</td><td className="num">{m.save_count}</td><td className="num">{m.views_count}</td><td className="num">{m.reach_count ?? 'n/a'}</td><td className="num">{m.engagement_rate != null ? `${m.engagement_rate}%` : 'n/a'}</td><td className="num">{m.profile_visit_count ?? 'n/a'}</td><td className="num">{m.follow_count ?? 'n/a'}</td><td className="num">{m.follow_conversion != null ? `${m.follow_conversion}%` : 'n/a'}</td>
                  <td><button className="btn primary sm" onClick={() => go(m.media_id)}>Analyze</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}