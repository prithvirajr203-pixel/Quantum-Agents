import { useMemo, useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Check, HelpCircle, Loader2, MessageCircle, ShieldAlert, Sparkles, X } from 'lucide-react';
import { api } from '../api';
import { Empty, ErrorNote, Skeleton } from '../components/Bits';
import PageHero from '../components/PageHero';
import { Thumb } from '../components/PostMedia';
import RunReport, { CopyBtn } from '../components/Report';
import { fmtDateTime, fmtNum, useAsync } from '../utils';

const COLORS = { positive: '#19d999', neutral: '#a79cc8', negative: '#ff6b7b' };
const sentClass = (s) => (s === 'positive' ? 'pos' : s === 'negative' ? 'neg' : 'neu');

export default function Engagement() {
  const { data, loading, error, reload } = useAsync(api.engagement, []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [filter, setFilter] = useState('all');

  const recs = data?.records || [];
  const questionsCount = useMemo(() => recs.filter((r) => /question/i.test(r.category || '') || /\?/.test(r.comment_text || '')).length, [recs]);
  const flaggedCount = useMemo(() => recs.filter((r) => (r.safety_flags || []).length > 0 || /spam/i.test(r.category || '')).length, [recs]);
  const pendingCount = useMemo(() => recs.filter((r) => r.approval_status === 'pending' && r.response_recommended).length, [recs]);

  const shown = useMemo(() => recs.filter((r) => {
    if (filter === 'all') return true;
    if (filter === 'questions') return /question/i.test(r.category || '') || /\?/.test(r.comment_text || '');
    if (filter === 'flagged') return (r.safety_flags || []).length > 0 || /spam/i.test(r.category || '');
    return r.sentiment === filter || r.approval_status === filter;
  }), [recs, filter]);

  const counts = useMemo(() => {
    const c = { positive: 0, neutral: 0, negative: 0 };
    recs.forEach((r) => { if (c[r.sentiment] !== undefined) c[r.sentiment] += 1; });
    return c;
  }, [recs]);
  const pie = Object.entries(counts).filter(([, v]) => v > 0).map(([name, value]) => ({ name, value }));

  const analyze = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await api.analyzeComments();
      setMsg(r.note ? r.note : `Analyzed ${r.analyzed} comment(s). ${r.pending} still waiting.`);
      reload();
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  const [drafts, setDrafts] = useState({});
  const [sending, setSending] = useState(null);
  const send = async (r) => {
    const text = (drafts[r.id] ?? r.suggested_reply ?? '').trim();
    if (!text || !window.confirm(`Post this reply publicly on Instagram?\n\n${text}`)) return;
    setSending(r.id); setMsg('');
    try { await api.sendReply(r.id, text); setMsg('Reply posted on Instagram.'); } catch (e) { setMsg(e.message); } finally { setSending(null); reload(); }
  };
  const setStatus = async (id, s) => { await api.setEngagement(id, s).catch((e) => setMsg(e.message)); reload(); };

  return (
    <>
      <PageHero
        seed="yge-engagement-talk"
        icon={MessageCircle}
        eyebrow="CONVERSATION INTELLIGENCE HUB"
        title="Engagement Agent"
        subtitle="Comments are monitored automatically. Gemini classifies sentiment, detects spam & unanswered questions, and drafts natural replies for your approval."
      >
        <button className="btn primary" onClick={analyze} disabled={busy || !data?.gemini_ready}>
          {busy ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />} Analyze new comments
        </button>
      </PageHero>

      <ErrorNote msg={error} />
      {data && !data.gemini_ready && <div className="note">GEMINI_API_KEY is missing in the backend .env file, so comments cannot be analyzed yet.</div>}
      {msg && <div className="note info">{msg}</div>}

      {/* Conversation Intelligence Summary KPIs */}
      <div className="grid g4">
        <div className="card kpi c2">
          <div className="kpi-ico"><MessageCircle size={19} /></div>
          <div className="label">Comments Tracked</div>
          <div className="value">{fmtNum(data?.comments_total)}</div>
          <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>{fmtNum(data?.comments_pending)} waiting analysis</span>
        </div>
        <div className="card kpi c1">
          <div className="kpi-ico"><Sparkles size={19} /></div>
          <div className="label">Pending Approval</div>
          <div className="value">{fmtNum(pendingCount)}</div>
          <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>Natural replies drafted</span>
        </div>
        <div className="card kpi c4">
          <div className="kpi-ico"><HelpCircle size={19} /></div>
          <div className="label">Questions Detected</div>
          <div className="value">{fmtNum(questionsCount)}</div>
          <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>Priority audience replies</span>
        </div>
        <div className="card kpi c3">
          <div className="kpi-ico"><ShieldAlert size={19} /></div>
          <div className="label">Spam / Safety Flags</div>
          <div className="value">{fmtNum(flaggedCount)}</div>
          <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>Filtered automatically</span>
        </div>
      </div>

      <div className="grid g-main">
        <div className="card">
          <div className="card-head">
            <div><h3>Comment replies to review</h3><p>{shown.length} showing · natural, non-spam human-approved interactions</p></div>
            <div className="chips">
              {[
                ['all', 'All'],
                ['questions', 'Questions'],
                ['pending', 'Pending'],
                ['approved', 'Approved'],
                ['positive', 'Positive'],
                ['neutral', 'Neutral'],
                ['negative', 'Negative'],
                ['flagged', 'Flagged'],
              ].map(([k, label]) => (
                <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{label}</button>
              ))}
            </div>
          </div>
          {loading && <Skeleton h={200} />}
          {!loading && !shown.length && <Empty seed="yge-no-comments" title="No comments in this view">Once n8n saves comments, the backend analyzes them automatically. You can also press “Analyze new comments”.</Empty>}
          {shown.map((r) => (
            <div key={r.id} className="rec">
              <Thumb post={r.post || { media_id: r.post_id }} />
              <div>
                <p className="rec-text">“{r.comment_text}”</p>
                <div className="rec-tags">
                  <span className={`pill ${sentClass(r.sentiment)}`}>{r.sentiment}</span>
                  <span className="pill">{r.category}</span>
                  {(r.safety_flags || []).map((f) => <span key={f} className="pill failed">{f}</span>)}
                  <small style={{ color: 'var(--muted)' }}>{fmtDateTime(r.created_at)}</small>
                </div>
                {r.response_recommended && ['sent', 'sending', 'send_unknown'].includes(r.approval_status) && (
                  <div className="reply"><p>{r.suggested_reply}</p></div>
                )}
                {r.response_recommended && !['sent', 'sending', 'send_unknown'].includes(r.approval_status) && (
                  <textarea rows={3} style={{ width: '100%' }} value={drafts[r.id] ?? r.suggested_reply ?? ''} onChange={(e) => setDrafts({ ...drafts, [r.id]: e.target.value })} aria-label="Reply text" />
                )}
                {r.response_recommended ? (
                  <div className="rec-actions">
                    {r.approval_status === 'sent' && <small style={{ color: 'var(--muted)' }}>Sent to Instagram.</small>}
                    {r.approval_status === 'sending' && <small style={{ color: 'var(--muted)' }}>Sending. If this stays, check Instagram.</small>}
                    {r.approval_status === 'send_unknown' && <small style={{ color: 'var(--muted)' }}>May or may not be posted. Check Instagram.</small>}
                    {!['sent', 'sending', 'send_unknown'].includes(r.approval_status) && (
                      <>
                        <button className="btn sm ok" disabled={sending !== null} onClick={() => send(r)}><Check size={14} /> Approve &amp; Send</button>
                        <button className={`btn sm ${r.approval_status === 'rejected' ? 'bad' : ''}`} onClick={() => setStatus(r.id, 'rejected')}><X size={14} /> Reject</button>
                      </>
                    )}
                  </div>
                ) : <small style={{ color: 'var(--muted)' }}>No reply needed. {r.rationale}</small>}
              </div>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="card-head"><div><h3>Sentiment breakdown</h3><p>Across analyzed comments</p></div></div>
          {pie.length ? (
            <>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart><Pie data={pie} dataKey="value" nameKey="name" innerRadius={62} outerRadius={92} paddingAngle={3}>{pie.map((p) => <Cell key={p.name} fill={COLORS[p.name]} />)}</Pie><Tooltip /></PieChart>
              </ResponsiveContainer>
              <div className="legend">{Object.entries(counts).map(([k, v]) => <span key={k}><i style={{ background: COLORS[k] }} />{k} {v}</span>)}</div>
            </>
          ) : <p style={{ color: 'var(--muted)' }}>No sentiment data yet.</p>}
        </div>
      </div>

      <h3 style={{ fontSize: 20 }}>Engagement strategy for the selected post</h3>
      <RunReport stepKey="engagement" />
    </>
  );
}