import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  ArrowRight, BarChart3, Bookmark, Check, ChevronDown, ChevronRight, ChevronUp, Crown, Eye,
  FileSearch, Hash, Heart, MessageCircle, MousePointerClick, Percent, RefreshCw,
  Rocket, Share2, Sparkles, Swords, Target, UserPlus, Users, X, Zap, Radio,
} from 'lucide-react';
import { api } from '../api';
import { Delta, ErrorNote, Skeleton, StatusPill } from '../components/Bits';
import Img from '../components/Img';
import PostMedia, { Thumb } from '../components/PostMedia';
import { NAV } from '../nav';
import { useApp } from '../store';
import { fmtCompact, fmtDate, fmtDateTime, fmtNum, fmtShortDate, useAsync } from '../utils';

const AGENT_CARDS = [
  { key: 'post_analysis', to: '/post-analysis', title: 'Post Analysis', desc: 'Understand your post performance and get insights.', Icon: FileSearch, tone: 'pink' },
  { key: 'audience', to: '/audience', title: 'Audience Discovery', desc: 'Find and target the right audience.', Icon: Users, tone: 'indigo' },
  { key: 'hashtags', to: '/hashtags', title: 'Hashtag Research', desc: 'Discover the best broad & niche hashtags.', Icon: Hash, tone: 'violet' },
  { key: 'competitors', to: '/competitors', title: 'Competitor Research', desc: 'Learn content patterns & differentiation gaps.', Icon: Swords, tone: 'amber' },
  { key: 'engagement', to: '/engagement', title: 'Engagement', desc: 'Review comments, replies & conversation health.', Icon: Heart, tone: 'rose' },
  { key: 'distribution', to: '/distribution', title: 'Content Distribution', desc: 'Share your content to relevant communities.', Icon: Share2, tone: 'purple' },
  { key: 'growth', to: '/follower-growth', title: 'Follower Growth', desc: 'Attract genuine organic Instagram followers.', Icon: UserPlus, tone: 'violet' },
  { key: 'analytics', to: '/analytics', title: 'Analytics', desc: 'Track real performance, reach & saves.', Icon: BarChart3, tone: 'indigo' },
  { key: 'optimization', to: '/optimization', title: 'Growth Optimization', desc: 'Refine strategies & experiments for better growth.', Icon: Rocket, tone: 'magenta' },
];

const KPIS = [
  { key: 'followers_count', label: 'Followers', icon: Users, c: 'c1' },
  { key: 'total_views', label: 'Views', icon: Eye, c: 'c2' },
  { key: 'total_likes', label: 'Likes', icon: Heart, c: 'c3' },
  { key: 'total_shares', label: 'Shares', icon: Share2, c: 'c4' },
];
const PERIODS = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' };
const VS = { daily: 'yesterday', weekly: 'last week', monthly: 'last month' };

export default function Overview() {
  const [period, setPeriod] = useState('daily');
  const [pickedAgent, setPickedAgent] = useState('post_analysis');
  const [showAllNew, setShowAllNew] = useState(false);
  const ov = useAsync(api.overview, []);
  const gr = useAsync(() => api.growth(period), [period]);
  const { select, mediaId } = useApp();
  const nav = useNavigate();

  const analyzeNew = async (id) => {
    try {
      const r = await api.createRun(id);
      select(id, r.id);
      nav('/selected');
    } catch (e) {
      alert(e.message);
    }
  };
  const dismissNew = async (id) => { await api.dismissNew(id).catch(() => {}); ov.reload(); };

  const p = ov.data?.profile;
  const g = gr.data;
  const byKey = Object.fromEntries((g?.metrics || []).map((m) => [m.key, m]));
  const newPosts = ov.data?.new_posts || [];
  const leadPost = newPosts[0];
  const selectedAgentCard = AGENT_CARDS.find((a) => a.key === pickedAgent) || AGENT_CARDS[0];
  const bestPost = ov.data?.top_posts?.[0];
  const latestRun = ov.data?.recent_runs?.[0];

  return (
    <>
      <header className="hero profile-hero">
        <Img className="hero-img" seed="yge-profile-cover" w={1600} h={600} alt="" />
        <div className="hero-shade" />
        <div className="hero-body">
          <div className="avatar"><Img src={p?.profile_picture_url} seed="yge-avatar" w={240} h={240} alt="Profile" /></div>
          <div style={{ minWidth: 0, flex: '1 1 280px' }}>
            <span className="hero-eyebrow">INSTAGRAM INTELLIGENCE HUB</span>
            <h1>{p ? <><span>Master</span> <span className="login-ig-grad">@{p.username}</span></> : 'Master Growth Engine'}</h1>
            <p className="bio">{p?.biography || 'Intelligent Growth. Real Engagement.'}</p>
            <div className="hero-pillars">
              <span><Rocket size={13} /> Automate Growth</span>
              <span><BarChart3 size={13} /> Boost Engagement</span>
              <span><Users size={13} /> Grow Followers</span>
            </div>
          </div>
          <div className="hero-stats">
            <div className="hero-stat"><b>{fmtNum(p?.followers_count)}</b><span>Followers</span></div>
            <div className="hero-stat"><b>{fmtNum(p?.follows_count)}</b><span>Following</span></div>
            <div className="hero-stat" title={p?.media_count && ov.data?.posts_synced != null && p.media_count !== ov.data.posts_synced ? `Instagram API total including archived/hidden: ${fmtNum(p.media_count)}` : undefined}><b>{fmtNum(ov.data?.posts_synced ?? p?.media_count)}</b><span>Posts</span></div>
          </div>
        </div>
      </header>

      <ErrorNote msg={ov.error || gr.error} />

      {leadPost && (
        <div className="new-posts-bar">
          <div className="new-posts-head">
            <div className="new-posts-badge"><Zap size={13} /> {newPosts.length} new {newPosts.length === 1 ? 'post' : 'posts'} detected</div>
            <div className="new-posts-lead">
              <span>{(leadPost.caption || 'Ready to see your latest post analysis and growth opportunities?').slice(0, 96)} · <code>ID {leadPost.media_id}</code></span>
            </div>
            <div className="new-posts-actions">
              <button className="btn primary sm" onClick={() => analyzeNew(leadPost.media_id)}>
                Analyze Latest <ChevronRight size={14} />
              </button>
              {newPosts.length > 1 && (
                <button className="btn sm" onClick={() => setShowAllNew((v) => !v)}>
                  {showAllNew ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  {showAllNew ? 'Hide' : `All (${newPosts.length})`}
                </button>
              )}
              <button className="btn sm" onClick={() => dismissNew(leadPost.media_id)} aria-label="Dismiss"><X size={14} /></button>
            </div>
          </div>
          {showAllNew && newPosts.length > 1 && (
            <div className="new-posts-list">
              {newPosts.map((np) => (
                <div key={np.media_id} className="new-posts-item">
                  <span>{(np.caption || 'No caption').slice(0, 120)} · <code>ID {np.media_id}</code></span>
                  <div className="new-posts-actions">
                    <button className="btn ok sm" onClick={() => analyzeNew(np.media_id)}><Sparkles size={13} /> Analyze</button>
                    <button className="btn sm" onClick={() => dismissNew(np.media_id)} aria-label="Dismiss"><X size={13} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Interactive "Select an Agent" Command Panel */}
      <section className="card agent-selector-panel">
        <div className="card-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="agent-target-orb"><Target size={20} /></span>
            <div>
              <h3 style={{ fontSize: 20 }}>Select an Agent</h3>
              <p>Choose a specialized AI workspace to inspect or launch analysis for your Instagram account</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="pill powered-ai"><Sparkles size={13} /> Powered by AI</span>
            <button className="btn primary sm" onClick={() => nav(selectedAgentCard.to)}>
              Open {selectedAgentCard.title} <ArrowRight size={14} />
            </button>
          </div>
        </div>

        <div className="agent-picker-grid">
          {AGENT_CARDS.map((a) => {
            const selected = pickedAgent === a.key;
            return (
              <button
                key={a.key}
                type="button"
                className={`agent-pick-card ${selected ? 'on' : ''}`}
                onClick={() => setPickedAgent(a.key)}
                onDoubleClick={() => nav(a.to)}
              >
                <span className={`agent-pick-ico ${a.tone}`}><a.Icon size={19} /></span>
                <div className="agent-pick-copy">
                  <b>{a.title}</b>
                  <span>{a.desc}</span>
                </div>
                <span className="agent-pick-radio" aria-hidden="true">
                  {selected && <Check size={12} />}
                </span>
              </button>
            );
          })}
        </div>

        <div className="master-launch-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
            <span className="master-crown-ico"><Crown size={20} /></span>
            <div style={{ minWidth: 0 }}>
              <b>Master Growth</b>
              <span>Coordinate all 9 specialized agents into one complete Instagram growth strategy with human approval.</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {mediaId && (
              <Link className="btn glass sm" to="/master">
                Open Master Report
              </Link>
            )}
            <Link className="btn primary" to="/selected">
              Run Master Growth <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </section>

      <div className="card-head" style={{ marginBottom: 0 }}>
        <div><h3 style={{ fontSize: 20 }}>Performance</h3>
          <p>{g?.has_data ? `Comparing ${fmtDate(g.latest_date)} with ${g.before_date ? fmtDate(g.before_date) : 'no earlier day yet'}` : 'Waiting for the first daily snapshot'}</p></div>
        <div className="seg" role="tablist">
          {Object.entries(PERIODS).map(([k, v]) => <button key={k} className={period === k ? 'on' : ''} onClick={() => setPeriod(k)}>{v}</button>)}
        </div>
      </div>

      {g && !g.has_data && (
        <div className="note info">Instagram does not provide follower history, so growth is measured from daily snapshots saved by n8n. Run the sync workflow once — you will see numbers here immediately.</div>
      )}
      {g?.has_data && !g.before_date && <div className="note info">Only one snapshot exists so far ({fmtDate(g.latest_date)}). Change values will appear after the next day’s snapshot.</div>}
      {g?.partial && <div className="note">Not enough history for a full {PERIODS[period].toLowerCase()} comparison yet — showing change since the first snapshot ({fmtDate(g.before_date)}).</div>}

      <div className="grid g4">
        {KPIS.map((k) => {
          const m = byKey[k.key];
          const val = m ? m.after : k.key === 'followers_count' ? p?.followers_count : null;
          return (
            <div key={k.key} className={`card kpi ${k.c}`}>
              <div className="kpi-ico"><k.icon size={20} /></div>
              <div className="label">{k.label}</div>
              <div className="value">{gr.loading && !g ? '…' : fmtCompact(val)}</div>
              {m ? <><Delta change={m.change} pct={m.pct} /> <span style={{ color: 'var(--muted)', fontSize: 12.5 }}> vs {VS[period]}</span></> : <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>No snapshot yet</span>}
            </div>
          );
        })}
      </div>

      <div className="grid g4">
        {[
          { k: 'reach_day', label: 'Reach (last day)', icon: Radio, c: 'c2' },
          { k: 'profile_views_day', label: 'Profile visits (last day)', icon: MousePointerClick, c: 'c3' },
          { k: 'total_saves', label: 'Saves (synced posts)', icon: Bookmark, c: 'c1' },
        ].map((x) => {
          const m = byKey[x.k];
          return (
            <div key={x.k} className={`card kpi ${x.c}`}>
              <div className="kpi-ico"><x.icon size={20} /></div>
              <div className="label">{x.label}</div>
              <div className="value">{m && m.available ? fmtCompact(m.after) : 'Not available'}</div>
              {m && m.available ? <Delta change={m.change} pct={m.pct} /> : <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>Instagram has not returned this metric yet</span>}
            </div>
          );
        })}
        <div className="card kpi c4">
          <div className="kpi-ico"><Percent size={20} /></div>
          <div className="label">Engagement rate (by reach)</div>
          <div className="value">{ov.data?.engagement?.rate != null ? `${ov.data.engagement.rate}%` : 'Not available'}</div>
          <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>{ov.data?.engagement?.posts_used ? `From ${ov.data.engagement.posts_used} posts` : 'Needs per-post reach data'}</span>
        </div>
      </div>

      <div className="grid g2">
        <div className="card">
          <div className="card-head"><div><h3>Follower growth</h3><p>One point per daily snapshot</p></div></div>
          {g?.series?.length ? (
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={g.series}>
                <defs><linearGradient id="fg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#e1306c" stopOpacity=".48" /><stop offset="100%" stopColor="#833ab4" stopOpacity="0" /></linearGradient></defs>
                <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                <XAxis dataKey="date" tickFormatter={fmtShortDate} tick={{ fontSize: 12 }} />
                <YAxis domain={['auto', 'auto']} tick={{ fontSize: 12 }} width={48} tickFormatter={fmtCompact} />
                <Tooltip labelFormatter={fmtShortDate} />
                <Area type="monotone" dataKey="followers_count" name="Followers" stroke="#e1306c" strokeWidth={3} fill="url(#fg)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : <Skeleton h={260} />}
        </div>
        <div className="card">
          <div className="card-head"><div><h3>Engagement over time</h3><p>Totals across synced posts</p></div></div>
          {g?.series?.length ? (
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={g.series}>
                <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                <XAxis dataKey="date" tickFormatter={fmtShortDate} tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} width={48} tickFormatter={fmtCompact} />
                <Tooltip labelFormatter={fmtShortDate} />
                <Line type="monotone" dataKey="total_likes" name="Likes" stroke="#e1306c" strokeWidth={3} dot={false} />
                <Line type="monotone" dataKey="total_shares" name="Shares" stroke="#4f5bd5" strokeWidth={3} dot={false} />
                <Line type="monotone" dataKey="total_comments" name="Comments" stroke="#f9a03f" strokeWidth={3} dot={false} />
                <Line type="monotone" dataKey="total_saves" name="Saves" stroke="#19d999" strokeWidth={3} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : <Skeleton h={260} />}
          <div className="legend"><span><i style={{ background: '#e1306c' }} />Likes</span><span><i style={{ background: '#4f5bd5' }} />Shares</span><span><i style={{ background: '#f9a03f' }} />Comments</span><span><i style={{ background: '#19d999' }} />Saves</span></div>
        </div>
      </div>

      {/* Best Growth Analysis + Recommended Next Steps */}
      <div className="grid g2">
        <div className="card">
          <div className="card-head">
            <div><h3>Best Growth Analysis</h3><p>Top-performing synced post driving engagement</p></div>
            {bestPost && <Link className="btn sm primary" to="/selected" onClick={() => select(bestPost.media_id)}>Inspect</Link>}
          </div>
          {bestPost ? (
            <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
              <Thumb post={bestPost} />
              <div style={{ flex: 1, minWidth: 200 }}>
                <p style={{ margin: '0 0 8px', fontSize: 14, color: '#eae4fa' }}>{(bestPost.caption || 'No caption').slice(0, 130)}</p>
                <div className="mini-stats">
                  <span><Heart size={14} /> {fmtCompact(bestPost.like_count)}</span>
                  <span><MessageCircle size={14} /> {fmtCompact(bestPost.comments_count)}</span>
                  <span><Share2 size={14} /> {fmtCompact(bestPost.share_count)}</span>
                  <span><Bookmark size={14} /> {fmtCompact(bestPost.save_count)}</span>
                </div>
              </div>
            </div>
          ) : (
            <p style={{ color: 'var(--muted)', margin: 0 }}>Sync Instagram posts to highlight your best performer.</p>
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <div><h3>Recommended Next Steps</h3><p>Grounded in your current workspace state</p></div>
            <Link className="btn sm" to="/reports">Daily reports</Link>
          </div>
          <ul className="insight-list">
            <li>
              {newPosts.length > 0
                ? `${newPosts.length} new post(s) ready — launch Master Growth to generate audience, hashtag, and distribution plans.`
                : 'Pick your top post in Selected Post Analysis to refresh all 10 specialized AI strategies.'}
            </li>
            <li>
              {ov.data?.comments?.pending_analysis > 0
                ? `${ov.data.comments.pending_analysis} tracked Instagram comment(s) await Gemini sentiment & reply analysis.`
                : 'Check Engagement Hub to approve or copy personalized comment replies.'}
            </li>
            <li>
              {latestRun
                ? `Latest run on Post ${latestRun.media_id} (${latestRun.status.replaceAll('_', ' ')}) — review Master Growth Report.`
                : 'Start a controlled 7-day Growth Experiment and track real daily snapshot changes.'}
            </li>
          </ul>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><div><h3>Before and after</h3><p>Views, likes, shares, comments and saves are totals across your latest synced posts.</p></div></div>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Metric</th><th className="num">Before{g?.before_date ? ` (${fmtShortDate(g.before_date)})` : ''}</th><th className="num">Now{g?.latest_date ? ` (${fmtShortDate(g.latest_date)})` : ''}</th><th>Change</th></tr></thead>
            <tbody>
              {(g?.metrics || []).map((m) => (
                <tr key={m.key}>
                  <td><span className="metric-name"><i className="metric-dot" />{m.label}{m.kind === 'day' && <small style={{ color: 'var(--muted)', fontWeight: 600 }}> (per day)</small>}</span></td>
                  <td className="num">{m.available ? fmtNum(m.before) : 'Not available'}</td>
                  <td className="num"><b>{m.available ? fmtNum(m.after) : 'Not available'}</b></td>
                  <td>{m.available ? <Delta change={m.change} pct={m.pct} /> : <span className="delta flat">—</span>}</td>
                </tr>
              ))}
              {!g?.metrics?.length && <tr><td colSpan={4} style={{ color: 'var(--muted)', textAlign: 'center', padding: 28 }}>{gr.loading ? 'Loading…' : 'No data yet'}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {ov.data?.top_posts?.length > 0 && (
        <div className="card">
          <div className="card-head"><div><h3>Top performing posts</h3><p>Ranked by likes, comments, shares and saves</p></div><Link className="btn sm" to="/posts">All posts</Link></div>
          <div className="grid g3">
            {ov.data.top_posts.map((m) => (
              <div key={m.media_id} className="post-card">
                <PostMedia post={m} />
                <div className="post-body">
                  <p className="post-cap">{m.caption || 'No caption'}</p>
                  <div className="mini-stats"><span><Heart size={14} />{fmtCompact(m.like_count)}</span><span><MessageCircle size={14} />{fmtCompact(m.comments_count)}</span><span><Share2 size={14} />{fmtCompact(m.share_count)}</span><span><Bookmark size={14} />{fmtCompact(m.save_count)}</span></div>
                  <div className="post-actions"><Link className="btn primary sm" to="/selected" onClick={() => select(m.media_id)}>Analyze</Link></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid g-main">
        <div className="card">
          <div className="card-head"><div><h3>Agent execution overview</h3><p>Recent 10-agent pipeline runs</p></div><Link className="btn sm" to="/history">View all</Link></div>
          {(ov.data?.recent_runs || []).map((r) => (
            <div key={r.id} className="run-row">
              <Thumb post={{ media_id: r.media_id }} />
              <div className="grow"><b>Post {r.media_id}</b><small>{fmtDateTime(r.created_at)}</small></div>
              <StatusPill status={r.status} />
            </div>
          ))}
          {ov.data && !ov.data.recent_runs.length && <p style={{ color: 'var(--muted)' }}>No runs yet. Pick a post and run the agents.</p>}
        </div>
        <div className="card">
          <div className="card-head"><div><h3>Comment monitoring</h3><p>Powered by Gemini</p></div><Link className="btn sm" to="/engagement"><RefreshCw size={14} /> Open</Link></div>
          <div className="grid g2">
            <div className="hero-stat stat-pill"><b>{fmtNum(ov.data?.comments?.total)}</b><span>Comments tracked</span></div>
            <div className="hero-stat stat-pill-accent"><b>{fmtNum(ov.data?.comments?.pending_analysis)}</b><span>Waiting for analysis</span></div>
          </div>
        </div>
      </div>

      <div>
        <h3 style={{ fontSize: 20, marginBottom: 14 }}>All specialized workspaces</h3>
        <div className="grid g4">
          {NAV.slice(1).map((n) => (
            <Link key={n.to} to={n.to} className="tile">
              <Img className="tile-img" seed={n.seed} w={600} h={400} alt="" />
              <div className="tile-body"><b><n.icon size={16} />{n.label}</b><span>{n.blurb}</span></div>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
