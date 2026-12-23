import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Check, Copy, Hash, Search, Sparkles, Tag } from 'lucide-react';
import { api } from '../../api';
import { AgentWorkspaceBody, InsightListCard } from '../../components/AgentChrome';
import { Skeleton } from '../../components/Bits';
import PageHero from '../../components/PageHero';
import { useSelectedRun } from '../../components/Report';
import { useAsync } from '../../utils';
import { collectTokens, findSections, parseAgentMarkdown } from '../../utils/agentParser';

export default function HashtagAgent() {
  const st = useSelectedRun();
  const perf = useAsync(api.hashtagPerformance, []);
  const [copiedAll, setCopiedAll] = useState(false);

  const hist = perf.data?.hashtags || [];
  const topChart = hist.slice(0, 10).map((h) => ({ tag: h.tag, Interactions: h.avg_interactions, Likes: h.avg_likes }));

  return (
    <>
      <PageHero
        seed="yge-hashtag-neon"
        icon={Hash}
        eyebrow="KEYWORD & DISCOVERY LAB"
        title="Hashtag & Keyword Research"
        subtitle="Broad vs niche Instagram hashtags, caption search phrases, and verified historical performance from your own posts."
      />

      <AgentWorkspaceBody st={st} stepKey="hashtags" agentLabel="Hashtag Research Agent">
        {({ text }) => {
          const parsed = parseAgentMarkdown(text);
          const broadSec = findSections(parsed, [/broad/i, /high.?volume/i, /reach/i]);
          const nicheSec = findSections(parsed, [/niche/i, /specific/i, /micro/i, /long.?tail/i, /community/i]);
          const kwSec = findSections(parsed, [/keyword/i, /phrase/i, /search/i, /seo/i, /caption/i]);

          const extractTagList = (secs) =>
            Array.from(
              new Set(
                secs
                  .flatMap((s) => `${s.body}\n${s.bullets.join('\n')}`.match(/#[A-Za-z0-9_]+/g) || [])
                  .map((t) => t.trim())
              )
            );

          const broadTags = extractTagList(broadSec);
          const nicheTags = extractTagList(nicheSec);
          const otherTags = parsed.hashtags.filter((t) => !broadTags.includes(t) && !nicheTags.includes(t));
          const allTags = parsed.hashtags;
          const keywords = collectTokens(parsed, [/keyword/i, /search/i, /phrase/i, /seo/i]);

          const copyTags = () => {
            if (!allTags.length) return;
            navigator.clipboard?.writeText(allTags.join(' '));
            setCopiedAll(true);
            setTimeout(() => setCopiedAll(false), 1600);
          };

          return (
            <>
              {text && (
                <div className="grid g-main">
                  <div className="card">
                    <div className="card-head">
                      <div>
                        <h3>Hashtag Matrix</h3>
                        <p>{allTags.length ? `${allTags.length} hashtags extracted from this run` : 'Recommended Instagram hashtags'}</p>
                      </div>
                      {allTags.length > 0 && (
                        <button className="btn primary sm" onClick={copyTags}>
                          {copiedAll ? <Check size={14} /> : <Copy size={14} />}
                          {copiedAll ? 'Copied all tags' : `Copy all (${allTags.length})`}
                        </button>
                      )}
                    </div>

                    {broadTags.length > 0 && (
                      <div style={{ marginBottom: 16 }}>
                        <span className="mini-cap-label">Broad Discovery Hashtags</span>
                        <div className="chip-cloud" style={{ marginTop: 8 }}>
                          {broadTags.map((t) => <span key={t} className="tag-pill lg">{t}</span>)}
                        </div>
                      </div>
                    )}

                    {nicheTags.length > 0 && (
                      <div style={{ marginBottom: 16 }}>
                        <span className="mini-cap-label">Specific / Niche Hashtags</span>
                        <div className="chip-cloud" style={{ marginTop: 8 }}>
                          {nicheTags.map((t) => <span key={t} className="tag-pill lg indigo">{t}</span>)}
                        </div>
                      </div>
                    )}

                    {otherTags.length > 0 && (
                      <div>
                        <span className="mini-cap-label">{broadTags.length || nicheTags.length ? 'Additional Recommended Hashtags' : 'Recommended Hashtags'}</span>
                        <div className="chip-cloud" style={{ marginTop: 8 }}>
                          {otherTags.map((t) => <span key={t} className="tag-pill lg amber">{t}</span>)}
                        </div>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                    <div className="card insight-card accent-indigo">
                      <div className="card-head" style={{ marginBottom: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span className="insight-ico indigo"><Search size={17} /></span>
                          <div><h3>Search Phrases &amp; Caption Keywords</h3><p>Boost Instagram search discoverability</p></div>
                        </div>
                      </div>
                      {keywords.length > 0 ? (
                        <div className="chip-cloud">
                          {keywords.slice(0, 16).map((k) => <span key={k} className="tag-pill indigo">{k}</span>)}
                        </div>
                      ) : (
                        <ul className="insight-list">
                          {kwSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 5).map((item, i) => <li key={i}>{item}</li>)}
                        </ul>
                      )}
                    </div>

                    <InsightListCard
                      icon={Sparkles}
                      title="Search Opportunities"
                      subtitle="Measured context — no unverified trend claims"
                      accent="amber"
                      items={kwSec.flatMap((s) => s.bullets).slice(0, 4)}
                    />
                  </div>
                </div>
              )}

              {/* Real Hashtag History from Synced Account Posts */}
              <div className="card">
                <div className="card-head">
                  <div>
                    <h3>Measured Hashtag Performance History</h3>
                    <p>Calculated strictly from your own {perf.data?.posts_analyzed ?? '…'} synced Instagram posts · {perf.data?.note}</p>
                  </div>
                  <span className="pill"><Tag size={12} /> Verified IG history</span>
                </div>
                {perf.loading && <Skeleton h={180} />}
                {topChart.length > 0 && (
                  <div style={{ marginBottom: 18 }}>
                    <ResponsiveContainer width="100%" height={230}>
                      <BarChart data={topChart}>
                        <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                        <XAxis dataKey="tag" tick={{ fontSize: 11.5 }} />
                        <YAxis tick={{ fontSize: 12 }} width={40} />
                        <Tooltip />
                        <Bar dataKey="Interactions" name="Avg interactions" fill="#e1306c" radius={[5, 5, 0, 0]} />
                        <Bar dataKey="Likes" name="Avg likes" fill="#818cf8" radius={[5, 5, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
                {perf.data && !hist.length && <p style={{ color: 'var(--muted)', margin: 0 }}>No hashtags found in your synced captions yet.</p>}
                {hist.length > 0 && (
                  <div className="table-wrap">
                    <table className="t">
                      <thead>
                        <tr><th>Hashtag</th><th className="num">Posts</th><th className="num">Avg interactions</th><th className="num">Avg likes</th><th className="num">Avg ER</th><th /></tr>
                      </thead>
                      <tbody>
                        {hist.map((h) => (
                          <tr key={h.tag}>
                            <td><span className="metric-name"><Hash size={14} color="#f472b6" />{h.tag.replace(/^#/, '')}</span></td>
                            <td className="num">{h.posts}</td>
                            <td className="num">{h.avg_interactions}</td>
                            <td className="num">{h.avg_likes}</td>
                            <td className="num">{h.avg_engagement_rate === null ? 'Not available' : `${h.avg_engagement_rate}%`}</td>
                            <td>{h.small_sample && <span className="pill">small sample</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          );
        }}
      </AgentWorkspaceBody>
    </>
  );
}
