/**
 * 100% Pure Static PW Portal Client
 * Direct browser fetch to https://a.pimaxer.in
 * 0 Server Proxies | 0 Cloudflare Workers consumed
 */

const API_BASE = "https://a.pimaxer.in";

// App State
const state = {
  batches: [],
  filteredBatches: [],
  currentRoute: { view: "batches", params: {} },
  currentTab: "videos",
  activePdf: null,
  hlsInstance: null,
  playerMode: "html5",
  activePlayback: null,
  // Pagination & Content State
  contentPagination: {
    batchId: "",
    subjectId: "",
    topicId: "",
    tab: "videos",
    page: 1,
    limit: 20,
    totalCount: 0,
    items: [],
    hasMore: false,
    loading: false,
  },
};

// DOM Elements
const el = {
  breadcrumbs: document.getElementById("breadcrumbs"),
  filterSection: document.getElementById("filterSection"),
  searchInput: document.getElementById("searchInput"),
  searchClearBtn: document.getElementById("searchClearBtn"),
  batchStats: document.getElementById("batchStats"),
  contentView: document.getElementById("contentView"),
  themeToggleBtn: document.getElementById("themeToggleBtn"),
  // Video Modal
  videoModal: document.getElementById("videoModal"),
  videoModalTitle: document.getElementById("videoModalTitle"),
  closeVideoBtn: document.getElementById("closeVideoBtn"),
  mainIframePlayer: document.getElementById("mainIframePlayer"),
  mainVideoPlayer: document.getElementById("mainVideoPlayer"),
  videoLoadingSpinner: document.getElementById("videoLoadingSpinner"),
  iframeModeBtn: document.getElementById("iframeModeBtn"),
  html5ModeBtn: document.getElementById("html5ModeBtn"),
  playerDurationText: document.getElementById("playerDurationText"),
  playerOpenLinkBtn: document.getElementById("playerOpenLinkBtn"),
  playerQualityContainer: document.getElementById("playerQualityContainer"),
  playerQualitySelect: document.getElementById("playerQualitySelect"),
  playerSpeedContainer: document.getElementById("playerSpeedContainer"),
  // PDF Modal
  pdfModal: document.getElementById("pdfModal"),
  pdfModalTopTitle: document.getElementById("pdfModalTopTitle"),
  pdfModalMainTitle: document.getElementById("pdfModalMainTitle"),
  pdfModalFilename: document.getElementById("pdfModalFilename"),
  closePdfBtn: document.getElementById("closePdfBtn"),
  seePdfBtn: document.getElementById("seePdfBtn"),
  downloadPdfBtn: document.getElementById("downloadPdfBtn"),
  downloadBtnLabel: document.getElementById("downloadBtnLabel"),
};

// Ensure video player disables downloads
if (el.mainVideoPlayer) {
  el.mainVideoPlayer.setAttribute("controlsList", "nodownload");
  el.mainVideoPlayer.oncontextmenu = () => false;
}

// Utility: Normalize API request with timeout
async function apiGet(endpoint) {
  const url = endpoint.startsWith("http") ? endpoint : `${API_BASE}${endpoint}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);

  try {
    const res = await fetch(url, {
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    return await res.json();
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

// Router: Parse hash route
function parseHash() {
  const hash = window.location.hash.replace(/^#\/?/, "") || "";
  const parts = hash.split("/").filter(Boolean);

  if (parts.length === 0) {
    return { view: "batches", params: {} };
  }
  if (parts[0] === "batch" && parts[1] && !parts[2]) {
    return { view: "subjects", params: { batchId: parts[1] } };
  }
  if (parts[0] === "batch" && parts[1] && parts[2] === "subject" && parts[3] && !parts[4]) {
    return {
      view: "topics",
      params: { batchId: parts[1], subjectId: parts[3] },
    };
  }
  if (
    parts[0] === "batch" &&
    parts[1] &&
    parts[2] === "subject" &&
    parts[3] &&
    parts[4] === "topic" &&
    parts[5]
  ) {
    return {
      view: "contents",
      params: { batchId: parts[1], subjectId: parts[3], topicId: parts[5] },
    };
  }
  return { view: "batches", params: {} };
}

// Update UI Breadcrumbs
function updateBreadcrumbs(route, meta = {}) {
  const crumbs = [{ label: "Batches", hash: "#/" }];

  if (route.view === "subjects" || route.view === "topics" || route.view === "contents") {
    crumbs.push({
      label: meta.batchName || "Batch",
      hash: `#/batch/${route.params.batchId}`,
    });
  }
  if (route.view === "topics" || route.view === "contents") {
    crumbs.push({
      label: meta.subjectName || "Subject",
      hash: `#/batch/${route.params.batchId}/subject/${route.params.subjectId}`,
    });
  }
  if (route.view === "contents") {
    crumbs.push({
      label: meta.topicName || "Chapter",
      hash: `#/batch/${route.params.batchId}/subject/${route.params.subjectId}/topic/${route.params.topicId}`,
    });
  }

  el.breadcrumbs.innerHTML = crumbs
    .map((c, i) => {
      const isLast = i === crumbs.length - 1;
      if (isLast) {
        return `<span class="crumb active">${escapeHtml(c.label)}</span>`;
      }
      return `<a href="${c.hash}" class="crumb-link">${escapeHtml(c.label)}</a><span class="crumb-sep">/</span>`;
    })
    .join("");
}

// Escape HTML helper
function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Format date helper: "Uploaded on 16 Oct 2026"
function formatUploadedDate(dateStr) {
  if (!dateStr) return "Uploaded document";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "Uploaded document";
    const day = d.getDate();
    const months = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];
    const month = months[d.getMonth()];
    const year = d.getFullYear();
    return `Uploaded on ${day} ${month} ${year}`;
  } catch {
    return "Uploaded document";
  }
}

// Format Name Filter: Checks if a name is an ID / UUID / Generic placeholder
function isIdOrGeneric(name) {
  if (!name) return true;
  const s = String(name).trim().toLowerCase();
  // UUID pattern (8-4-4-4-12)
  if (/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}(\.pdf)?$/i.test(s)) {
    return true;
  }
  // Hex hashes / IDs
  if (/^[a-f0-9]{16,}(\.pdf)?$/i.test(s)) return true;
  // Generic words
  if (/^(document|attachment|file|homework|notes|class notes|pdf)[-_0-9]*(\.pdf)?$/i.test(s)) {
    return true;
  }
  return false;
}

function cleanNotesTitle(rawName, fallback) {
  if (!isIdOrGeneric(rawName)) {
    return String(rawName)
      .replace(/\.pdf$/i, "")
      .trim();
  }
  return fallback || "Class Notes";
}

function cleanPdfFilename(title) {
  const sanitized = String(title)
    .replace(/[/\\?%*:|"<>#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const base = sanitized || "Class_Notes";
  return base.toLowerCase().endsWith(".pdf") ? base : `${base}.pdf`;
}

// View: Batches
async function renderBatchesView() {
  el.filterSection.style.display = "block";
  updateBreadcrumbs({ view: "batches" });

  if (state.batches.length === 0) {
    el.contentView.innerHTML = `
      <div class="grid-cards">
        ${Array(8)
          .fill(
            '<div class="card"><div class="card-thumb skeleton"></div><div class="card-content"><div class="skeleton" style="height:18px;width:80%;margin-bottom:8px;"></div><div class="skeleton" style="height:14px;width:50%;"></div></div></div>',
          )
          .join("")}
      </div>
    `;

    try {
      const res = await apiGet("/v1/batches?page=1&limit=20000");
      state.batches = Array.isArray(res?.data) ? res.data : [];
      state.filteredBatches = [...state.batches];
    } catch (err) {
      el.contentView.innerHTML = `
        <div class="item-row" style="flex-direction:column;text-align:center;padding:2rem;">
          <h3 style="color:#ef4444;margin-bottom:0.5rem;">Failed to load batches</h3>
          <p style="font-size:0.85rem;color:var(--text-muted);margin-bottom:1rem;">${escapeHtml(err.message)}</p>
          <button class="btn btn-primary" onclick="renderBatchesView()">Retry</button>
        </div>
      `;
      return;
    }
  }

  applyBatchFilter();
}

function applyBatchFilter() {
  const q = (el.searchInput.value || "").trim().toLowerCase();
  el.searchClearBtn.style.display = q ? "block" : "none";

  if (!q) {
    state.filteredBatches = [...state.batches];
  } else {
    state.filteredBatches = state.batches.filter((b) => {
      const name = (b.name || "").toLowerCase();
      const cls = (b.class || "").toLowerCase();
      const by = (b.byName || "").toLowerCase();
      return name.includes(q) || cls.includes(q) || by.includes(q);
    });
  }

  el.batchStats.textContent = `Showing ${state.filteredBatches.length} of ${state.batches.length} batches`;

  if (state.filteredBatches.length === 0) {
    el.contentView.innerHTML = `
      <div class="item-row" style="justify-content:center;padding:3rem;color:var(--text-muted);">
        No batches found matching "${escapeHtml(q)}".
      </div>
    `;
    return;
  }

  el.contentView.innerHTML = `
    <div class="grid-cards">
      ${state.filteredBatches
        .map((b) => {
          const img =
            b.previewImage?.baseUrl && b.previewImage?.key
              ? `${b.previewImage.baseUrl}${b.previewImage.key}`
              : "";
          return `
            <a href="#/batch/${b._id}" class="card">
              <div class="card-thumb">
                ${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(b.name)}" loading="lazy" />` : '<div class="card-thumb-placeholder">PW</div>'}
              </div>
              <div class="card-content">
                <div class="card-title">${escapeHtml(b.name)}</div>
                <div class="card-meta">
                  ${b.class ? `<span>${escapeHtml(b.class)}</span>` : ""}
                  ${b.byName ? `<span>· ${escapeHtml(b.byName)}</span>` : ""}
                </div>
              </div>
            </a>
          `;
        })
        .join("")}
    </div>
  `;
}

// View: Subjects (uses /v1/{batchId}/get-batch-subjects with details fallback)
async function renderSubjectsView(batchId) {
  el.filterSection.style.display = "none";
  updateBreadcrumbs({ view: "subjects", params: { batchId } });

  el.contentView.innerHTML = `
    <div class="grid-cards">
      ${Array(4).fill('<div class="card"><div class="card-thumb skeleton"></div><div class="card-content"><div class="skeleton" style="height:18px;width:70%;"></div></div></div>').join("")}
    </div>
  `;

  try {
    let subjects = [];

    // 1. Primary: /v1/{batchId}/get-batch-subjects
    try {
      const res = await apiGet(`/v1/${batchId}/get-batch-subjects`);
      if (Array.isArray(res?.data) && res.data.length > 0) {
        subjects = res.data;
      }
    } catch {
      // ignore
    }

    // 2. Fallback: /v1/{batchId}/details
    if (subjects.length === 0) {
      try {
        const detailsRes = await apiGet(`/v1/${batchId}/details`);
        if (Array.isArray(detailsRes?.data?.subjects)) {
          subjects = detailsRes.data.subjects;
        }
      } catch {
        // ignore
      }
    }

    if (!subjects || subjects.length === 0) {
      el.contentView.innerHTML =
        '<div class="item-row" style="justify-content:center;padding:3rem;color:var(--text-muted);">No subjects found for this batch.</div>';
      return;
    }

    el.contentView.innerHTML = `
      <div class="grid-cards">
        ${subjects
          .map((s) => {
            const name = s.subject || s.subjectName || "Subject";
            const targetId = s._id || s.subjectId;
            const img =
              s.imageId?.baseUrl && s.imageId?.key ? `${s.imageId.baseUrl}${s.imageId.key}` : "";
            return `
              <a href="#/batch/${batchId}/subject/${targetId}" class="card">
                <div class="card-thumb">
                  ${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(name)}" loading="lazy" />` : '<div class="card-thumb-placeholder">📚</div>'}
                </div>
                <div class="card-content">
                  <div class="card-title">${escapeHtml(name)}</div>
                  <div class="card-meta">
                    ${s.lectureCount ? `<span>${s.lectureCount} Lectures</span>` : ""}
                  </div>
                </div>
              </a>
            `;
          })
          .join("")}
      </div>
    `;
  } catch (err) {
    el.contentView.innerHTML = `
      <div class="item-row" style="flex-direction:column;text-align:center;padding:2rem;">
        <h3 style="color:#ef4444;margin-bottom:0.5rem;">Failed to load subjects</h3>
        <p style="font-size:0.85rem;color:var(--text-muted);margin-bottom:1rem;">${escapeHtml(err.message)}</p>
        <button class="btn btn-primary" onclick="renderSubjectsView('${batchId}')">Retry</button>
      </div>
    `;
  }
}

// View: Topics (Chapters)
async function renderTopicsView(batchId, subjectId) {
  el.filterSection.style.display = "none";
  updateBreadcrumbs({ view: "topics", params: { batchId, subjectId } });

  el.contentView.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:0.75rem;">
      ${Array(6).fill('<div class="item-row skeleton" style="height:60px;"></div>').join("")}
    </div>
  `;

  try {
    const res = await apiGet(`/v1/${batchId}/subject/${subjectId}/topics?page=1`);
    const topics = Array.isArray(res?.data) ? res.data : [];

    if (topics.length === 0) {
      el.contentView.innerHTML =
        '<div class="item-row" style="justify-content:center;padding:3rem;color:var(--text-muted);">No chapters found.</div>';
      return;
    }

    el.contentView.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:0.75rem;">
        ${topics
          .map((t) => {
            const name = t.name || "Chapter";
            return `
              <a href="#/batch/${batchId}/subject/${subjectId}/topic/${t._id}" class="item-row" style="text-decoration:none;cursor:pointer;">
                <div class="item-left">
                  <div style="width:36px;height:36px;border-radius:8px;background:var(--surface-2);display:grid;place-items:center;color:var(--primary);font-weight:700;">📖</div>
                  <div class="item-details">
                    <div class="item-title" style="white-space:normal;">${escapeHtml(name)}</div>
                    <div class="item-meta">
                      ${t.videos ? `<span>${t.videos} Lectures</span> · ` : ""}${t.notes ? `<span>${t.notes} Notes</span>` : ""}
                    </div>
                  </div>
                </div>
                <div class="btn btn-primary" style="pointer-events:none;">Open</div>
              </a>
            `;
          })
          .join("")}
      </div>
    `;
  } catch (err) {
    el.contentView.innerHTML = `
      <div class="item-row" style="flex-direction:column;text-align:center;padding:2rem;">
        <h3 style="color:#ef4444;margin-bottom:0.5rem;">Failed to load chapters</h3>
        <p style="font-size:0.85rem;color:var(--text-muted);margin-bottom:1rem;">${escapeHtml(err.message)}</p>
        <button class="btn btn-primary" onclick="renderTopicsView('${batchId}', '${subjectId}')">Retry</button>
      </div>
    `;
  }
}

// View: Topic Contents (Lectures, Notes, DPPs) with Pagination
async function renderContentsView(batchId, subjectId, topicId, tab = state.currentTab) {
  state.currentTab = tab;
  el.filterSection.style.display = "none";
  updateBreadcrumbs({
    view: "contents",
    params: { batchId, subjectId, topicId },
  });

  // Initialize pagination state
  state.contentPagination = {
    batchId,
    subjectId,
    topicId,
    tab,
    page: 1,
    limit: 20,
    totalCount: 0,
    items: [],
    hasMore: false,
    loading: false,
  };

  const tabsConfig = [
    { key: "videos", label: "Lectures" },
    { key: "DppVideos", label: "DPP Videos" },
    { key: "notes", label: "Notes" },
    { key: "DppNotes", label: "DPPs" },
  ];

  const tabsHtml = `
    <div class="tabs-row">
      ${tabsConfig
        .map(
          (t) => `
        <button class="tab-btn ${t.key === tab ? "active" : ""}" onclick="switchContentTab('${batchId}', '${subjectId}', '${topicId}', '${t.key}')">
          ${t.label}
        </button>
      `,
        )
        .join("")}
    </div>
    <div id="tabContentArea">
      <div style="display:flex;flex-direction:column;gap:0.75rem;">
        ${Array(5).fill('<div class="item-row skeleton" style="height:70px;"></div>').join("")}
      </div>
    </div>
  `;

  el.contentView.innerHTML = tabsHtml;
  await fetchAndDisplayContentPage(1, false);
}

// Fetch a single page of contents and update pagination
async function fetchAndDisplayContentPage(page, append = false) {
  const p = state.contentPagination;
  p.page = page;
  p.loading = true;

  try {
    let newItems = [];
    let paginateData = null;

    try {
      const res = await apiGet(
        `/v1/${p.batchId}/subject/${p.subjectId}/contents?page=${page}&tag=${p.topicId}&contentType=${p.tab}`,
      );
      if (Array.isArray(res?.data)) {
        newItems = res.data;
      }
      paginateData = res?.paginate || null;
      if (typeof res?.total === "number" && !paginateData) {
        paginateData = { totalCount: res.total, limit: 20 };
      }
    } catch {
      // ignore
    }

    // Fallback: tag=all if page 1 returned empty
    if (page === 1 && newItems.length === 0) {
      try {
        const allRes = await apiGet(
          `/v1/${p.batchId}/subject/${p.subjectId}/contents?page=1&tag=all&contentType=${p.tab}`,
        );
        if (Array.isArray(allRes?.data)) {
          newItems = allRes.data.filter((i) => i.tags?.some((t) => t._id === p.topicId));
          if (newItems.length === 0) newItems = allRes.data;
        }
        paginateData = allRes?.paginate || null;
      } catch {
        // ignore
      }
    }

    if (append) {
      p.items = p.items.concat(newItems);
    } else {
      p.items = newItems;
    }

    const limit = paginateData?.limit || 20;
    const totalCount =
      paginateData?.totalCount ?? (newItems.length >= limit ? p.items.length + 1 : p.items.length);

    p.limit = limit;
    p.totalCount = totalCount;
    p.hasMore = p.items.length < totalCount && newItems.length > 0;
    p.loading = false;

    renderTabItems(p.items, p.batchId, p.tab, p.hasMore);
  } catch (err) {
    p.loading = false;
    document.getElementById("tabContentArea").innerHTML = `
      <div class="item-row" style="flex-direction:column;text-align:center;padding:2rem;">
        <h3 style="color:#ef4444;margin-bottom:0.5rem;">Failed to load ${p.tab}</h3>
        <p style="font-size:0.85rem;color:var(--text-muted);margin-bottom:1rem;">${escapeHtml(err.message)}</p>
        <button class="btn btn-primary" onclick="fetchAndDisplayContentPage(1, false)">Retry</button>
      </div>
    `;
  }
}

// Global Load More action
window.loadMoreContents = async function () {
  const p = state.contentPagination;
  if (p.loading || !p.hasMore) return;

  const btn = document.getElementById("loadMoreBtn");
  if (btn) {
    btn.textContent = "Loading...";
    btn.disabled = true;
  }

  await fetchAndDisplayContentPage(p.page + 1, true);
};

window.switchContentTab = function (batchId, subjectId, topicId, tab) {
  renderContentsView(batchId, subjectId, topicId, tab);
};

function renderTabItems(items, batchId, tab, hasMore = false) {
  const container = document.getElementById("tabContentArea");
  if (!items || items.length === 0) {
    container.innerHTML = `<div class="item-row" style="justify-content:center;padding:3rem;color:var(--text-muted);">No ${tab} available in this chapter.</div>`;
    return;
  }

  // Videos (Lectures & DPP Videos)
  if (tab === "videos" || tab === "DppVideos") {
    const listHtml = items
      .map((item) => {
        const title = item.topic || item.name || item.videoDetails?.name || "Lecture Video";
        const thumb = item.videoDetails?.image || item.image || "";
        const duration = item.videoDetails?.duration || item.duration || "";
        const lectureId = item._id || item.id;
        const videoDetailsId = item.videoDetails?._id || item.videoDetails?.id || "";

        return `
          <div class="item-row">
            <div class="item-left">
              <div class="item-video-thumb">
                ${thumb ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(title)}" loading="lazy" />` : '<div class="card-thumb-placeholder">▶</div>'}
              </div>
              <div class="item-details">
                <div class="item-title">${escapeHtml(title)}</div>
                <div class="item-meta">
                  ${duration ? `<span>${escapeHtml(duration)}</span>` : ""}
                  ${item.startTime ? `<span>· ${formatUploadedDate(item.startTime)}</span>` : ""}
                </div>
              </div>
            </div>
            <button class="btn btn-primary" onclick="playVideoDirect('${batchId}', '${lectureId}', '${encodeURIComponent(title)}', '${videoDetailsId}', '${encodeURIComponent(duration)}')">
              ▶ Play
            </button>
          </div>
        `;
      })
      .join("");

    const loadMoreHtml = hasMore
      ? `
        <div class="load-more-wrapper">
          <button id="loadMoreBtn" class="btn-load-more" onclick="loadMoreContents()">Load More</button>
        </div>
      `
      : "";

    container.innerHTML = listHtml + loadMoreHtml;
    return;
  }

  // Notes & DPP Notes: Exact UX matching reference image (image_c5cf8030.png)
  const cardsHtml = items
    .map((item) => {
      const fallbackTitle = item.topic || item.name || "Class Notes";
      const attachments = [];

      // Extract attachments from homeworkIds and attachmentIds
      for (const hw of item.homeworkIds || []) {
        for (const a of hw.attachmentIds || []) {
          const directUrl =
            a.url ||
            a.download_url ||
            a.fileUrl ||
            (a.key ? `${a.baseUrl || "https://static.pw.live/"}${a.key}` : "");
          if (directUrl) {
            attachments.push({
              title: cleanNotesTitle(a.name, hw.topic || fallbackTitle),
              url: directUrl,
            });
          }
        }
      }

      for (const a of item.attachmentIds || []) {
        const directUrl =
          a.url ||
          a.download_url ||
          a.fileUrl ||
          (a.key ? `${a.baseUrl || "https://static.pw.live/"}${a.key}` : "");
        if (directUrl) {
          attachments.push({
            title: cleanNotesTitle(a.name, fallbackTitle),
            url: directUrl,
          });
        }
      }

      const displayTitle = attachments[0]?.title || fallbackTitle;
      const pdfUrl = attachments[0]?.url || "";
      const dateText = formatUploadedDate(item.startTime || item.date);

      return `
        <div class="note-card">
          <div class="note-card-top">
            <h3 class="note-card-title" title="${escapeHtml(displayTitle)}">${escapeHtml(displayTitle)}</h3>
            <span class="note-card-date">${escapeHtml(dateText)}</span>
          </div>
          <div class="note-card-actions">
            ${
              pdfUrl
                ? `
                  <button class="note-action-btn" title="View Document" onclick="openPdfDialog('${encodeURIComponent(displayTitle)}', '${encodeURIComponent(pdfUrl)}')">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
                  </button>
                  <button class="note-action-btn" title="Download Document" onclick="downloadDirectPdf('${encodeURIComponent(displayTitle)}', '${encodeURIComponent(pdfUrl)}')">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                  </button>
                `
                : '<span style="font-size:0.75rem;color:var(--text-muted);">No File</span>'
            }
          </div>
        </div>
      `;
    })
    .join("");

  const loadMoreHtml = hasMore
    ? `
      <div class="load-more-wrapper">
        <button id="loadMoreBtn" class="btn-load-more" onclick="loadMoreContents()">Load More</button>
      </div>
    `
    : "";

  container.innerHTML = `
    <div class="notes-grid">
      ${cardsHtml}
    </div>
    ${loadMoreHtml}
  `;
}

// Direct Download from Card icon
window.downloadDirectPdf = async function (encodedTitle, encodedUrl) {
  const title = decodeURIComponent(encodedTitle);
  const url = decodeURIComponent(encodedUrl);
  const filename = cleanPdfFilename(title);

  try {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) throw new Error("Fetch failed");
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
  } catch {
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
};

/**
 * Dedicated Stream Resolver (100% matched to PW / PiMaxer specs):
 * Step 1: GET https://a.pimaxer.in/v1/video-url-details?parentId={batchId}&childId={lectureId}&batchId={batchId}
 *         (childId = item._id, Top-Level lecture ID)
 *         Video URL extracted from: data.videoUrl or data.url
 * Step 2: Fallback 1 - GET https://a.pimaxer.in/v1/videos/{videoDetails._id}
 * Step 3: Fallback 2 - Master HLS: https://a.pimaxer.in/stream/{videoDetails._id}/hls/master.m3u8
 * Step 4: Fallback 3 - Direct MP4: https://a.pimaxer.in/stream/{videoDetails._id}/video.mp4
 */
async function resolveStreamPlaybackUrl(batchId, lectureId, videoDetailsId) {
  // Step 1: Main Endpoint (childId = top-level lectureId)
  try {
    const endpointUrl = `/v1/video-url-details?parentId=${batchId}&childId=${lectureId}&batchId=${batchId}`;
    const res = await apiGet(endpointUrl);
    const streamData = res?.data || res;
    const resolvedUrl =
      streamData?.videoUrl ||
      streamData?.url ||
      streamData?.streamUrl ||
      streamData?.playbackUrl ||
      "";
    if (resolvedUrl && /^https?:\/\//i.test(resolvedUrl)) {
      return resolvedUrl;
    }
  } catch (err) {
    console.warn("video-url-details call failed, trying CDN fallback:", err);
  }

  // Step 2: Fallback 1 - Direct Video Details API (/v1/videos/{videoDetails._id})
  if (videoDetailsId) {
    try {
      const vidRes = await apiGet(`/v1/videos/${videoDetailsId}`);
      const vidData = vidRes?.data || vidRes;
      const vidUrl = vidData?.videoUrl || vidData?.url || vidData?.streamUrl || "";
      if (vidUrl && /^https?:\/\//i.test(vidUrl)) {
        return vidUrl;
      }
    } catch {
      // ignore
    }

    // Step 3: Fallback 2 - Direct HLS / MP4 on PiMaxer CDN
    if (window.Hls && Hls.isSupported()) {
      return `https://a.pimaxer.in/stream/${videoDetailsId}/hls/master.m3u8`;
    }
    return `https://a.pimaxer.in/stream/${videoDetailsId}/video.mp4`;
  }

  return "";
}

// Video Player logic: Dual Mode (iFrame Player & HTML5 Video)
window.playVideoDirect = async function (
  batchId,
  lectureId,
  encodedTitle,
  videoDetailsId = "",
  encodedDuration = "",
) {
  const title = decodeURIComponent(encodedTitle);
  const duration = decodeURIComponent(encodedDuration || "");

  el.videoModalTitle.textContent = title;
  el.videoModal.style.display = "flex";
  el.videoLoadingSpinner.style.display = "grid";

  if (el.playerDurationText) {
    el.playerDurationText.textContent = duration ? `· Duration: ${duration}` : "";
  }

  // Hide players while connecting
  if (el.mainIframePlayer) el.mainIframePlayer.style.display = "none";
  if (el.mainVideoPlayer) el.mainVideoPlayer.style.display = "none";

  try {
    // Strictly fetch stream URL via dedicated resolver (ignoring default URLs)
    const streamUrl = await resolveStreamPlaybackUrl(batchId, lectureId, videoDetailsId);

    if (!streamUrl) throw new Error("No playback stream URL returned from endpoint.");

    // Strictly use the stream URL returned from the dedicated resolver
    state.activePlayback = {
      batchId,
      lectureId,
      videoDetailsId,
      title,
      duration,
      streamUrl,
    };

    if (el.playerOpenLinkBtn) {
      el.playerOpenLinkBtn.href = streamUrl;
      el.playerOpenLinkBtn.style.display = "inline-flex";
    }

    el.videoLoadingSpinner.style.display = "none";

    // Start with HTML5 Video as default for full Speed & Quality functionality
    applyPlayerMode(state.playerMode || "html5");
  } catch (err) {
    el.videoLoadingSpinner.style.display = "none";
    if (el.playerDurationText) {
      el.playerDurationText.innerHTML = `<span style="color:#ef4444;">Playback error: ${escapeHtml(err.message)}</span>`;
    }
  }
};

function applyPlayerMode(mode) {
  state.playerMode = mode;
  if (!state.activePlayback) return;

  const { streamUrl, title } = state.activePlayback;

  if (mode === "iframe") {
    // Hide controls that cannot manipulate cross-origin iframe
    if (el.playerQualityContainer) el.playerQualityContainer.style.display = "none";
    if (el.playerSpeedContainer) el.playerSpeedContainer.style.display = "none";

    // Stop HTML5 video
    if (el.mainVideoPlayer) {
      el.mainVideoPlayer.pause();
      el.mainVideoPlayer.style.display = "none";
    }
    if (state.hlsInstance) {
      state.hlsInstance.destroy();
      state.hlsInstance = null;
    }

    // Toggle button active classes
    if (el.iframeModeBtn) el.iframeModeBtn.classList.add("active");
    if (el.html5ModeBtn) el.html5ModeBtn.classList.remove("active");

    // Load iframe directly with the streamUrl
    if (el.mainIframePlayer) {
      el.mainIframePlayer.title = title;
      el.mainIframePlayer.src = streamUrl;
      el.mainIframePlayer.style.display = "block";
    }
  } else {
    // Stop and unmount iframe to prevent background audio
    if (el.mainIframePlayer) {
      el.mainIframePlayer.src = "about:blank";
      el.mainIframePlayer.style.display = "none";
    }

    // Show speed controls for HTML5
    if (el.playerSpeedContainer) el.playerSpeedContainer.style.display = "flex";

    // Toggle button active classes
    if (el.html5ModeBtn) el.html5ModeBtn.classList.add("active");
    if (el.iframeModeBtn) el.iframeModeBtn.classList.remove("active");

    // Load HTML5 video
    if (el.mainVideoPlayer) {
      el.mainVideoPlayer.style.display = "block";
      if (streamUrl.includes(".m3u8") && window.Hls && Hls.isSupported()) {
        if (state.hlsInstance) state.hlsInstance.destroy();
        const hls = new Hls({
          capLevelToPlayerSize: false,
        });
        hls.loadSource(streamUrl);
        hls.attachMedia(el.mainVideoPlayer);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          // Populate working Quality Selector from real stream levels
          if (el.playerQualitySelect) {
            el.playerQualitySelect.innerHTML = '<option value="-1">Auto</option>';
            if (hls.levels && hls.levels.length > 0) {
              hls.levels.forEach((lvl, idx) => {
                const opt = document.createElement("option");
                opt.value = idx;
                opt.textContent = `${lvl.height || lvl.name || idx}p`;
                el.playerQualitySelect.appendChild(opt);
              });
              if (el.playerQualityContainer) {
                el.playerQualityContainer.style.display = "flex";
              }
            }
          }
          el.mainVideoPlayer.play().catch(() => {});
        });

        state.hlsInstance = hls;
      } else {
        if (el.playerQualityContainer) el.playerQualityContainer.style.display = "none";
        el.mainVideoPlayer.src = streamUrl;
        el.mainVideoPlayer.play().catch(() => {});
      }
    }
  }
}

// Quality Selector change event listener
if (el.playerQualitySelect) {
  el.playerQualitySelect.addEventListener("change", (e) => {
    const val = parseInt(e.target.value, 10);
    if (state.hlsInstance) {
      state.hlsInstance.currentLevel = val;
    }
  });
}

// Speed buttons click event listener
document.querySelectorAll(".speed-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".speed-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const speed = parseFloat(btn.dataset.speed || "1");
    if (el.mainVideoPlayer) {
      el.mainVideoPlayer.playbackRate = speed;
    }
  });
});

// Mode toggle button handlers
if (el.iframeModeBtn) {
  el.iframeModeBtn.addEventListener("click", () => applyPlayerMode("iframe"));
}
if (el.html5ModeBtn) {
  el.html5ModeBtn.addEventListener("click", () => applyPlayerMode("html5"));
}

el.closeVideoBtn.addEventListener("click", () => {
  el.videoModal.style.display = "none";
  if (el.mainVideoPlayer) {
    el.mainVideoPlayer.pause();
    el.mainVideoPlayer.src = "";
  }
  if (el.mainIframePlayer) {
    el.mainIframePlayer.src = "about:blank";
  }
  if (state.hlsInstance) {
    state.hlsInstance.destroy();
    state.hlsInstance = null;
  }
  state.activePlayback = null;
});

// PDF Dialog Logic: Safe Centering + Zero-Overlap Header + Direct Client Download
window.openPdfDialog = function (encodedTitle, encodedUrl) {
  const title = decodeURIComponent(encodedTitle);
  const url = decodeURIComponent(encodedUrl);
  const filename = cleanPdfFilename(title);

  state.activePdf = { title, url, filename };

  el.pdfModalTopTitle.textContent = title;
  el.pdfModalMainTitle.textContent = title;
  el.pdfModalFilename.textContent = filename;
  el.downloadBtnLabel.textContent = "Download";
  el.downloadPdfBtn.disabled = false;

  el.pdfModal.style.display = "flex";
};

el.closePdfBtn.addEventListener("click", () => {
  el.pdfModal.style.display = "none";
  state.activePdf = null;
});

// See button: open in new browser tab
el.seePdfBtn.addEventListener("click", () => {
  if (!state.activePdf?.url) return;
  window.open(state.activePdf.url, "_blank", "noopener,noreferrer");
  el.pdfModal.style.display = "none";
});

// Download button: Pure client-side Blob download with accurate filename
el.downloadPdfBtn.addEventListener("click", async () => {
  if (!state.activePdf?.url) return;
  const { url, filename } = state.activePdf;

  el.downloadBtnLabel.textContent = "Saving...";
  el.downloadPdfBtn.disabled = true;

  try {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) throw new Error("Fetch failed");
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
  } catch {
    // Fallback if cross-origin blocks blob
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    el.downloadBtnLabel.textContent = "Download";
    el.downloadPdfBtn.disabled = false;
  }
});

// Search handling
el.searchInput.addEventListener("input", applyBatchFilter);
el.searchClearBtn.addEventListener("click", () => {
  el.searchInput.value = "";
  applyBatchFilter();
  el.searchInput.focus();
});

// Theme Toggle
el.themeToggleBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme") || "dark";
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
});

// Hash change router handler
function handleRoute() {
  const route = parseHash();
  state.currentRoute = route;

  if (route.view === "batches") {
    renderBatchesView();
  } else if (route.view === "subjects") {
    renderSubjectsView(route.params.batchId);
  } else if (route.view === "topics") {
    renderTopicsView(route.params.batchId, route.params.subjectId);
  } else if (route.view === "contents") {
    renderContentsView(route.params.batchId, route.params.subjectId, route.params.topicId);
  }
}

window.addEventListener("hashchange", handleRoute);
window.addEventListener("DOMContentLoaded", handleRoute);
