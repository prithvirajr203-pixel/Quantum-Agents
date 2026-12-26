/* HexGenAI WhatsApp AI Command Center — Reference Design Connected to Live FastAPI + MongoDB */
const state = {
  section: "overview",
  summary: {},
  customers: [],
  conversations: [],
  analytics: null,
  status: null,
  knowledge: null,
  days: 7,
  activePhone: null,
  trendChart: null,
  distChart: null,
  autoTimer: null
};

const STATUS_LABELS = {
  new: "New",
  in_progress: "In Progress",
  qualified: "Qualified",
  converted: "Converted",
  lost: "Lost"
};

const GREEN_PALETTE = ["#0FA958", "#22C55E", "#6EE7B7", "#047857", "#34D399", "#10B981"];

/* Unread / Seen tracking (persisted in localStorage) */
const SEEN_KEY = "hexgenai_seen_counts";

function getSeenCounts() {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function getUnreadCount(conv) {
  const seen = getSeenCounts();
  const seenCount = Number(seen[conv.phone] || 0);
  const total = Number(conv.message_count || 0);
  return Math.max(0, total - seenCount);
}

function markSeen(phone, messageCount) {
  const seen = getSeenCounts();
  seen[phone] = Math.max(Number(seen[phone] || 0), Number(messageCount || 0));
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch (_) {}
}

function updateNavUnreadBadge() {
  const badge = document.getElementById("navChatsBadge");
  if (!badge) return;
  const unreadThreads = state.conversations.filter((c) => getUnreadCount(c) > 0).length;
  badge.textContent = unreadThreads;
  badge.style.display = unreadThreads > 0 ? "inline-flex" : "none";
}

function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function fmtTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function getInitials(name, phone) {
  const s = (name || phone || "?").trim();
  const parts = s.split(/\s+/).filter(Boolean);
  return (parts.length >= 2 ? parts[0][0] + parts[1][0] : s.slice(0, 2)).toUpperCase();
}

function avatarClass(idx) {
  return idx % 3 === 1 ? "alt" : idx % 3 === 2 ? "dark" : "";
}

function statusPill(st) {
  const key = STATUS_LABELS[st] ? st : "new";
  return `<span class="status-pill st-${key}">${esc(STATUS_LABELS[key])}</span>`;
}

function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 3000);
}

async function fetchJSON(url, opts) {
  const res = await fetch(url, opts);
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try { const j = await res.json(); if (j.detail) detail = j.detail; } catch (_) {}
    throw new Error(detail);
  }
  return res.json();
}

/* Navigation */
window.navigateTo = function (sec) {
  state.section = sec;
  document.querySelectorAll(".section").forEach((el) => el.classList.toggle("active", el.id === `sec-${sec}`));
  document.querySelectorAll(".nav-item").forEach((el) => el.classList.toggle("active", el.dataset.section === sec));
  document.getElementById("sidebar")?.classList.remove("open");

  if (sec === "chats" && !state.activePhone && state.conversations.length) {
    openThread(state.conversations[0].phone);
  }
  if (sec === "settings") {
    loadStatus();
    loadKnowledge();
  }
};

window.toggleSidebar = function () {
  document.getElementById("sidebar")?.classList.toggle("open");
};

window.openChat = function (phone) {
  navigateTo("chats");
  openThread(phone);
};

window.changeAnalyticsDays = async function (days) {
  state.days = Number(days) || 7;
  const sel = document.getElementById("askingRange");
  if (sel) sel.value = String(state.days);
  document.querySelectorAll("#trendTabs .pill-tab").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.days) === state.days);
  });
  await loadAnalytics();
};

/* Load all live data */
window.refreshAll = async function (silent = true) {
  try {
    const [summary, leadsRes, convRes, statusRes, analyticsRes] = await Promise.all([
      fetchJSON("/api/dashboard/summary"),
      fetchJSON("/api/dashboard/leads?limit=500"),
      fetchJSON("/api/dashboard/conversations?limit=200"),
      fetchJSON("/api/dashboard/status"),
      fetchJSON(`/api/dashboard/analytics?days=${state.days}`)
    ]);

    state.summary = summary;
    state.customers = leadsRes.leads || [];
    state.conversations = convRes.conversations || [];
    state.status = statusRes;
    state.analytics = analyticsRes;

    setAgentStatus(true, statusRes);
    renderKPIs();
    renderAskingAndDist();
    renderTrendChart();
    renderLiveChatsCard();
    renderRecentCard();
    renderChatPageList();
    renderCustomersTable();
    renderStatus();

    updateNavUnreadBadge();

    if (!silent) toast("Dashboard synced with MongoDB Atlas");
  } catch (err) {
    console.error("Dashboard load error:", err);
    setAgentStatus(false, null);
    if (!silent) toast(`Sync failed: ${err.message}`);
  }
};

function setAgentStatus(ok, s) {
  const pill = document.getElementById("agentStatusPill");
  const txt = document.getElementById("agentStatusText");
  if (!pill || !txt) return;
  if (ok && s?.mongodb_connected && s?.whatsapp_configured) {
    pill.classList.remove("offline");
    txt.textContent = "Agent Online";
  } else if (ok) {
    pill.classList.remove("offline");
    txt.textContent = s?.mongodb_connected ? "API Online" : "DB Issue";
  } else {
    pill.classList.add("offline");
    txt.textContent = "Offline";
  }
}

function renderKPIs() {
  const s = state.summary;
  const totalCust = s.total_customers || 0;
  const totalMsgs = s.total_messages || 0;
  const active = s.active_conversations || 0;
  const qualified = s.qualified_leads || 0;
  const qualRate = totalCust > 0 ? Math.round((qualified / totalCust) * 100) : 0;

  document.getElementById("kpiCustomers").textContent = totalCust.toLocaleString("en-IN");
  document.getElementById("kpiCustomersSub").textContent = s.total_conversations ? `${s.total_conversations} threads` : "Live";
  document.getElementById("kpiMessages").textContent = totalMsgs.toLocaleString("en-IN");
  document.getElementById("kpiMessagesSub").textContent = `${s.messages_today || 0} today`;
  document.getElementById("kpiActiveChats").textContent = active.toLocaleString("en-IN");
  document.getElementById("kpiActiveChatsSub").textContent = "Last 24h";
  document.getElementById("kpiQualified").textContent = qualified.toLocaleString("en-IN");
  document.getElementById("kpiQualifiedSub").textContent = `${qualRate}% rate`;
}

function renderAskingAndDist() {
  const svcs = (state.analytics?.top_services || []);
  const askingEl = document.getElementById("askingList");
  const legendEl = document.getElementById("distLegend");

  if (!svcs.length) {
    if (askingEl) askingEl.innerHTML = `<div class="empty-msg">No confirmed service interests recorded yet.</div>`;
    if (legendEl) legendEl.innerHTML = `<div class="empty-msg" style="padding:4px 0">No service data yet</div>`;
  } else {
    const maxCount = Math.max(...svcs.map((x) => x.count), 1);
    const totalCount = svcs.reduce((a, b) => a + b.count, 0) || 1;

    if (askingEl) {
      askingEl.innerHTML = svcs.slice(0, 4).map((item, i) => {
        const pct = Math.round((item.count / maxCount) * 100);
        const abbr = item.service.slice(0, 2).toUpperCase();
        return `
          <div class="asking-item">
            <div class="asking-ico" style="color:${GREEN_PALETTE[i % GREEN_PALETTE.length]}">${esc(abbr)}</div>
            <div class="asking-body">
              <div class="asking-top">
                <span class="asking-name">${esc(item.service)}</span>
                <span>${item.count}</span>
              </div>
              <div class="asking-track">
                <div class="asking-fill" style="width:${pct}%"></div>
              </div>
            </div>
          </div>
        `;
      }).join("");
    }

    if (legendEl) {
      legendEl.innerHTML = svcs.slice(0, 4).map((item, i) => {
        const pct = Math.round((item.count / totalCount) * 100);
        return `
          <div class="legend-row">
            <span class="legend-left">
              <span class="legend-dot" style="background:${GREEN_PALETTE[i % GREEN_PALETTE.length]}"></span>
              <span class="legend-name">${esc(item.service)}</span>
            </span>
            <span class="legend-pct">${pct}%</span>
          </div>
        `;
      }).join("");
    }
  }

  // Donut Chart
  const ctx = document.getElementById("distChart");
  if (ctx && window.Chart) {
    state.distChart?.destroy();
    const hasData = svcs.length > 0;
    state.distChart = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels: hasData ? svcs.map((x) => x.service) : ["No data"],
        datasets: [{
          data: hasData ? svcs.map((x) => x.count) : [1],
          backgroundColor: hasData ? svcs.map((_, i) => GREEN_PALETTE[i % GREEN_PALETTE.length]) : ["#E5EEE9"],
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "66%",
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: hasData,
            backgroundColor: "#0F172A",
            titleColor: "#fff",
            bodyColor: "#D1FAE5"
          }
        }
      }
    });
  }
}

async function loadAnalytics() {
  try {
    state.analytics = await fetchJSON(`/api/dashboard/analytics?days=${state.days}`);
    renderAskingAndDist();
    renderTrendChart();
  } catch (err) {
    console.error("Analytics error:", err);
  }
}

function renderTrendChart() {
  const ctx = document.getElementById("trendChart");
  const data = state.analytics;
  if (!ctx || !window.Chart || !data) return;

  state.trendChart?.destroy();
  const labels = (data.labels || []).map((iso) => {
    const d = new Date(iso + "T00:00:00Z");
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  });

  const g = ctx.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 180);
  grad.addColorStop(0, "rgba(16, 185, 86, 0.30)");
  grad.addColorStop(1, "rgba(16, 185, 86, 0.02)");

  state.trendChart = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [{
        label: "Messages",
        data: data.messages_per_day || [],
        borderColor: "#10B956",
        backgroundColor: grad,
        fill: true,
        tension: 0.4,
        borderWidth: 2.5,
        pointRadius: 3,
        pointHoverRadius: 6,
        pointBackgroundColor: "#10B956",
        pointBorderColor: "#fff",
        pointBorderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#1E293B",
          titleColor: "#E2E8F0",
          bodyColor: "#FFFFFF",
          padding: 10,
          cornerRadius: 8,
          callbacks: {
            label: (item) => `${item.raw} Messages`
          }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: "#64748B", font: { size: 10.5 }, maxTicksLimit: 7 } },
        y: { beginAtZero: true, grid: { color: "#EDF2EF" }, ticks: { color: "#64748B", precision: 0, font: { size: 10.5 } } }
      }
    }
  });
}

function renderLiveChatsCard() {
  const el = document.getElementById("liveChatsList");
  if (!el) return;
  const q = (document.getElementById("globalSearch")?.value || "").toLowerCase().trim();
  const rows = state.conversations.filter((c) => {
    if (!q) return true;
    return [c.name, c.phone, c.last_message].some((v) => String(v || "").toLowerCase().includes(q));
  }).slice(0, 6);

  if (!rows.length) {
    el.innerHTML = `<div class="empty-msg">No WhatsApp conversations found.</div>`;
    return;
  }

  el.innerHTML = rows.map((c, idx) => {
    const unread = getUnreadCount(c);
    return `
    <div class="live-item" onclick="openChat('${esc(c.phone)}')">
      <div class="avatar ${avatarClass(idx)}">${esc(getInitials(c.name, c.phone))}</div>
      <div class="live-body">
        <div class="live-name">${esc(c.name || c.phone)}</div>
        <div class="live-msg">${esc(c.last_message || "No messages")}</div>
      </div>
      <div class="live-meta">
        <span class="live-time">${esc(fmtTime(c.last_message_at))}</span>
        ${unread > 0 ? `<span class="msg-badge">${unread}</span>` : ""}
      </div>
    </div>
  `;
  }).join("");
}

function renderRecentCard() {
  const el = document.getElementById("recentConvList");
  if (!el) return;
  const q = (document.getElementById("globalSearch")?.value || "").toLowerCase().trim();
  const rows = state.conversations.filter((c) => {
    if (!q) return true;
    return [c.name, c.phone, c.last_message].some((v) => String(v || "").toLowerCase().includes(q));
  }).slice(0, 3);

  if (!rows.length) {
    el.innerHTML = `<div class="empty-msg">No recent customer conversations yet.</div>`;
    return;
  }

  el.innerHTML = rows.map((c, idx) => `
    <div class="recent-item" onclick="openChat('${esc(c.phone)}')">
      <div class="avatar ${avatarClass(idx)}">${esc(getInitials(c.name, c.phone))}</div>
      <div class="live-body">
        <div class="live-name">${esc(c.name || c.phone)}</div>
        <div class="live-msg">${esc(c.last_message || "No messages")}</div>
      </div>
      <div class="live-meta">
        <span class="live-time">${esc(fmtTime(c.last_message_at))}</span>
        ${statusPill(c.lead_status)}
      </div>
    </div>
  `).join("");
}

/* Full Chats Page */
window.renderChatPageList = function () {
  const el = document.getElementById("chatPageList");
  if (!el) return;
  const q = (document.getElementById("chatSearch")?.value || document.getElementById("globalSearch")?.value || "").toLowerCase().trim();
  const st = document.getElementById("chatStatusFilter")?.value || "all";

  const rows = state.conversations.filter((c) => {
    if (st === "active" && !c.is_active) return false;
    if (st !== "all" && st !== "active" && c.lead_status !== st) return false;
    if (!q) return true;
    return [c.name, c.phone, c.last_message, c.interested_service].some((v) => String(v || "").toLowerCase().includes(q));
  });

  if (!rows.length) {
    el.innerHTML = `<div class="empty-msg">No matching conversations.</div>`;
    return;
  }

  el.innerHTML = rows.map((c, idx) => {
    const unread = getUnreadCount(c);
    return `
    <div class="chat-row ${state.activePhone === c.phone ? "active" : ""}" onclick="openThread('${esc(c.phone)}')">
      <div class="avatar ${avatarClass(idx)}">${esc(getInitials(c.name, c.phone))}</div>
      <div class="live-body">
        <div class="live-name">${esc(c.name || c.phone)}</div>
        <div class="live-msg">${esc(c.last_message)}</div>
      </div>
      <div class="live-meta">
        <span class="live-time">${esc(fmtTime(c.last_message_at))}</span>
        ${unread > 0 ? `<span class="msg-badge">${unread}</span>` : ""}
      </div>
    </div>
  `;
  }).join("");
};

window.openThread = async function (phone) {
  state.activePhone = phone;
  renderChatPageList();
  const wrap = document.getElementById("threadMessages");
  if (wrap) wrap.innerHTML = `<div class="empty-msg">Loading messages...</div>`;

  try {
    const data = await fetchJSON(`/api/dashboard/conversations/${encodeURIComponent(phone)}?limit=200`);
    markSeen(phone, data.message_count);
    renderChatPageList();
    renderLiveChatsCard();
    updateNavUnreadBadge();
    const cust = data.customer || {};
    document.getElementById("threadTitle").textContent = cust.name || phone;
    document.getElementById("threadSub").textContent = `${phone}${cust.interested_service ? " · " + cust.interested_service : ""} · ${data.message_count} messages`;
    document.getElementById("threadBadge").innerHTML = statusPill(cust.lead_status || "new");
    const btn = document.getElementById("threadProfileBtn");
    if (btn) {
      btn.style.display = "inline-block";
      btn.onclick = () => openDrawer(phone);
    }

    if (!data.messages.length) {
      wrap.innerHTML = `<div class="empty-msg">No messages yet.</div>`;
      return;
    }

    wrap.innerHTML = data.messages.map((m) => `
      <div class="bubble-wrap ${m.role === "assistant" ? "assistant" : "user"}">
        <div class="bubble">${esc(m.content)}</div>
        <div class="bubble-meta">${m.role === "assistant" ? "HexGenAI Agent" : esc(cust.name || "Customer")} · ${esc(fmtDateTime(m.timestamp))}</div>
      </div>
    `).join("");
    wrap.scrollTop = wrap.scrollHeight;
  } catch (err) {
    if (wrap) wrap.innerHTML = `<div class="empty-msg">Failed to load chat: ${esc(err.message)}</div>`;
  }
};

/* Customers Page */
window.renderCustomersTable = function () {
  const tbody = document.getElementById("customersTableBody");
  if (!tbody) return;
  const q = (document.getElementById("custSearch")?.value || document.getElementById("globalSearch")?.value || "").toLowerCase().trim();
  const st = document.getElementById("custStatusFilter")?.value || "all";

  const rows = state.customers.filter((c) => {
    if (st !== "all" && (c.lead_status || "new") !== st) return false;
    if (!q) return true;
    return [c.name, c.phone, c.company, c.email, c.interested_service, c.requirement]
      .some((v) => String(v || "").toLowerCase().includes(q));
  });

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-msg">No customer records found.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map((c) => `
    <tr>
      <td>
        <div class="cell-main">${esc(c.name || "Unknown Customer")}</div>
        <div class="cell-sub">${esc(c.phone || "—")}</div>
      </td>
      <td>
        <div class="cell-main" style="font-weight:500">${esc(c.company || "Skipped / Personal")}</div>
        <div class="cell-sub">${esc(c.email || "No email")}</div>
      </td>
      <td>${esc(c.interested_service || "—")}</td>
      <td style="max-width:260px">${esc(c.requirement || "—")}</td>
      <td>${statusPill(c.lead_status || "new")}</td>
      <td>
        <div class="toolbar">
          <button class="btn-outline" onclick="openDrawer('${esc(c.phone)}')">Details</button>
          <button class="btn-green" style="padding:7px 12px;font-size:12px" onclick="openChat('${esc(c.phone)}')">Chat</button>
        </div>
      </td>
    </tr>
  `).join("");
};

window.exportCustomersCSV = function () {
  const headers = ["Name", "Phone", "Company", "Email", "Interested Service", "Requirement", "Lead Status", "Updated At"];
  const lines = [headers.join(",")];
  state.customers.forEach((c) => {
    lines.push([c.name, c.phone, c.company, c.email, c.interested_service, c.requirement, c.lead_status || "new", c.updated_at]
      .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","));
  });
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `hexgenai-customers-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast("Customers CSV exported");
};

/* Customer Detail Drawer */
window.openDrawer = async function (phone) {
  const backdrop = document.getElementById("drawerBackdrop");
  const body = document.getElementById("drawerBody");
  if (!backdrop || !body) return;
  backdrop.classList.add("open");
  body.innerHTML = `<div class="empty-msg">Loading profile...</div>`;

  try {
    const res = await fetchJSON(`/api/dashboard/leads/${encodeURIComponent(phone)}`);
    const c = res.customer || {};
    body.innerHTML = `
      <div style="display:flex;align-items:center;gap:12px">
        <div class="avatar">${esc(getInitials(c.name, c.phone))}</div>
        <div>
          <div style="font-size:16px;font-weight:700">${esc(c.name || "Unknown Customer")}</div>
          <div style="font-size:12px;color:var(--muted)">${esc(c.phone)}</div>
        </div>
        <div style="margin-left:auto">${statusPill(c.lead_status || "new")}</div>
      </div>
      <div class="detail-box"><div class="detail-k">Interested Service</div><div class="detail-v">${esc(c.interested_service || "—")}</div></div>
      <div class="detail-box"><div class="detail-k">Requirement</div><div class="detail-v">${esc(c.requirement || "—")}</div></div>
      <div class="detail-box"><div class="detail-k">Company (Optional)</div><div class="detail-v">${esc(c.company || "Skipped / Not provided")}</div></div>
      <div class="detail-box"><div class="detail-k">Email (Optional)</div><div class="detail-v">${esc(c.email || "Not provided")}</div></div>
      <div class="detail-box"><div class="detail-k">Last Updated</div><div class="detail-v">${esc(fmtDateTime(c.updated_at))}</div></div>
      <div class="toolbar">
        <button class="btn-green" onclick="closeDrawer();openChat('${esc(c.phone)}')">Open Chat</button>
        <button class="btn-outline" onclick="updateLeadStatus('${esc(c.phone)}','converted')">Mark Converted</button>
        <button class="btn-danger" onclick="updateLeadStatus('${esc(c.phone)}','lost')">Mark Lost</button>
      </div>
    `;
  } catch (err) {
    body.innerHTML = `<div class="empty-msg">Error: ${esc(err.message)}</div>`;
  }
};

window.closeDrawer = function () {
  document.getElementById("drawerBackdrop")?.classList.remove("open");
};

window.updateLeadStatus = async function (phone, newStatus) {
  let key = sessionStorage.getItem("hexgenai_admin_key") || "";
  if (!key) {
    key = window.prompt("Enter KNOWLEDGE_ADMIN_KEY to update lead status:") || "";
    if (!key) return;
    sessionStorage.setItem("hexgenai_admin_key", key);
  }
  try {
    await fetchJSON(`/api/dashboard/leads/${encodeURIComponent(phone)}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-Admin-Key": key },
      body: JSON.stringify({ status: newStatus })
    });
    toast(`Lead marked as ${newStatus}`);
    await refreshAll(true);
    openDrawer(phone);
  } catch (err) {
    if (String(err.message).toLowerCase().includes("unauthorized")) sessionStorage.removeItem("hexgenai_admin_key");
    toast(`Update failed: ${err.message}`);
  }
};

/* Settings & Knowledge Base */
window.loadStatus = async function () {
  try {
    state.status = await fetchJSON("/api/dashboard/status");
    renderStatus();
  } catch (err) {
    console.error("Status error:", err);
  }
};

function renderStatus() {
  const s = state.status;
  if (!s) return;
  const set = (id, ok, yes, no) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = ok ? yes : no;
    el.className = ok ? "ok" : "bad";
  };
  set("stMongo", s.mongodb_connected, "Connected (hexgenai)", "Disconnected");
  set("stWa", s.whatsapp_configured, `Configured (${s.graph_api_version})`, "Missing credentials");
  set("stVerify", s.whatsapp_verify_token_configured, "Configured", "Missing");
  set("stGroq", s.groq_configured, `Configured (${s.groq_model})`, "Missing API key");
  set("stAdmin", s.knowledge_admin_key_configured, "Protected", "Not set");
  document.getElementById("stDomain").textContent = s.knowledge_domain || "hexgenai.in";
  document.getElementById("stChunks").textContent = `${s.knowledge_chunks || 0} chunks`;
}

window.loadKnowledge = async function () {
  const el = document.getElementById("kbList");
  if (!el) return;
  try {
    const kb = await fetchJSON("/api/dashboard/knowledge");
    state.knowledge = kb;
    if (!kb.sources || !kb.sources.length) {
      el.innerHTML = `<div class="empty-msg">No indexed knowledge pages yet.</div>`;
      return;
    }
    el.innerHTML = kb.sources.map((s) => `
      <div class="kb-card">
        <strong>${esc(s.title)}</strong>
        <a href="${esc(s.source_url)}" target="_blank" rel="noopener noreferrer">${esc(s.source_url)}</a>
        <div style="font-size:12px;color:#64748B;margin-top:4px">${s.chunk_count} chunks · ${esc(fmtDateTime(s.last_indexed_at))}</div>
      </div>
    `).join("");
  } catch (err) {
    el.innerHTML = `<div class="empty-msg">Failed to load knowledge base: ${esc(err.message)}</div>`;
  }
};

window.triggerRecrawl = async function () {
  const url = (document.getElementById("crawlUrl")?.value || "").trim() || "https://hexgenai.in";
  let key = sessionStorage.getItem("hexgenai_admin_key") || "";
  if (!key) {
    key = window.prompt("Enter KNOWLEDGE_ADMIN_KEY to re-crawl the website:") || "";
    if (!key) return;
    sessionStorage.setItem("hexgenai_admin_key", key);
  }
  const btn = document.getElementById("crawlBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Crawling..."; }
  try {
    const res = await fetchJSON("/api/knowledge/crawl", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Admin-Key": key },
      body: JSON.stringify({ url, max_pages: 30 })
    });
    toast(`Indexed ${res.pages_read} pages (${res.knowledge_chunks_saved} chunks)`);
    loadKnowledge();
    loadStatus();
  } catch (err) {
    if (String(err.message).toLowerCase().includes("unauthorized")) sessionStorage.removeItem("hexgenai_admin_key");
    toast(`Crawl failed: ${err.message}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Re-Crawl Website"; }
  }
};

window.saveAdminKey = function () {
  const input = document.getElementById("adminKeyInput");
  const val = (input?.value || "").trim();
  if (val) {
    sessionStorage.setItem("hexgenai_admin_key", val);
    input.value = "";
    toast("Admin key saved for this session");
  } else {
    sessionStorage.removeItem("hexgenai_admin_key");
    toast("Admin key cleared");
  }
};

window.toggleAutoRefresh = function (on) {
  clearInterval(state.autoTimer);
  if (on) state.autoTimer = setInterval(() => refreshAll(true), 20000);
};

window.onGlobalSearch = function () {
  renderLiveChatsCard();
  renderRecentCard();
  renderChatPageList();
  renderCustomersTable();
};

document.addEventListener("DOMContentLoaded", () => {
  refreshAll(true);
  state.autoTimer = setInterval(() => refreshAll(true), 20000);
});
