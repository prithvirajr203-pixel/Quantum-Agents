const BASE = import.meta.env.VITE_API_URL || '/api';

export const tokenStore = {
  get: () => localStorage.getItem('yge_token') || '',
  set: (t) => localStorage.setItem('yge_token', t),
  clear: () => localStorage.removeItem('yge_token'),
};

async function request(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const t = tokenStore.get();
  if (t) headers.Authorization = `Bearer ${t}`;
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Backend not reachable. Is FastAPI running on port 8001?');
  }
  if (res.status === 401 && path !== '/auth/login') {
    tokenStore.clear();
    window.dispatchEvent(new Event('yge-logout'));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = data.detail;
    const msg = Array.isArray(d) ? d.map((x) => x.msg).join('. ') : d;   // FastAPI validation errors come as an array
    if (res.status === 409 && /Connect your Instagram/i.test(String(msg))) window.dispatchEvent(new Event('yge-no-connection'));
    throw new Error(msg || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  signup: (email, password, invite_code) => request('/auth/signup', { method: 'POST', body: { email, password, invite_code } }),
  health: () => request('/health'),
  me: () => request('/me'),
  connection: () => request('/connection'),
  connect: (account_id, access_token) => request('/connection', { method: 'POST', body: { account_id, access_token } }),
  syncNow: () => request('/connection/sync', { method: 'POST' }),
  disconnect: (deleteData) => request(`/connection?delete_data=${deleteData ? 'true' : 'false'}`, { method: 'DELETE' }),
  overview: () => request('/overview'),
  growth: (period) => request(`/growth?period=${period}`),
  posts: () => request('/posts'),
  post: (id) => request(`/posts/${id}`),
  postRuns: (id) => request(`/posts/${id}/runs`),
  hashtagPerformance: () => request('/hashtags/performance'),
  dismissNew: (id) => request(`/detected/${id}/dismiss`, { method: 'POST' }),
  reelAnalysis: (id) => request(`/reels/${id}/analysis`),
  analyzeReel: (id) => request(`/reels/${id}/analyze`, { method: 'POST' }),
  createRun: (media_id) => request('/runs', { method: 'POST', body: { media_id } }),
  runs: (limit = 100) => request(`/runs?limit=${limit}`),
  run: (id) => request(`/runs/${id}`),
  decide: (id, decision) => request(`/runs/${id}/decision`, { method: 'POST', body: { decision } }),
  engagement: () => request('/engagement'),
  analyzeComments: () => request('/engagement/analyze', { method: 'POST' }),
  sendReply: (id, reply) => request(`/engagement/${id}/send`, { method: 'POST', body: { reply } }),
  setEngagement: (id, approval_status) => request(`/engagement/${id}`, { method: 'PATCH', body: { approval_status } }),
  reports: () => request('/reports'),
  generateReport: (kind) => request('/reports/generate', { method: 'POST', body: { kind } }),
  experiments: () => request('/experiments'),
  createExperiment: (body) => request('/experiments', { method: 'POST', body }),
  cancelExperiment: (id) => request(`/experiments/${id}/cancel`, { method: 'POST' }),
  monitoring: () => request('/monitoring'),
  saveSettings: (changes) => request('/settings', { method: 'PUT', body: changes }),
  audit: () => request('/audit'),
};