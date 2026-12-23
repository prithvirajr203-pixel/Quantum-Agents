import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ClipboardCheck, Crown, Eye, Loader2, Percent, Play, Sparkles, Users, X } from 'lucide-react';
import { api } from '../api';
import { AgentWorkspaceBody } from '../components/AgentChrome';
import PageHero from '../components/PageHero';
import { useSelectedRun } from '../components/Report';
import { NAV } from '../nav';
import { fmtCompact, fmtDateTime, fmtNum, useAsync } from '../utils';
import { parseAgentMarkdown } from '../utils/agentParser';

function Banner({ run, reload }) {
  const [busy, setBusy] = useState(false);
  const decide = async (d) => { setBusy(true); try { await api.decide(run.id, d); reload(); } finally { setBusy(false); } };
  if (run.status === 'PENDING_HUMAN_APPROVAL') {
    return (
      <div className="approval">
        <div className="grow">
          <b>Pending human approval</b>
          <span>All specialized agents completed. Review the combined Master Growth Report below — nothing has been changed on Instagram.</span>
        </div>
        <button className="btn ok" disabled={busy} onClick={() => decide('approved')}><Check size={16} /> Approve Strategy</button>
        <button className="btn bad" disabled={busy} onClick={() => decide('rejected')}><X size={16} /> Reject</button>
      </div>
    );
  }
  if (run.status === 'APPROVED' || run.status === 'REJECTED') {
    return (
      <div className={`approval ${run.status === 'APPROVED' ? 'done' : 'rej'}`}>
        <div className="grow">
          <b>{run.status === 'APPROVED' ? 'Strategy Approved' : 'Strategy Rejected'}</b>
          <span>Decision recorded {fmtDateTime(run.approved_at)}. Approving records consent without running automatic actions on Instagram.</span>
        </div>
      </div>
    );
  }
  return null;
}

export default function Master() {
  const st = useSelectedRun();
  const ov = useAsync(api.overview, []);
  const agentRoutes = Object.fromEntries(NAV.filter((n) => n.step).map((n) => [n.step, n]));

  return (
    <>
      <PageHero
        seed="yge-master-summit"
        icon={Crown}
        eyebrow="AI COMMAND CENTER · ORCHESTRATION HUB"
        title="Master Growth Agent"
        subtitle="Coordinates all 9 specialized Instagram intelligence agents, tracks overall account performance, and compiles the final report for human approval."
      >
        <Link className="btn primary" to="/selected">
          <Play size={15} /> Launch / Switch Post Run
        </Link>
      </PageHero>

      {/* Live Account Snapshot */}
      <div className="grid g4">
        <div className="card kpi c1">
          <div className="kpi-ico"><Users size={19} /></div>
          <div className="label">Total Followers</div>
          <div className="value">{fmtNum(ov.data?.profile?.followers_count)}</div>
          <span style={{ color: 'var(--muted)', fontSize: 12 }}>@{ov.data?.profile?.username || 'instagram'}</span>
        </div>
        <div className="card kpi c2">
          <div className="kpi-ico"><Eye size={19} /></div>
          <div className="label">Posts Synced</div>
          <div className="value">{fmtNum(ov.data?.posts_synced ?? ov.data?.profile?.media_count)}</div>
          <span style={{ color: 'var(--muted)', fontSize: 12 }}>Analyzable IG media</span>
        </div>
        <div className="card kpi c4">
          <div className="kpi-ico"><Percent size={19} /></div>
          <div className="label">Engagement Rate</div>
          <div className="value">{ov.data?.engagement?.rate != null ? `${ov.data.engagement.rate}%` : 'n/a'}</div>
          <span style={{ color: 'var(--muted)', fontSize: 12 }}>Measured by reach</span>
        </div>
        <div className="card kpi c3">
          <div className="kpi-ico"><ClipboardCheck size={19} /></div>
          <div className="label">Pipeline Progress</div>
          <div className="value">{st.run ? `${st.run.progress}%` : '—'}</div>
          <span style={{ color: 'var(--muted)', fontSize: 12 }}>{st.run ? st.run.status.replaceAll('_', ' ') : 'Select a post'}</span>
        </div>
      </div>

      <AgentWorkspaceBody st={st} stepKey="master" agentLabel="Master Growth Agent">
        {({ run }) => (
          <>
            {run && <Banner run={run} reload={st.reload} />}

            {/* 10-Agent Coordination Constellation Matrix */}
            {run?.steps?.length > 0 && (
              <div className="card">
                <div className="card-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="master-crown-ico"><Crown size={18} /></span>
                    <div>
                      <h3>Multi-Agent Coordination Network</h3>
                      <p>Live status of every specialized agent feeding into this Master Growth run (click any agent to open its workspace)</p>
                    </div>
                  </div>
                  <div className="ring" style={{ '--p': run.progress, width: 64, height: 64 }}>
                    <div style={{ width: 48, height: 48, fontSize: 14 }}>{run.progress}%</div>
                  </div>
                </div>

                <div className="master-agents-grid">
                  {run.steps.map((s) => {
                    const navItem = agentRoutes[s.key];
                    const resText = run.results?.[s.key]?.text;
                    const parsed = resText ? parseAgentMarkdown(resText) : null;
                    const previewLine = parsed?.bullets?.[0] || parsed?.sections?.[0]?.body?.slice(0, 95);
                    const Icon = navItem?.icon || Sparkles;

                    return (
                      <Link
                        key={s.key}
                        to={navItem?.to || '/master'}
                        className={`master-node ${s.done ? 'done' : ''}`}
                      >
                        <div className="master-node-top">
                          <span className="master-node-ico"><Icon size={16} /></span>
                          <b>{s.label}</b>
                          <span className={`pill ${s.done ? 'approved' : 'queued'}`}>
                            {s.done ? <Check size={11} /> : <Loader2 size={11} className={run.status === 'running' ? 'spin' : ''} />}
                            {s.done ? 'Ready' : 'Queued'}
                          </span>
                        </div>
                        <p className="master-node-preview">
                          {previewLine || (s.done ? 'Report saved — click to inspect workspace.' : 'Waiting for pipeline execution.')}
                        </p>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Top Performing Post Anchor */}
            {ov.data?.top_posts?.[0] && (
              <div className="card">
                <div className="card-head">
                  <div><h3>Best Growth Reference Post</h3><p>Benchmark top performer alongside your selected post run</p></div>
                  <span style={{ color: 'var(--muted)', fontSize: 13 }}>
                    {fmtCompact(ov.data.top_posts[0].like_count)} likes · {fmtCompact(ov.data.top_posts[0].save_count)} saves
                  </span>
                </div>
                <p style={{ margin: 0, color: '#e2daf5', fontSize: 14 }}>
                  {ov.data.top_posts[0].caption || `Post ID ${ov.data.top_posts[0].media_id}`}
                </p>
              </div>
            )}
          </>
        )}
      </AgentWorkspaceBody>
    </>
  );
}
