import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, FlaskConical, Lightbulb, Rocket, SlidersHorizontal } from 'lucide-react';
import { api } from '../../api';
import { AgentWorkspaceBody, InsightListCard } from '../../components/AgentChrome';
import { Delta } from '../../components/Bits';
import PageHero from '../../components/PageHero';
import { useSelectedRun } from '../../components/Report';
import { fmtNum, useAsync } from '../../utils';
import { findSections, parseAgentMarkdown } from '../../utils/agentParser';

export default function OptimizationAgent() {
  const st = useSelectedRun();
  const exp = useAsync(api.experiments, []);
  const gr = useAsync(() => api.growth('weekly'), []);

  return (
    <>
      <PageHero
        seed="yge-optimize-sunrise"
        icon={Rocket}
        eyebrow="AI STRATEGY ENGINE"
        title="Growth Optimization Agent"
        subtitle="Synthesize historical performance into what worked, what stalled, controlled experiments, and next content bets."
      />

      <AgentWorkspaceBody st={st} stepKey="optimization" agentLabel="Growth Optimization Agent">
        {({ text }) => {
          const parsed = parseAgentMarkdown(text);
          const workedSec = findSections(parsed, [/worked/i, /success/i, /win/i, /strength/i, /best/i]);
          const failedSec = findSections(parsed, [/not work/i, /unsuccess/i, /weak/i, /gap/i, /stop/i, /avoid/i]);
          const actionSec = findSections(parsed, [/recommend/i, /improve/i, /action/i, /schedule/i, /next/i, /topic/i]);

          return (
            <>
              {text && (
                <div className="grid g2">
                  <InsightListCard
                    icon={CheckCircle2}
                    title="What Worked (Double Down)"
                    subtitle="Evidence-backed winning patterns"
                    accent="emerald"
                    items={workedSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 6)}
                  />
                  <InsightListCard
                    icon={AlertTriangle}
                    title="What Underperformed (Adjust or Drop)"
                    subtitle="Low-leverage tactics identified"
                    accent="amber"
                    items={failedSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 6)}
                  />
                </div>
              )}

              {text && (
                <InsightListCard
                  icon={Lightbulb}
                  title="Prioritized Optimization Playbook & Content Topics"
                  subtitle="Next strategic actions grounded in your historical results"
                  accent="rose"
                  items={actionSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 8)}
                />
              )}
            </>
          );
        }}
      </AgentWorkspaceBody>

      {/* Historical Weekly Comparison + Live Experiments Tracker */}
      <div className="grid g-main">
        <div className="card">
          <div className="card-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <SlidersHorizontal size={18} color="#f472b6" />
              <div><h3>Weekly Baseline Comparison</h3><p>Historical metrics informing optimization</p></div>
            </div>
          </div>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Metric</th><th className="num">Before</th><th className="num">Now</th><th>Delta</th></tr></thead>
              <tbody>
                {(gr.data?.metrics || []).slice(0, 6).map((m) => (
                  <tr key={m.key}>
                    <td><span className="metric-name"><i className="metric-dot" />{m.label}</span></td>
                    <td className="num">{m.available ? fmtNum(m.before) : 'n/a'}</td>
                    <td className="num"><b>{m.available ? fmtNum(m.after) : 'n/a'}</b></td>
                    <td>{m.available ? <Delta change={m.change} pct={m.pct} /> : <span className="delta flat">—</span>}</td>
                  </tr>
                ))}
                {!gr.data?.metrics?.length && <tr><td colSpan={4} style={{ color: 'var(--muted)', textAlign: 'center' }}>No snapshot history yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <FlaskConical size={18} color="#fbbf24" />
              <div><h3>Controlled Growth Experiments</h3><p>Measured against daily snapshots</p></div>
            </div>
            <Link className="btn sm primary" to="/experiments">Manage</Link>
          </div>
          {(exp.data || []).slice(0, 4).map((e) => (
            <div key={e.id} className="run-row">
              <div className="grow">
                <b>{e.title}</b>
                <small>{e.metric} · {e.duration_days}d · {e.status}</small>
              </div>
              <Delta change={e.result ? e.result.change : e.progress?.change} pct={e.result?.pct} />
            </div>
          ))}
          {!exp.data?.length && <p style={{ color: 'var(--muted)', margin: 0 }}>No experiments started yet.</p>}
        </div>
      </div>
    </>
  );
}
