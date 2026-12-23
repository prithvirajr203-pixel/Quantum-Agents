import { Compass, Handshake, History, Layers, ShieldCheck, Users } from 'lucide-react';
import { AgentWorkspaceBody, InsightListCard } from '../../components/AgentChrome';
import PageHero from '../../components/PageHero';
import { useSelectedRun } from '../../components/Report';
import { fmtDateTime } from '../../utils';
import { collectTokens, findSections, parseAgentMarkdown } from '../../utils/agentParser';

function AudienceNetworkGraph({ centerLabel, nodes }) {
  if (!nodes.length) return null;
  const shown = nodes.slice(0, 6);
  const cx = 230, cy = 145, rx = 165, ry = 98;
  return (
    <svg viewBox="0 0 460 290" className="constellation-svg" role="img" aria-label="Discovered audience cluster network">
      <defs>
        <radialGradient id="audCore" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f9a03f" stopOpacity="0.95" />
          <stop offset="60%" stopColor="#e1306c" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#833ab4" stopOpacity="0.9" />
        </radialGradient>
        <linearGradient id="audEdge" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#e1306c" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#818cf8" stopOpacity="0.5" />
        </linearGradient>
      </defs>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="rgba(190,165,255,0.12)" strokeDasharray="4 6" />
      {shown.map((label, i) => {
        const angle = (i / shown.length) * Math.PI * 2 - Math.PI / 2;
        const nx = cx + Math.cos(angle) * rx;
        const ny = cy + Math.sin(angle) * ry;
        const short = label.length > 20 ? `${label.slice(0, 18)}…` : label;
        return (
          <g key={label}>
            <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="url(#audEdge)" strokeWidth="1.8" />
            <circle cx={nx} cy={ny} r="28" fill="rgba(26,18,48,0.9)" stroke="rgba(192,132,252,0.55)" strokeWidth="1.5" />
            <circle cx={nx} cy={ny} r="4.5" fill="#f472b6" transform={`translate(0, -12)`} />
            <text x={nx} y={ny + 6} textAnchor="middle" fill="#efeaff" fontSize="10.5" fontWeight="600">
              {short}
            </text>
          </g>
        );
      })}
      <circle cx={cx} cy={cy} r="40" fill="url(#audCore)" stroke="rgba(255,255,255,0.35)" strokeWidth="2" />
      <text x={cx} y={cy - 2} textAnchor="middle" fill="#fff" fontSize="11.5" fontWeight="700">Post Target</text>
      <text x={cx} y={cy + 14} textAnchor="middle" fill="#fde7f3" fontSize="10">{centerLabel}</text>
    </svg>
  );
}

export default function AudienceAgent() {
  const st = useSelectedRun();

  return (
    <>
      <PageHero
        seed="yge-audience-crowd"
        icon={Users}
        eyebrow="AUDIENCE INTELLIGENCE PLATFORM"
        title="Audience Discovery Agent"
        subtitle="Dynamic audience segments, interest clusters, public communities, and collaboration partners mapped to this post."
      />

      <AgentWorkspaceBody st={st} stepKey="audience" agentLabel="Audience Discovery Agent">
        {({ text }) => {
          const parsed = parseAgentMarkdown(text);
          const segments = findSections(parsed, [/segment/i, /audience/i, /persona/i, /profile/i, /viewer/i]);
          const interests = findSections(parsed, [/interest/i, /topic/i, /need/i, /pain/i, /intent/i]);
          const communities = findSections(parsed, [/communit/i, /forum/i, /space/i, /group/i, /creator/i, /niche/i]);
          const collabs = findSections(parsed, [/collab/i, /partner/i, /creator/i, /page/i, /outreach/i]);

          const graphNodes = collectTokens(parsed, [/segment/i, /audience/i, /interest/i, /communit/i, /niche/i]);
          const segItems = segments.flatMap((s) => (s.bullets.length ? s.bullets : [s.body]));
          const intItems = interests.flatMap((s) => (s.bullets.length ? s.bullets : [s.body]));
          const commItems = communities.flatMap((s) => (s.bullets.length ? s.bullets : [s.body]));
          const collabItems = collabs.flatMap((s) => (s.bullets.length ? s.bullets : [s.body]));
          const interestTags = collectTokens(parsed, [/interest/i, /topic/i, /niche/i, /keyword/i]);

          return (
            <>
              {text && (
                <div className="grid g-main">
                  <div className="card">
                    <div className="card-head">
                      <div>
                        <h3>Connected Audience Constellation</h3>
                        <p>Live segments &amp; niches extracted from this run’s AI discovery</p>
                      </div>
                      <span className="pill approved"><ShieldCheck size={12} /> Public-safe discovery</span>
                    </div>
                    <AudienceNetworkGraph
                      centerLabel={`#${String(st.mediaId || '').slice(-5)}`}
                      nodes={graphNodes.length ? graphNodes : segItems.slice(0, 6)}
                    />
                  </div>

                  <div className="card insight-card accent-indigo">
                    <div className="card-head" style={{ marginBottom: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className="insight-ico indigo"><Layers size={17} /></span>
                        <div><h3>Interest Clusters</h3><p>Topics attracting high-intent viewers</p></div>
                      </div>
                    </div>
                    {interestTags.length > 0 ? (
                      <div className="chip-cloud">
                        {interestTags.slice(0, 18).map((tag) => <span key={tag} className="tag-pill indigo">{tag}</span>)}
                      </div>
                    ) : (
                      <ul className="insight-list">
                        {intItems.slice(0, 5).map((item, i) => <li key={i}>{item}</li>)}
                      </ul>
                    )}
                    <div className="note info" style={{ marginTop: 14 }}>
                      Researches public interest niches only — never scrapes private profiles or collects personal data.
                    </div>
                  </div>
                </div>
              )}

              {text && (
                <div className="grid g3">
                  <InsightListCard
                    icon={Users}
                    title="Target Audience Segments"
                    subtitle="Who engages most with this topic"
                    accent="rose"
                    items={segItems.slice(0, 6)}
                  />
                  <InsightListCard
                    icon={Compass}
                    title="Relevant Public Communities"
                    subtitle="Discussion spaces & niche creators"
                    accent="indigo"
                    items={commItems.slice(0, 6)}
                  />
                  <InsightListCard
                    icon={Handshake}
                    title="Collaboration Opportunities"
                    subtitle="Co-creation & shoutout fits"
                    accent="amber"
                    items={collabItems.slice(0, 6)}
                  />
                </div>
              )}

              {st.runs?.length > 0 && (
                <div className="card">
                  <div className="card-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <History size={18} color="#a78bfa" />
                      <div><h3>Discovery History</h3><p>Runs saved for Post {st.mediaId}</p></div>
                    </div>
                  </div>
                  {st.runs.map((r) => (
                    <div key={r.id} className="run-row">
                      <div className="grow">
                        <b>Run {r.id.slice(0, 8)}</b>
                        <small>{fmtDateTime(r.created_at)}</small>
                      </div>
                      <span className="pill">{r.status.replaceAll('_', ' ')}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          );
        }}
      </AgentWorkspaceBody>
    </>
  );
}
