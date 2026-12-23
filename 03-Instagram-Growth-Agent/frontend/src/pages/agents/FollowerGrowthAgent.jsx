import { Link } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FlaskConical, MousePointerClick, Percent, ShieldCheck, Sparkles, UserPlus, Users } from 'lucide-react';
import { api } from '../../api';
import { AgentWorkspaceBody, InsightListCard } from '../../components/AgentChrome';
import { Delta, Skeleton } from '../../components/Bits';
import PageHero from '../../components/PageHero';
import { Thumb } from '../../components/PostMedia';
import { useSelectedRun } from '../../components/Report';
import { useApp } from '../../store';
import { fmtCompact, fmtNum, fmtShortDate, useAsync } from '../../utils';
import { findSections, parseAgentMarkdown } from '../../utils/agentParser';

export default function FollowerGrowthAgent() {
  const st = useSelectedRun();
  const { select } = useApp();
  const ov = useAsync(api.overview, []);
  const gr = useAsync(() => api.growth('monthly'), []);
  const exp = useAsync(api.experiments, []);

  const g = gr.data;
  const byKey = Object.fromEntries((g?.metrics || []).map((m) => [m.key, m]));
  const fMetric = byKey.followers_count;
  const pvMetric = byKey.profile_views_day;

  return (
    <>
      <PageHero
        seed="yge-followers-mountain"
        icon={UserPlus}
        eyebrow="ORGANIC FOLLOWER CONVERSION"
        title="Follower Growth Agent"
        subtitle="Profile conversion insights, follower-attracting posts, bio/CTA optimizations, and organic growth experiments."
      />

      <div className="note info">
        <ShieldCheck size={17} style={{ flex: 'none' }} />
        <span>100% organic growth policy: never uses fake followers, automated mass-following, or mass-unfollowing.</span>
      </div>

      {/* Real Conversion KPIs + Follower Trajectory Chart */}
      <div className="grid g3">
        <div className="card kpi c1">
          <div className="kpi-ico"><Users size={20} /></div>
          <div className="label">Total Followers</div>
          <div className="value">{fmtNum(ov.data?.profile?.followers_count ?? fMetric?.after)}</div>
          {fMetric ? <Delta change={fMetric.change} pct={fMetric.pct} /> : <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>From daily snapshot</span>}
        </div>
        <div className="card kpi c2">
          <div className="kpi-ico"><MousePointerClick size={20} /></div>
          <div className="label">Profile Visits (last day)</div>
          <div className="value">{pvMetric?.available ? fmtCompact(pvMetric.after) : 'Not available'}</div>
          {pvMetric?.available ? <Delta change={pvMetric.change} pct={pvMetric.pct} /> : <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>Awaiting IG daily metric</span>}
        </div>
        <div className="card kpi c4">
          <div className="kpi-ico"><Percent size={20} /></div>
          <div className="label">Engagement Rate (by reach)</div>
          <div className="value">{ov.data?.engagement?.rate != null ? `${ov.data.engagement.rate}%` : 'Not available'}</div>
          <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>Drives organic discovery reach</span>
        </div>
      </div>

      <div className="grid g-main">
        <div className="card">
          <div className="card-head">
            <div><h3>Follower Trajectory (Monthly)</h3><p>Measured from daily Instagram account snapshots</p></div>
          </div>
          {g?.series?.length ? (
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={g.series}>
                <defs>
                  <linearGradient id="fgStudio" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#19d999" stopOpacity=".45" />
                    <stop offset="100%" stopColor="#833ab4" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                <XAxis dataKey="date" tickFormatter={fmtShortDate} tick={{ fontSize: 12 }} />
                <YAxis domain={['auto', 'auto']} tick={{ fontSize: 12 }} width={48} tickFormatter={fmtCompact} />
                <Tooltip labelFormatter={fmtShortDate} />
                <Area type="monotone" dataKey="followers_count" name="Followers" stroke="#19d999" strokeWidth={3} fill="url(#fgStudio)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : <Skeleton h={240} />}
        </div>

        <div className="card">
          <div className="card-head">
            <div><h3>Top Follower-Magnet Posts</h3><p>Highest engagement synced posts</p></div>
            <Link className="btn sm" to="/experiments"><FlaskConical size={13} /> Experiments</Link>
          </div>
          {(ov.data?.top_posts || []).slice(0, 3).map((p) => (
            <div key={p.media_id} className="run-row">
              <Thumb post={p} />
              <div className="grow">
                <b>{(p.caption || `Post ${p.media_id}`).slice(0, 55)}</b>
                <small>{fmtCompact(p.like_count)} likes · {fmtCompact(p.save_count)} saves · {p.engagement_rate != null ? `${p.engagement_rate}% ER` : 'n/a ER'}</small>
              </div>
              <Link className="btn sm" to="/selected" onClick={() => select(p.media_id)}>Analyze</Link>
            </div>
          ))}
          {!ov.data?.top_posts?.length && <p style={{ color: 'var(--muted)', margin: 0 }}>Sync posts to rank top converters.</p>}
        </div>
      </div>

      <AgentWorkspaceBody st={st} stepKey="growth" agentLabel="Follower Growth Agent">
        {({ text }) => {
          const parsed = parseAgentMarkdown(text);
          const profileSec = findSections(parsed, [/profile/i, /bio/i, /convert/i, /visit/i]);
          const ctaSec = findSections(parsed, [/cta/i, /call to action/i, /hook/i, /follow/i]);
          const expSec = findSections(parsed, [/experiment/i, /segment/i, /category/i, /topic/i]);

          return text ? (
            <div className="grid g3">
              <InsightListCard
                icon={Sparkles}
                title="Profile Conversion Upgrades"
                subtitle="Turn profile visits into followers"
                accent="emerald"
                items={profileSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 6)}
              />
              <InsightListCard
                icon={UserPlus}
                title="Stronger Call-to-Action Ideas"
                subtitle="Caption & bio prompts that earn follows"
                accent="rose"
                items={ctaSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 6)}
              />
              <InsightListCard
                icon={FlaskConical}
                title="Recommended Growth Experiments"
                subtitle={`${(exp.data || []).filter((e) => e.status === 'running').length} active experiment(s) running`}
                accent="amber"
                items={expSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 6)}
              />
            </div>
          ) : null;
        }}
      </AgentWorkspaceBody>
    </>
  );
}
