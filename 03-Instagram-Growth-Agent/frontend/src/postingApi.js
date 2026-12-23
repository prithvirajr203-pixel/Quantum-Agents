// Posting Agent API (post-scoped Content & Hashtag Writing + default/uploaded media publishing).
import { tokenStore } from './api';

const BASE = import.meta.env.VITE_API_URL || '/api';

async function req(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  const t = tokenStore.get();
  if (t) headers.Authorization = `Bearer ${t}`;
  if (body) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(`${BASE}/posting${path}`, { method, headers, body: form || (body ? JSON.stringify(body) : undefined) });
  } catch {
    throw new Error('Backend not reachable. Is FastAPI running on port 8001?');
  }
  if (res.status === 401) { tokenStore.clear(); window.dispatchEvent(new Event('yge-logout')); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = data.detail;
    const msg = Array.isArray(d) ? d.map((x) => x.msg).join('. ') : d;
    if (res.status === 409 && /Connect your Instagram/i.test(String(msg))) window.dispatchEvent(new Event('yge-no-connection'));
    throw new Error(msg || `Request failed (${res.status})`);
  }
  return data;
}

export const posting = {
  insights: (mediaId, runId) => {
    const qs = new URLSearchParams();
    if (mediaId) qs.set('media_id', mediaId);
    if (runId) qs.set('run_id', runId);
    const q = qs.toString();
    return req(`/insights${q ? `?${q}` : ''}`);
  },
  drafts: () => req('/drafts'),
  draft: (id) => req(`/drafts/${id}`),
  fromPost: (media_id, run_id, brief = '', generate = true) =>
    req('/from-post', { method: 'POST', body: { media_id, run_id: run_id || null, brief, generate } }),
  upload: (files, brief, mediaId = '', runId = '', generate = false) => {
    const f = new FormData();
    files.forEach((x) => f.append('files', x));
    f.append('brief', brief || '');
    if (mediaId) f.append('media_id', mediaId);
    if (runId) f.append('run_id', runId);
    if (generate) f.append('generate', 'true');
    return req('/drafts', { method: 'POST', form: f });
  },
  photos: (id, files) => {
    const f = new FormData();
    files.forEach((x) => f.append('files', x));
    return req(`/drafts/${id}/photos`, { method: 'POST', form: f });
  },
  resetMedia: (id) => req(`/drafts/${id}/reset-media`, { method: 'POST' }),
  generate: (id, body = {}) => req(`/drafts/${id}/generate`, { method: 'POST', body }),
  edit: (id, body) => req(`/drafts/${id}`, { method: 'PATCH', body }),
  approve: (id, publish_at) => req(`/drafts/${id}/approve`, { method: 'POST', body: { publish_at: publish_at || null } }),
  unschedule: (id) => req(`/drafts/${id}/unschedule`, { method: 'POST' }),
  retry: (id) => req(`/drafts/${id}/retry`, { method: 'POST' }),
  remove: (id) => req(`/drafts/${id}`, { method: 'DELETE' }),
};
