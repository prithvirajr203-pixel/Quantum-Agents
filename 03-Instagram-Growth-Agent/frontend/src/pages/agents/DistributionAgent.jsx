import { useState } from 'react';
import { Check, Compass, Copy, Handshake, Megaphone, Send, Share2, ShieldAlert, TrendingUp } from 'lucide-react';
import { AgentWorkspaceBody, InsightListCard } from '../../components/AgentChrome';
import PageHero from '../../components/PageHero';
import { useSelectedRun } from '../../components/Report';
import { findSections, parseAgentMarkdown } from '../../utils/agentParser';

function PromoCopyCard({ title, text }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="promo-snippet">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <b style={{ fontSize: 13.5, color: '#fff' }}>{title}</b>
        <button
          type="button"
          className="btn sm"
          onClick={() => {
            navigator.clipboard?.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          }}
        >
          {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p style={{ margin: 0, fontSize: 13.5, color: '#dcd3f5', lineHeight: 1.55 }}>{text}</p>
    </div>
  );
}

export default function DistributionAgent() {
  const st = useSelectedRun();

  return (
    <>
      <PageHero
        seed="yge-distribution-roads"
        icon={Share2}
        eyebrow="CONTENT DISTRIBUTION NETWORK"
        title="Content Distribution Agent"
        subtitle="Targeted Instagram community touchpoints, creator collaborations, and ready-to-share promotional copy variants."
      />

      <AgentWorkspaceBody st={st} stepKey="distribution" agentLabel="Content Distribution Agent">
        {({ text }) => {
          const parsed = parseAgentMarkdown(text);
          const channelSec = findSections(parsed, [/channel/i, /place/i, /opportunit/i, /share/i, /repost/i, /story/i]);
          const commSec = findSections(parsed, [/communit/i, /group/i, /forum/i, /niche/i]);
          const collabSec = findSections(parsed, [/collab/i, /partner/i, /creator/i, /cross/i]);
          const promoSec = findSections(parsed, [/promo/i, /caption/i, /description/i, /copy/i, /message/i]);
          const perfSec = findSections(parsed, [/track/i, /metric/i, /timing/i, /schedule/i, /performance/i]);

          const promos = promoSec.flatMap((s) =>
            s.bullets.length ? s.bullets.map((b, i) => ({ title: `${s.title} #${i + 1}`, text: b })) : [{ title: s.title, text: s.body }]
          );

          return (
            <>
              <div className="note info">
                <ShieldAlert size={17} style={{ flex: 'none' }} />
                <span>Permission-first distribution: recommendations prepare promotional angles for human review — nothing is auto-posted to external groups without your approval.</span>
              </div>

              {text && (
                <div className="grid g3">
                  <InsightListCard
                    icon={Send}
                    title="Distribution Channels"
                    subtitle="Instagram Stories, Reels & niche surfaces"
                    accent="rose"
                    items={channelSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 6)}
                  />
                  <InsightListCard
                    icon={Compass}
                    title="Relevant Communities"
                    subtitle="Permitted sharing & discussion hubs"
                    accent="indigo"
                    items={commSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 6)}
                  />
                  <InsightListCard
                    icon={Handshake}
                    title="Collaboration Angles"
                    subtitle="Creator tags, Collab posts & mentions"
                    accent="amber"
                    items={collabSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 6)}
                  />
                </div>
              )}

              {text && (
                <div className="grid g-main">
                  <div className="card">
                    <div className="card-head">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className="insight-ico rose"><Megaphone size={17} /></span>
                        <div>
                          <h3>Promotional Copy &amp; Share Prompts</h3>
                          <p>One-click copy for Instagram Stories, Collab DMs, or repost captions</p>
                        </div>
                      </div>
                    </div>
                    {promos.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {promos.slice(0, 5).map((p, idx) => <PromoCopyCard key={idx} title={p.title} text={p.text} />)}
                      </div>
                    ) : (
                      <p style={{ color: 'var(--muted)', margin: 0 }}>Promotional descriptions appear in the full brief below.</p>
                    )}
                  </div>

                  <InsightListCard
                    icon={TrendingUp}
                    title="Distribution Tracking & Timing"
                    subtitle="What to monitor after sharing"
                    accent="emerald"
                    items={perfSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 6)}
                  />
                </div>
              )}
            </>
          );
        }}
      </AgentWorkspaceBody>
    </>
  );
}
