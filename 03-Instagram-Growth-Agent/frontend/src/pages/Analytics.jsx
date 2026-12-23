import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, Bookmark, Eye, Heart, MessageCircle, MousePointerClick, Percent, Radio, Share2, Users } from 'lucide-react';
import { api } from '../api';
import { Delta, Skeleton } from '../components/Bits';
import PageHero from '../components/PageHero';
import RunReport from '../components/Report';
import { fmtCompact, fmtDate, fmtNum, fmtShortDate, useAsync } from '../utils';

const PERIODS = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' };

export default function Analytics() {
  const [period, setPeriod] = useState('monthly');
  const ov = useAsync(api.overview, []);
  const posts = useAsync(api.posts, []);
  const growth = useAsync(() => api.growth(period), [period]);

  const g = growth.data;
  const byKey = Object.fromEntries((g?.metrics || []).map((m) => [m.key, m]));
  const bars = (posts.data || []).slice(0, 12).reverse().map((p) => ({
    name: p.media_id.slice(-5), Likes: p.like_count, Comments: p.comments_count, Shares: p.share_count, Saves: p.save_count,
  }));
  const series = g?.series || [];

  const metricTiles = [
    { key: 'followers_count', label: 'Followers', icon: Users, c: 'c1', fallback: ov.data?.profile?.followers_count },
    { key: 'total_views', label: 'Views', icon: Eye, c: 'c2' },
    { key: 'reach_day', label: 'Reach (day)', icon: Radio, c: 'c2' },
    { key: 'profile_views_day', label: 'Profile Visits (day)', icon: MousePointerClick, c: 'c3' },
    { key: 'total_likes', label: 'Likes', icon: Heart, c: 'c3' },
    { key: 'total_comments', label: 'Comments', icon: MessageCircle, c: 'c1' },
    { key: 'total_shares', label: 'Shares', icon: Share2, c: 'c4' },
    { key: 'total_saves', label: 'Saves', icon: Bookmark, c: 'c4' },
  ];

  return (
    <>
      <PageHero
        seed="yge-analytics-skyline"
        icon={BarChart3}
        eyebrow="INSTAGRAM INSIGHTS OBSERVATORY"
        title="Instagram Analytics Agent"
        subtitle="Real retrieved Instagram performance across daily, weekly, and monthly snapshots — zero estimated or fabricated numbers."
      >
        <div className="seg" role="tablist">
          {Object.entries(PERIODS).map(([k, v]) => (
            <button key={k} className={period === k ? 'on' : ''} onClick={() => setPeriod(k)}>{v}</button>
          ))}
        </div>
      </PageHero>

      <div className="card-head" style={{ marginBottom: 0 }}>
        <div>
          <h3 style={{ fontSize: 18 }}>{PERIODS[period]} Instagram Snapshot</h3>
          <p>{g?.has_data ? `Comparing ${fmtDate(g.latest_date)} against ${g.before_date ? fmtDate(g.before_date) : 'initial snapshot'}` : 'Waiting for daily snapshots'}</p>
        </div>
        <div className="pill approved">
          ER by reach: {ov.data?.engagement?.rate != null ? `${ov.data.engagement.rate}%` : 'n/a'}
        </div>
      </div>

      <div className="grid g4">
        {metricTiles.map((t) => {
          const m = byKey[t.key];
          const val = m?.available ? m.after : t.fallback;
          return (
            <div key={t.key} className={`card kpi ${t.c}`}>
              <div className="kpi-ico"><t.icon size={19} /></div>
              <div className="label">{t.label}</div>
              <div className="value">{val != null ? fmtCompact(val) : 'Not available'}</div>
              {m?.available ? <Delta change={m.change} pct={m.pct} /> : <span style={{ color: 'var(--muted)', fontSize: 12 }}>Real synced value</span>}
            </div>
          );
        })}
      </div>

      <div className="grid g2">
        <div className="card">
          <div className="card-head"><div><h3>Latest posts compared</h3><p>Axis label = last 5 digits of the post ID</p></div></div>
          {bars.length ? (
            <ResponsiveContainer width="100%" height={290}>
              <BarChart data={bars}>
                <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 12 }} /><YAxis tick={{ fontSize: 12 }} width={40} tickFormatter={fmtCompact} /><Tooltip /><Legend />
                <Bar dataKey="Likes" fill="#e1306c" radius={[5, 5, 0, 0]} /><Bar dataKey="Comments" fill="#f9a03f" radius={[5, 5, 0, 0]} />
                <Bar dataKey="Shares" fill="#4f5bd5" radius={[5, 5, 0, 0]} /><Bar dataKey="Saves" fill="#19d999" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <Skeleton h={290} />}
        </div>
        <div className="card">
          <div className="card-head"><div><h3>Views and followers</h3><p>From daily snapshots</p></div></div>
          {series.length ? (
            <ResponsiveContainer width="100%" height={290}>
              <LineChart data={series}>
                <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} /><XAxis dataKey="date" tickFormatter={fmtShortDate} tick={{ fontSize: 12 }} />
                <YAxis yAxisId="l" tick={{ fontSize: 12 }} width={44} tickFormatter={fmtCompact} /><YAxis yAxisId="r" orientation="right" tick={{ fontSize: 12 }} width={44} tickFormatter={fmtCompact} />
                <Tooltip labelFormatter={fmtShortDate} /><Legend />
                <Line yAxisId="l" type="monotone" dataKey="total_views" name="Views" stroke="#4f5bd5" strokeWidth={3} dot={false} />
                <Line yAxisId="r" type="monotone" dataKey="followers_count" name="Followers" stroke="#e1306c" strokeWidth={3} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : <p style={{ color: 'var(--muted)' }}>No snapshots yet. Run the sync workflow in n8n.</p>}
        </div>
      </div>
      <div className="card">
        <div className="card-head"><div><h3>Reach and profile visits per day</h3><p>Account-level numbers from Instagram. Days without data are left empty, never filled in.</p></div></div>
        {series.some((p) => p.reach_day != null || p.profile_views_day != null) ? (
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={series}>
              <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} /><XAxis dataKey="date" tickFormatter={fmtShortDate} tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} width={44} tickFormatter={fmtCompact} /><Tooltip labelFormatter={fmtShortDate} /><Legend />
              <Line type="monotone" dataKey="reach_day" name="Reach" stroke="#4f5bd5" strokeWidth={3} dot connectNulls={false} />
              <Line type="monotone" dataKey="profile_views_day" name="Profile visits" stroke="#f9a03f" strokeWidth={3} dot connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        ) : <p style={{ color: 'var(--muted)' }}>Instagram has not returned reach or profile visits yet. Run the sync workflow; some accounts need a minimum follower count for these metrics.</p>}
      </div>

      <div className="card">
        <div className="card-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Percent size={18} color="#34eba8" />
            <div><h3>Period Comparison Breakdown ({PERIODS[period]})</h3><p>Exact before/after counts across tracked Instagram metrics</p></div>
          </div>
        </div>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Metric</th><th className="num">Before</th><th className="num">Now</th><th>Change</th></tr></thead>
            <tbody>
              {(g?.metrics || []).map((m) => (
                <tr key={m.key}>
                  <td><span className="metric-name"><i className="metric-dot" />{m.label}</span></td>
                  <td className="num">{m.available ? fmtNum(m.before) : 'Not available'}</td>
                  <td className="num"><b>{m.available ? fmtNum(m.after) : 'Not available'}</b></td>
                  <td>{m.available ? <Delta change={m.change} pct={m.pct} /> : <span className="delta flat">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <h3 style={{ fontSize: 20 }}>Analytics agent reading for the selected post</h3>
      <RunReport stepKey="analytics" />
    </>
  );
}
