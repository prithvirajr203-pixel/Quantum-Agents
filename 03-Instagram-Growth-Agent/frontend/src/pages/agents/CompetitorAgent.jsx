import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Layers, Shield, Sparkles, Swords } from 'lucide-react';
import { api } from '../../api';
import { AgentWorkspaceBody, InsightListCard } from '../../components/AgentChrome';
import PageHero from '../../components/PageHero';
import { useSelectedRun } from '../../components/Report';
import { useAsync } from '../../utils';
import { findSections, parseAgentMarkdown } from '../../utils/agentParser';

const TYPE_LABEL = { IMAGE: 'Photos', VIDEO: 'Reels', CAROUSEL_ALBUM: 'Carousels' };

export default function CompetitorAgent() {
  const st = useSelectedRun();
  const posts = useAsync(api.posts, []);

  const formatBench = useMemo(() => {
    const groups = {};
    (posts.data || []).forEach((p) => {
      const t = TYPE_LABEL[p.media_type] || p.media_type || 'Other';
      if (!groups[t]) groups[t] = { format: t, count: 0, likes: 0, comments: 0, saves: 0, shares: 0 };
      groups[t].count += 1;
      groups[t].likes += p.like_count || 0;
      groups[t].comments += p.comments_count || 0;
      groups[t].saves += p.save_count || 0;
      groups[t].shares += p.share_count || 0;
    });
    return Object.values(groups).map((g) => ({
      format: g.format,
      Posts: g.count,
      'Avg Likes': Math.round(g.likes / g.count),
      'Avg Saves': Math.round(g.saves / g.count),
      'Avg Shares': Math.round(g.shares / g.count),
    }));
  }, [posts.data]);

  return (
    <>
      <PageHero
        seed="yge-competitor-chess"
        icon={Swords}
        eyebrow="COMPETITIVE INTELLIGENCE RADAR"
        title="Competitor Research Agent"
        subtitle="Study public competitor positioning, winning content formats, and whitespace opportunities to differentiate your Instagram brand."
      />

      <AgentWorkspaceBody st={st} stepKey="competitors" agentLabel="Competitor Research Agent">
        {({ text }) => {
          const parsed = parseAgentMarkdown(text);
          const compSec = findSections(parsed, [/competitor/i, /page/i, /account/i, /benchmark/i, /landscape/i]);
          const patternSec = findSections(parsed, [/format/i, /pattern/i, /working/i, /strength/i, /topic/i]);
          const gapSec = findSections(parsed, [/gap/i, /different/i, /opportunit/i, /recommend/i, /unique/i]);

          return (
            <>
              <div className="note info">
                <Shield size={17} style={{ flex: 'none' }} />
                <span>Originality guardrail: competitor analysis identifies public format trends and whitespace gaps so your content stands out — never copy competitor posts.</span>
              </div>

              {formatBench.length > 0 && (
                <div className="card">
                  <div className="card-head">
                    <div>
                      <h3>Your Format Mix &amp; Engagement Benchmark</h3>
                      <p>Measured averages from your own synced Instagram posts ({posts.data?.length} posts)</p>
                    </div>
                  </div>
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={formatBench}>
                      <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                      <XAxis dataKey="format" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} width={40} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="Avg Likes" fill="#e1306c" radius={[5, 5, 0, 0]} />
                      <Bar dataKey="Avg Saves" fill="#f9a03f" radius={[5, 5, 0, 0]} />
                      <Bar dataKey="Avg Shares" fill="#4f5bd5" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              {text && (
                <div className="grid g3">
                  <InsightListCard
                    icon={Swords}
                    title="Public Competitor Landscape"
                    subtitle="Relevant public accounts & positioning"
                    accent="rose"
                    items={compSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 6)}
                  />
                  <InsightListCard
                    icon={Layers}
                    title="Winning Content Patterns"
                    subtitle="Formats & angles generating discussion"
                    accent="indigo"
                    items={patternSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 6)}
                  />
                  <InsightListCard
                    icon={Sparkles}
                    title="Differentiation & Content Gaps"
                    subtitle="How to stand apart from competitors"
                    accent="amber"
                    items={gapSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 6)}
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
