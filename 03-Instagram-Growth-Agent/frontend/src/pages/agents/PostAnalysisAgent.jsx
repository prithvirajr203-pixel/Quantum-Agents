import { Link } from 'react-router-dom';
import {
  Bookmark, ExternalLink, Eye, FileSearch, Hash, Heart, Lightbulb,
  MessageCircle, PenTool, Send, Share2, Sparkles, Tag, Target, Users,
} from 'lucide-react';
import { AgentWorkspaceBody, InsightListCard } from '../../components/AgentChrome';
import PageHero from '../../components/PageHero';
import PostMedia from '../../components/PostMedia';
import { useSelectedRun } from '../../components/Report';
import { useApp } from '../../store';
import { fmtCompact, fmtDate } from '../../utils';
import { collectTokens, findSections, parseAgentMarkdown } from '../../utils/agentParser';

export default function PostAnalysisAgent() {
  const st = useSelectedRun();
  const { select } = useApp();
  const post = st.post;

  return (
    <>
      <PageHero
        seed="yge-analysis-desk"
        icon={FileSearch}
        eyebrow="CONTENT INTELLIGENCE LABORATORY"
        title="Post Analysis Agent"
        subtitle="Caption structure, topic extraction, visual & audience fit, and content optimization for your selected Instagram post."
      >
        {st.mediaId && (
          <Link className="btn glass" to="/studio" onClick={() => select(st.mediaId, st.run?.id)}>
            <PenTool size={15} /> Refine caption &amp; hashtags
          </Link>
        )}
      </PageHero>

      <AgentWorkspaceBody st={st} stepKey="post_analysis" agentLabel="Post Analysis Agent">
        {({ text }) => {
          const parsed = parseAgentMarkdown(text);
          const keywords = collectTokens(parsed, [/keyword/i, /topic/i, /theme/i, /tag/i, /category/i]);
          const topicSec = findSections(parsed, [/topic/i, /category/i, /summary/i, /overview/i])[0];
          const audienceSec = findSections(parsed, [/audience/i, /viewer/i, /demographic/i, /target/i]);
          const potentialSec = findSections(parsed, [/engagement/i, /potential/i, /strength/i, /performance/i]);
          const recSec = findSections(parsed, [/recommend/i, /improve/i, /caption/i, /next/i, /suggest/i]);
          const captionTags = Array.from(new Set((post?.caption || '').match(/#[A-Za-z0-9_]+/g) || []));

          return (
            <>
              <div className="grid g-main">
                {/* Left: Live Instagram Post Lab Specimen */}
                <div className="card lab-specimen">
                  <div className="card-head">
                    <div>
                      <h3>Instagram Media Specimen</h3>
                      <p>{post ? `${post.media_type} · ${fmtDate(post.media_timestamp)}` : `Post ID ${st.mediaId}`}</p>
                    </div>
                    {post?.permalink && (
                      <a className="btn sm" href={post.permalink} target="_blank" rel="noreferrer">
                        <ExternalLink size={13} /> Open IG
                      </a>
                    )}
                  </div>
                  <div className="lab-media-split">
                    <PostMedia post={post || { media_id: st.mediaId }} />
                    <div className="lab-caption-box">
                      <span className="mini-cap-label">Original Caption</span>
                      <p className="lab-caption-text">{post?.caption || 'No caption synced yet for this post.'}</p>
                      {captionTags.length > 0 && (
                        <div className="chip-cloud" style={{ marginTop: 10 }}>
                          {captionTags.map((t) => <span key={t} className="tag-pill"><Hash size={11} />{t.slice(1)}</span>)}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="metrics-row" style={{ marginTop: 16 }}>
                    <div><b><Heart size={13} /> {fmtCompact(post?.like_count)}</b><span>Likes</span></div>
                    <div><b><MessageCircle size={13} /> {fmtCompact(post?.comments_count)}</b><span>Comments</span></div>
                    <div><b><Share2 size={13} /> {fmtCompact(post?.share_count)}</b><span>Shares</span></div>
                    <div><b><Bookmark size={13} /> {fmtCompact(post?.save_count)}</b><span>Saves</span></div>
                    <div><b><Eye size={13} /> {fmtCompact(post?.views_count)}</b><span>Views</span></div>
                  </div>
                </div>

                {/* Right: Topic, Category & Extracted Keyword Cloud */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  <div className="card insight-card accent-rose">
                    <div className="card-head" style={{ marginBottom: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className="insight-ico rose"><Tag size={17} /></span>
                        <div><h3>Topic &amp; Content Category</h3><p>Semantic classification</p></div>
                      </div>
                    </div>
                    <p style={{ margin: 0, color: '#e6dff7', fontSize: 14, lineHeight: 1.6 }}>
                      {topicSec?.bullets?.[0] || topicSec?.body?.slice(0, 340) || parsed.sections?.[0]?.body?.slice(0, 340) || 'Run Post Analysis to classify topic and content category.'}
                    </p>
                  </div>

                  <div className="card insight-card accent-indigo">
                    <div className="card-head" style={{ marginBottom: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className="insight-ico indigo"><Sparkles size={17} /></span>
                        <div><h3>Extracted Keywords</h3><p>Core discovery terms from post &amp; caption</p></div>
                      </div>
                    </div>
                    {keywords.length > 0 ? (
                      <div className="chip-cloud">
                        {keywords.slice(0, 16).map((k) => <span key={k} className="tag-pill indigo">{k}</span>)}
                      </div>
                    ) : (
                      <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13.5 }}>Keywords appear once analysis completes.</p>
                    )}
                  </div>
                </div>
              </div>

              {text && (
                <div className="grid g3">
                  <InsightListCard
                    icon={Users}
                    title="Target Audience"
                    subtitle="Intended viewers identified"
                    accent="indigo"
                    items={audienceSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 5)}
                  />
                  <InsightListCard
                    icon={Target}
                    title="Engagement Potential"
                    subtitle="Strengths & format signals"
                    accent="amber"
                    items={potentialSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 5)}
                  />
                  <InsightListCard
                    icon={Lightbulb}
                    title="Caption & Content Upgrades"
                    subtitle="Actionable improvements"
                    accent="emerald"
                    items={recSec.flatMap((s) => (s.bullets.length ? s.bullets : [s.body])).slice(0, 5)}
                  />
                </div>
              )}

              {post && (
                <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
                  <div>
                    <h3 style={{ fontSize: 16 }}>Ready to apply these caption &amp; keyword insights?</h3>
                    <p style={{ margin: '2px 0 0', color: 'var(--muted)', fontSize: 13 }}>Send this exact post context into the Posting Agent to draft an upgraded caption and hashtag set.</p>
                  </div>
                  <Link className="btn primary" to="/studio" onClick={() => select(post.media_id, st.run?.id)}>
                    <Send size={15} /> Open in Posting Agent
                  </Link>
                </div>
              )}
            </>
          );
        }}
      </AgentWorkspaceBody>
    </>
  );
}
