import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, ExternalLink, Loader2, RefreshCw, RotateCcw, Send, Sparkles, Trash2, TriangleAlert, Upload } from 'lucide-react';
import { ErrorNote } from '../components/Bits';
import PageHero from '../components/PageHero';
import PostMedia from '../components/PostMedia';
import { posting } from '../postingApi';
import { useApp } from '../store';
import { fmtCompact, fmtDate, fmtDateTime } from '../utils';

const EDITABLE = ['draft', 'ready', 'failed'];
const ACCEPT_IMG = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
const LABEL = { draft: 'Draft', ready: 'Ready for approval', scheduled: 'Scheduled', publishing: 'Publishing…', published: 'Published', failed: 'Failed', cancelled: 'Cancelled' };
const pillClass = (s) => (s === 'published' ? 'approved' : s === 'failed' ? 'failed' : '');

const toLocalInput = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
function nextAtUtcHour(h) {
  const d = new Date();
  d.setUTCMinutes(0, 0, 0);
  d.setUTCHours(h);
  if (d.getTime() < Date.now() + 10 * 60000) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}
const parseTags = (t) => t.split(/[\s,]+/).map((x) => x.replace(/^#+/, '')).filter(Boolean);

export default function PostingAgent() {
  const { mediaId, runId, select } = useApp();
  const [drafts, setDrafts] = useState([]);
  const [know, setKnow] = useState(null);
  const [sel, setSel] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [brief, setBrief] = useState('');

  // Optional user-selected replacement photo before creating a new draft
  const [customFiles, setCustomFiles] = useState([]);
  const targetPickRef = useRef(null);
  const customPreviews = useMemo(() => customFiles.map((f) => URL.createObjectURL(f)), [customFiles]);
  useEffect(() => () => customPreviews.forEach(URL.revokeObjectURL), [customPreviews]);

  const load = useCallback(async () => {
    try {
      const [d, k] = await Promise.all([posting.drafts(), posting.insights(mediaId, runId)]);
      setDrafts(d);
      setKnow(k);
      if (!mediaId && k?.target?.media_id) {
        select(k.target.media_id, k.target.run_id || '');
      }
    } catch (x) {
      setErr(x.message);
    }
  }, [mediaId, runId, select]);

  useEffect(() => { load(); }, [load]);

  const active = drafts.some((d) => ['scheduled', 'publishing'].includes(d.status));
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(async () => {
      await load();
      if (sel && ['scheduled', 'publishing'].includes(sel.status)) {
        try { setSel(await posting.draft(sel.id)); } catch { /* keep */ }
      }
    }, 4000);
    return () => clearInterval(t);
  }, [active, load, sel]);

  const open = async (id) => {
    setErr('');
    try {
      setSel(await posting.draft(id));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (x) { setErr(x.message); }
  };

  const target = know?.target;
  const posts = know?.posts || [];
  const analyzedCount = posts.filter((p) => p.has_analysis).length;

  const clearCustomMedia = () => {
    setCustomFiles([]);
    if (targetPickRef.current) targetPickRef.current.value = '';
  };

  const generateForSelected = async () => {
    const targetId = target?.media_id || mediaId;
    if (!targetId) {
      setErr('Select a target post first.');
      return;
    }
    setBusy('generate');
    setErr('');
    try {
      const targetRun = target?.run_id || runId || '';
      const d = customFiles.length
        ? await posting.upload(customFiles, brief, targetId, targetRun, true)
        : await posting.fromPost(targetId, targetRun, brief, true);
      clearCustomMedia();
      setSel(d);
      await load();
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy('');
    }
  };

  const replaceDraftMedia = async (draft, files) => {
    if (!files?.length) return;
    setBusy(`replace-${draft.id}`);
    setErr('');
    try {
      const updated = await posting.photos(draft.id, files);
      if (sel?.id === draft.id) setSel(updated);
      await load();
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy('');
    }
  };

  const resetDraftMedia = async (draft) => {
    setBusy(`reset-${draft.id}`);
    setErr('');
    try {
      const updated = await posting.resetMedia(draft.id);
      if (sel?.id === draft.id) setSel(updated);
      await load();
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy('');
    }
  };

  const pickTarget = (id) => {
    const found = posts.find((p) => p.media_id === id);
    clearCustomMedia();
    select(id, found?.latest_run_id || '');
  };

  return (
    <>
      <PageHero
        seed="yge-posting-studio"
        icon={Send}
        title="Posting Agent"
        subtitle="Writes post-specific captions and hashtags from your selected post's analysis and metrics, using its existing media or your chosen photo."
      />
      <ErrorNote msg={err} />

      <div className="card" style={{ display: 'grid', gap: 14 }}>
        <div className="card-head" style={{ marginBottom: 0 }}>
          <div>
            <h3>Target post &amp; prior analysis</h3>
            <p>Content and hashtags are scoped strictly to this selected post.</p>
          </div>
          {know && (
            <small style={{ color: 'var(--muted)' }}>
              {know.limits.published_last_24h}/{know.limits.daily_limit} published in 24h
            </small>
          )}
        </div>

        <div className="field">
          <label htmlFor="target-post">Select target post ({analyzedCount} analyzed)</label>
          <select
            id="target-post"
            className="input"
            value={target?.media_id || mediaId || ''}
            onChange={(e) => pickTarget(e.target.value)}
          >
            {!posts.length && <option value="">No synced posts found yet</option>}
            {posts.map((p) => (
              <option key={p.media_id} value={p.media_id}>
                {p.has_analysis ? '[Analyzed] ' : '[No analysis yet] '}
                {p.media_type} · {fmtDate(p.media_timestamp)} · {(p.caption || 'No caption').slice(0, 55)}
              </option>
            ))}
          </select>
        </div>

        {!posts.length && (
          <div className="note err">
            <TriangleAlert size={18} style={{ flex: 'none' }} />
            <span>No synced Instagram posts found yet. Sync your account on the <Link to="/account"><b>Account</b></Link> page first.</span>
          </div>
        )}

        {target && (
          <>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ width: 96, flex: 'none' }}>
                {customPreviews.length > 0 ? (
                  <img src={customPreviews[0]} alt="Selected replacement" style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 12 }} />
                ) : (
                  <PostMedia post={target} />
                )}
              </div>
              <div style={{ flex: 1, minWidth: 220, display: 'grid', gap: 6 }}>
                <b>Post {target.media_id} · {target.media_type}</b>
                <span style={{ color: 'var(--muted)', fontSize: 13 }}>
                  {(target.caption || 'No caption on this post').slice(0, 180)}
                </span>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, color: 'var(--muted)' }}>
                  <span>Likes: <b>{fmtCompact(target.metrics?.likes)}</b></span>
                  <span>Comments: <b>{fmtCompact(target.metrics?.comments)}</b></span>
                  <span>Shares: <b>{fmtCompact(target.metrics?.shares)}</b></span>
                  <span>Saves: <b>{fmtCompact(target.metrics?.saves)}</b></span>
                  <span>Reach: <b>{fmtCompact(target.metrics?.reach)}</b></span>
                </div>
                {target.agents_used?.length > 0 && (
                  <small style={{ color: 'var(--muted)' }}>
                    Agent findings loaded: {target.agents_used.join(', ')}
                  </small>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
                  <button type="button" className="btn sm" disabled={!!busy} onClick={() => targetPickRef.current?.click()}>
                    <Upload size={14} /> {customFiles.length ? 'Replace image' : 'Select user photo'}
                  </button>
                  {customFiles.length > 0 && (
                    <button type="button" className="btn sm" disabled={!!busy} onClick={clearCustomMedia}>
                      <RotateCcw size={14} /> Reset to default post image
                    </button>
                  )}
                  <small style={{ color: 'var(--muted)' }}>
                    {customFiles.length
                      ? `${customFiles.length} custom photo${customFiles.length > 1 ? 's' : ''} selected for publishing`
                      : 'Using default post image for publishing (JPG, PNG, or WebP optional)'}
                  </small>
                  <input
                    ref={targetPickRef}
                    type="file"
                    accept={ACCEPT_IMG}
                    multiple
                    hidden
                    onChange={(e) => setCustomFiles(Array.from(e.target.files || []).slice(0, 10))}
                  />
                </div>
              </div>
            </div>

            {!target.has_post_analysis && (
              <div className="note info">
                <TriangleAlert size={18} style={{ flex: 'none' }} />
                <span>
                  No prior 10-agent analysis run exists for this specific post yet. You can still draft captions from its metrics and caption, or{' '}
                  <Link to="/selected"><b>run Selected Post Analysis</b></Link> first for stronger audience &amp; hashtag findings.
                </span>
              </div>
            )}
          </>
        )}

        {know && !know.gemini_ready && (
          <div className="note err">GEMINI_API_KEY is missing in .env, so the agent cannot generate captions. You can still edit and publish manually.</div>
        )}

        <div className="field">
          <label htmlFor="brief">Instructions for this post&apos;s caption &amp; hashtags (optional, any language)</label>
          <textarea
            id="brief"
            className="input"
            rows={2}
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="e.g. Focus on the key takeaway in Tamil, keep it short with 5 niche hashtags"
          />
        </div>

        <button
          className="btn primary"
          disabled={!!busy || !(target?.media_id || mediaId) || (know && !know.gemini_ready)}
          onClick={generateForSelected}
          style={{ justifySelf: 'start' }}
        >
          {busy === 'generate' ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
          {busy === 'generate' ? 'Writing caption & hashtags for this post…' : 'Write caption & hashtags for selected post'}
        </button>
      </div>

      {sel && (
        <Editor
          key={sel.id}
          draft={sel}
          know={know}
          onChange={(d) => { setSel(d); load(); }}
          onClose={() => setSel(null)}
          setErr={setErr}
        />
      )}

      <div className="card">
        <div className="card-head"><div><h3>Your drafts &amp; published posts</h3><p>Newest first</p></div></div>
        {!drafts.length && <p style={{ color: 'var(--muted)' }}>No drafts yet. Select a target post above and generate its caption and hashtags.</p>}
        <div style={{ display: 'grid', gap: 10 }}>
          {drafts.map((d) => (
            <DraftCard
              key={d.id}
              draft={d}
              busy={busy}
              onOpen={() => open(d.id)}
              onReplace={(files) => replaceDraftMedia(d, files)}
              onReset={() => resetDraftMedia(d)}
            />
          ))}
        </div>
      </div>
    </>
  );
}

function DraftCard({ draft, busy, onOpen, onReplace, onReset }) {
  const pickRef = useRef(null);
  const editable = EDITABLE.includes(draft.status);
  const canReset = editable && draft.source === 'upload' && Boolean(draft.concept?.target_media_id);
  const isBusy = busy === `replace-${draft.id}` || busy === `reset-${draft.id}`;

  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 8, borderRadius: 12, border: '1px solid var(--line, #ece8f6)' }}>
      <div
        onClick={onOpen}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && onOpen()}
        style={{ display: 'flex', gap: 12, alignItems: 'center', flex: 1, minWidth: 0, cursor: 'pointer' }}
      >
        {draft.previews?.[0]
          ? <img src={draft.previews[0]} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 10, flex: 'none' }} />
          : <div style={{ width: 64, height: 64, flex: 'none' }} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 600 }}>
            {draft.caption || draft.brief || '(no caption yet)'}
          </div>
          <small style={{ color: 'var(--muted)' }}>
            {draft.concept?.target_media_id ? `Target ${draft.concept.target_media_id} · ` : ''}
            {draft.source === 'existing_default' ? 'Default post image · ' : 'User photo · '}
            {draft.image_count} image{draft.image_count === 1 ? '' : 's'} ·{' '}
            {draft.scheduled_at && draft.status === 'scheduled' ? `goes live ${fmtDateTime(draft.scheduled_at)}` : fmtDateTime(draft.published_at || draft.created_at)}
          </small>
        </div>
      </div>

      {editable && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="btn sm" disabled={!!busy} onClick={() => pickRef.current?.click()}>
            {isBusy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} Replace image
          </button>
          {canReset && (
            <button type="button" className="btn sm" disabled={!!busy} onClick={onReset} title="Reset to default post image">
              <RotateCcw size={14} /> Reset
            </button>
          )}
          <input
            ref={pickRef}
            type="file"
            accept={ACCEPT_IMG}
            multiple
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files || []).slice(0, 10);
              if (files.length) onReplace(files);
              e.target.value = '';
            }}
          />
        </div>
      )}

      <span className={`pill ${pillClass(draft.status)}`} style={{ flex: 'none' }}>
        <i className="dot" />{LABEL[draft.status] || draft.status}
      </span>
    </div>
  );
}

function Editor({ draft, know, onChange, onClose, setErr }) {
  const [caption, setCaption] = useState(draft.caption || '');
  const [tags, setTags] = useState((draft.hashtags || []).map((t) => `#${t}`).join(' '));
  const [mode, setMode] = useState('now');
  const [when, setWhen] = useState(toLocalInput(new Date(Date.now() + 3600000)));
  const [busy, setBusy] = useState('');
  const [localPreviews, setLocalPreviews] = useState([]);
  const pick = useRef(null);

  useEffect(() => () => localPreviews.forEach(URL.revokeObjectURL), [localPreviews]);

  const editable = EDITABLE.includes(draft.status);
  const ao = draft.agent_output;
  const hours = know?.best_hours?.hours || [];
  const tagList = parseTags(tags);
  const length = (caption.trim() + (tagList.length ? `\n\n${tagList.map((t) => `#${t}`).join(' ')}` : '')).length;
  const noImage = draft.image_count === 0;
  const targetId = draft.concept?.target_media_id || know?.target?.media_id;
  const shownPreviews = localPreviews.length ? localPreviews : (draft.previews || []);

  const run = async (name, fn) => {
    setBusy(name); setErr('');
    try { onChange(await fn()); } catch (x) { setErr(x.message); } finally { setBusy(''); }
  };

  const save = () => run('save', () => posting.edit(draft.id, { caption, hashtags: tagList }));
  const approve = () => run('approve', async () => {
    if (editable) await posting.edit(draft.id, { caption, hashtags: tagList });
    return posting.approve(draft.id, mode === 'later' ? new Date(when).toISOString() : null);
  });
  const regenerate = () => {
    if (caption.trim() && !window.confirm('The agent will write a new caption and hashtags for this post. Continue?')) return;
    run('agent', async () => {
      const d = await posting.generate(draft.id, { media_id: targetId, run_id: draft.concept?.target_run_id || null });
      setCaption(d.caption || '');
      setTags((d.hashtags || []).map((t) => `#${t}`).join(' '));
      return d;
    });
  };
  const replacePhoto = async (e) => {
    const f = Array.from(e.target.files || []).slice(0, 10);
    if (!f.length) return;
    const tempUrls = f.map((file) => URL.createObjectURL(file));
    setLocalPreviews(tempUrls);
    setBusy('photo'); setErr('');
    try {
      const updated = await posting.photos(draft.id, f);
      setLocalPreviews([]);
      onChange(updated);
    } catch (x) {
      setLocalPreviews([]);
      setErr(x.message);
    } finally {
      setBusy('');
      if (pick.current) pick.current.value = '';
    }
  };
  const resetToDefault = () => run('reset', () => posting.resetMedia(draft.id));
  const remove = async () => {
    if (!window.confirm('Delete this draft?')) return;
    setBusy('del'); setErr('');
    try { await posting.remove(draft.id); onClose(); onChange(null); } catch (x) { setErr(x.message); } finally { setBusy(''); }
  };

  return (
    <div className="card" style={{ display: 'grid', gap: 14 }}>
      <div className="card-head" style={{ marginBottom: 0 }}>
        <div>
          <h3>{targetId ? `Post ${targetId} — Content & Hashtags` : 'Draft — Content & Hashtags'}</h3>
          <p>{draft.source === 'existing_default' ? 'Using existing/default post media for publishing' : 'Using user-selected photo for publishing'}</p>
        </div>
        <span className={`pill ${pillClass(draft.status)}`}><i className="dot" />{LABEL[draft.status] || draft.status}</span>
      </div>

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        {shownPreviews.map((p, i) => (p ? <img key={i} src={p} alt={`media ${i + 1}`} style={{ height: 150, borderRadius: 10 }} /> : null))}
        {editable && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn sm" disabled={!!busy} onClick={() => pick.current?.click()}>
              {busy === 'photo' ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} Replace image
            </button>
            {draft.source === 'upload' && targetId && (
              <button type="button" className="btn sm" disabled={!!busy} onClick={resetToDefault}>
                {busy === 'reset' ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />} Reset to default post image
              </button>
            )}
            <input ref={pick} type="file" accept={ACCEPT_IMG} multiple hidden onChange={replacePhoto} />
          </div>
        )}
      </div>

      {draft.status === 'failed' && draft.error && <div className="note err"><TriangleAlert size={18} style={{ flex: 'none' }} /><span>{draft.error}</span></div>}
      {draft.status === 'published' && (
        <div className="note info"><CheckCircle2 size={18} style={{ flex: 'none' }} />
          <span>Published. The growth agents are already analysing it. {draft.permalink && <a href={draft.permalink} target="_blank" rel="noreferrer">View on Instagram <ExternalLink size={12} /></a>}</span></div>
      )}
      {draft.status === 'scheduled' && <div className="note info"><Clock size={18} style={{ flex: 'none' }} /><span>Goes live {fmtDateTime(draft.scheduled_at)}. You can still unschedule it.</span></div>}
      {draft.status === 'publishing' && <div className="note info"><Loader2 size={18} className="spin" style={{ flex: 'none' }} /><span>Publishing to Instagram…</span></div>}

      {ao && (
        <div style={{ display: 'grid', gap: 8 }}>
          <div className="note info" style={{ alignItems: 'center' }}>
            <Sparkles size={18} style={{ flex: 'none' }} />
            <span><b>Confidence: {ao.confidence}</b>{ao.confidence_reason ? ` · ${ao.confidence_reason}` : ''}</span>
          </div>
          {ao.rationale && <div><b>Rationale:</b> {ao.rationale}</div>}
          {ao.evidence_used?.length > 0 && (
            <details>
              <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Post metrics &amp; findings used</summary>
              <ul>{ao.evidence_used.map((x) => <li key={x}>{x}</li>)}</ul>
            </details>
          )}
          {ao.risks?.length > 0 && <div className="note err"><TriangleAlert size={18} style={{ flex: 'none' }} /><span>{ao.risks.join(' · ')}</span></div>}
          {editable && ao.caption_options?.length > 1 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {ao.caption_options.map((o) => (
                <button key={o.label} type="button" className="btn sm" title={o.why} onClick={() => setCaption(o.caption)}>{o.label}</button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="field">
        <label htmlFor="cap">Caption</label>
        <textarea id="cap" className="input" rows={6} value={caption} disabled={!editable} onChange={(e) => setCaption(e.target.value)} />
        <small style={{ color: length > 2200 ? 'var(--bad, #c0392b)' : 'var(--muted)' }}>{length} / 2200 including hashtags</small>
      </div>
      <div className="field">
        <label htmlFor="tags">Hashtags (3 to 10 work best)</label>
        <input id="tags" className="input" value={tags} disabled={!editable} onChange={(e) => setTags(e.target.value)} placeholder="#niche #topic" />
      </div>

      {draft.warnings?.length > 0 && editable && <div className="note err"><TriangleAlert size={18} style={{ flex: 'none' }} /><span>{draft.warnings.join(' ')}</span></div>}

      {editable && !noImage && (
        <div style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <label><input type="radio" checked={mode === 'now'} onChange={() => setMode('now')} /> Publish now</label>
            <label><input type="radio" checked={mode === 'later'} onChange={() => setMode('later')} /> Schedule</label>
            {mode === 'later' && <input type="datetime-local" className="input" style={{ width: 230 }} value={when} onChange={(e) => setWhen(e.target.value)} />}
          </div>
          {mode === 'later' && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {hours.length > 0
                ? <>
                  <small style={{ color: 'var(--muted)' }}>Your best times ({know.best_hours.note}):</small>
                  {hours.map((h) => {
                    const d = nextAtUtcHour(h.hour_utc);
                    return <button key={h.hour_utc} type="button" className="btn sm" onClick={() => setWhen(toLocalInput(d))}>{d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</button>;
                  })}
                </>
                : <small style={{ color: 'var(--muted)' }}>{know?.best_hours?.note || 'No time hint yet.'}</small>}
            </div>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {editable && (
          <button className="btn primary" disabled={!!busy || noImage || !caption.trim() || length > 2200} onClick={approve} title={noImage ? 'Add a photo first' : ''}>
            {busy === 'approve' ? <Loader2 size={15} className="spin" /> : <Send size={15} />} {mode === 'later' ? 'Approve and schedule' : 'Approve and publish now'}
          </button>
        )}
        {editable && <button className="btn" disabled={!!busy} onClick={save}>{busy === 'save' && <Loader2 size={15} className="spin" />} Save changes</button>}
        {editable && targetId && (
          <button className="btn" disabled={!!busy} onClick={regenerate}>
            {busy === 'agent' ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} {ao ? 'Regenerate copy' : 'Generate copy'}
          </button>
        )}
        {draft.status === 'scheduled' && <button className="btn" disabled={!!busy} onClick={() => run('unsched', () => posting.unschedule(draft.id))}>Unschedule</button>}
        {draft.status === 'failed' && <button className="btn" disabled={!!busy} onClick={() => run('retry', () => posting.retry(draft.id))}><RefreshCw size={15} /> Make it editable again</button>}
        {EDITABLE.includes(draft.status) && <button className="btn bad" disabled={!!busy} onClick={remove}><Trash2 size={15} /> Delete</button>}
        <button className="btn" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
