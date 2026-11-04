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
  mainVideoPlayer: document.getElementById("mainVideoPlayer"),
  mainIframePlayer: document.getElementById("mainIframePlayer"),
  html5ModeBtn: document.getElementById("html5ModeBtn"),
  iframeModeBtn: document.getElementById("iframeModeBtn"),
  playerQualityContainer: document.getElementById("playerQualityContainer"),
  playerQualitySelect: document.getElementById("playerQualitySelect"),
  playerSpeedContainer: document.getElementById("playerSpeedContainer"),
  videoLoadingSpinner: document.getElementById("videoLoadingSpinner"),
  playerDurationText: document.getElementById("playerDurationText"),
  playerOpenLinkBtn: document.getElementById("playerOpenLinkBtn"),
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

// Utility: Normalize API request with timeout and graceful error handling
async function apiGet(endpoint, timeoutMs = 25000) {
  const url = endpoint.startsWith("http") ? endpoint : `${API_BASE}${endpoint}`;
  const controller = new AbortController();
  const timer = setTimeout(() => {
    try {
      controller.abort("timeout");
    } catch {
      controller.abort();
    }
  }, timeoutMs);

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
    const msg = String(err?.message || "").toLowerCase();
    if (err?.name === "AbortError" || msg.includes("abort") || msg.includes("timeout")) {
      throw new Error("Connection timed out. Please check your network and tap Retry.");
    }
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

  // 1. Instant recovery from localStorage cache
  if (state.batches.length === 0) {
    try {
      const cached = localStorage.getItem("pw_static_batches_cache");
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          state.batches = parsed;
          state.filteredBatches = [...state.batches];
          applyBatchFilter();
        }
      }
    } catch {
      // Ignore cache parse error
    }
  }

  // 2. If still empty, show loading skeleton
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
      // Fetch Page 1 with standard fast limit=200
      const res = await apiGet("/v1/batches?page=1&limit=200");
      const page1Batches = Array.isArray(res?.data) ? res.data : [];
      if (page1Batches.length === 0) throw new Error("No batches found.");

      state.batches = page1Batches;
      state.filteredBatches = [...state.batches];

      try {
        localStorage.setItem("pw_static_batches_cache", JSON.stringify(state.batches));
      } catch {}

      applyBatchFilter();

      // Background load subsequent pages if total > 200
      const total = typeof res?.total === "number" ? res.total : 0;
      const limit = typeof res?.limit === "number" ? res.limit : 200;
      if (total > page1Batches.length && limit > 0) {
        const totalPages = Math.ceil(total / limit);
        (async () => {
          for (let p = 2; p <= totalPages; p++) {
            try {
              const nextRes = await apiGet(`/v1/batches?page=${p}&limit=${limit}`, 25000);
              if (Array.isArray(nextRes?.data) && nextRes.data.length > 0) {
                const existingIds = new Set(state.batches.map((b) => b._id || b.id));
                const newBatches = nextRes.data.filter((b) => !existingIds.has(b._id || b.id));
                if (newBatches.length > 0) {
                  state.batches = state.batches.concat(newBatches);
                  applyBatchFilter();
                  try {
                    localStorage.setItem("pw_static_batches_cache", JSON.stringify(state.batches));
                  } catch {}
                }
              }
            } catch {
              // Ignore background fetch error
            }
          }
        })();
      }
    } catch (err) {
      if (state.batches.length === 0) {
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
  } else {
    applyBatchFilter();
  }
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
        const fallbackUrl =
          item.url ||
          item.videoDetails?.videoUrl ||
          (videoDetailsId ? `https://a.pimaxer.in/stream/${videoDetailsId}/video.mp4` : "");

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
            <button class="btn btn-primary" onclick="playVideoDirect('${batchId}', '${lectureId}', '${encodeURIComponent(title)}', '${videoDetailsId}', '${encodeURIComponent(duration)}', '${encodeURIComponent(fallbackUrl)}')">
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

// Video Player logic: Dual Mode (HTML5 Video + iFrame Player) using official video-url-details endpoint
function applyPlayerMode(mode) {
  state.playerMode = mode;

  if (el.html5ModeBtn) el.html5ModeBtn.classList.toggle("active", mode === "html5");
  if (el.iframeModeBtn) el.iframeModeBtn.classList.toggle("active", mode === "iframe");

  const streamUrl = state.activePlayback?.streamUrl;
  const title = state.activePlayback?.title || "Lecture";

  if (mode === "html5") {
    // Hide & stop iframe
    if (el.mainIframePlayer) {
      el.mainIframePlayer.style.display = "none";
      el.mainIframePlayer.src = "about:blank";
    }

    // Show HTML5 controls & video
    if (el.playerQualityContainer) el.playerQualityContainer.style.display = "inline-flex";
    if (el.playerSpeedContainer) el.playerSpeedContainer.style.display = "inline-flex";
    if (el.mainVideoPlayer) el.mainVideoPlayer.style.display = "block";

    if (!streamUrl) return;

    // Reset previous HLS instance
    if (state.hlsInstance) {
      state.hlsInstance.destroy();
      state.hlsInstance = null;
    }

    if (streamUrl.includes(".m3u8") && window.Hls && Hls.isSupported()) {
      const hls = new Hls({
        capLevelToPlayerSize: false,
        autoStartLoad: true,
      });
      state.hlsInstance = hls;
      hls.loadSource(streamUrl);
      hls.attachMedia(el.mainVideoPlayer);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        if (el.playerQualitySelect) {
          el.playerQualitySelect.innerHTML = '<option value="-1">Auto</option>';
          if (data.levels && data.levels.length > 0) {
            data.levels.forEach((lvl, idx) => {
              const label = lvl.height ? `${lvl.height}p` : `${Math.round(lvl.bitrate / 1000)}k`;
              const opt = document.createElement("option");
              opt.value = idx;
              opt.textContent = label;
              el.playerQualitySelect.appendChild(opt);
            });
          }
        }
        if (el.mainVideoPlayer) {
          el.mainVideoPlayer.playbackRate = state.currentSpeed || 1;
          el.mainVideoPlayer.play().catch(() => {});
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              hls.startLoad();
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              hls.recoverMediaError();
              break;
            default:
              hls.destroy();
              break;
          }
        }
      });
    } else if (el.mainVideoPlayer) {
      // Direct MP4 (from fallback or direct MP4 stream)
      if (el.playerQualitySelect) {
        el.playerQualitySelect.innerHTML = '<option value="-1">Original / MP4</option>';
      }
      el.mainVideoPlayer.src = streamUrl;
      el.mainVideoPlayer.playbackRate = state.currentSpeed || 1;
      el.mainVideoPlayer.play().catch(() => {});
    }
  } else {
    // iFrame mode
    if (state.hlsInstance) {
      state.hlsInstance.destroy();
      state.hlsInstance = null;
    }
    if (el.mainVideoPlayer) {
      el.mainVideoPlayer.pause();
      el.mainVideoPlayer.removeAttribute("src");
      el.mainVideoPlayer.load();
      el.mainVideoPlayer.style.display = "none";
    }

    // Hide HTML5-only speed & quality controls
    if (el.playerQualityContainer) el.playerQualityContainer.style.display = "none";
    if (el.playerSpeedContainer) el.playerSpeedContainer.style.display = "none";

    // Load stream into iframe
    if (el.mainIframePlayer) {
      el.mainIframePlayer.title = title;
      el.mainIframePlayer.src = streamUrl || "about:blank";
      el.mainIframePlayer.style.display = "block";
    }
  }
}

window.playVideoDirect = async function (
  batchId,
  lectureId,
  encodedTitle,
  _videoDetailsId = "",
  encodedDuration = "",
  encodedFallbackUrl = "",
) {
  const title = decodeURIComponent(encodedTitle);
  const duration = decodeURIComponent(encodedDuration || "");
  const fallbackUrl = decodeURIComponent(encodedFallbackUrl || "");

  el.videoModalTitle.textContent = title;
  el.videoModal.style.display = "flex";
  el.videoLoadingSpinner.style.display = "grid";

  if (el.mainIframePlayer) el.mainIframePlayer.style.display = "none";
  if (el.mainVideoPlayer) el.mainVideoPlayer.style.display = "none";

  if (el.playerDurationText) {
    el.playerDurationText.textContent = duration ? `Duration: ${duration}` : "";
  }

  let streamUrl = "";

  // 1. PRIMARY: Call official stream URL resolver endpoint
  try {
    const res = await apiGet(
      `/v1/video-url-details?parentId=${batchId}&childId=${lectureId}&batchId=${batchId}`,
    );
    streamUrl = res?.data?.url || res?.data?.videoUrl || res?.videoUrl || res?.url || "";
  } catch (primaryErr) {
    console.warn("Primary /v1/video-url-details failed, attempting fallback:", primaryErr);
  }

  // 2. FALLBACK: Only if primary failed or didn't return streamUrl
  if (!streamUrl) {
    const item = state.contentPagination.items.find(
      (i) =>
        (i._id || i.id) === lectureId ||
        (i.videoDetails?._id || i.videoDetails?.id) === _videoDetailsId,
    );

    const candidateFallback =
      fallbackUrl ||
      item?.url ||
      item?.videoDetails?.videoUrl ||
      (_videoDetailsId ? `https://a.pimaxer.in/stream/${_videoDetailsId}/video.mp4` : "") ||
      (item?.videoDetails?._id
        ? `https://a.pimaxer.in/stream/${item.videoDetails._id}/video.mp4`
        : "");

    if (candidateFallback) {
      streamUrl = candidateFallback;
      console.info(
        "Primary endpoint failed. Successfully activated fallback stream URL:",
        streamUrl,
      );
    }
  }

  if (!streamUrl) {
    el.videoLoadingSpinner.style.display = "none";
    if (el.playerDurationText) {
      el.playerDurationText.innerHTML = `<span style="color:#ef4444;">Playback stream URL not found in primary endpoint or fallback.</span>`;
    }
    return;
  }

  state.activePlayback = {
    batchId,
    lectureId,
    title,
    duration,
    streamUrl,
  };

  if (el.playerOpenLinkBtn) {
    el.playerOpenLinkBtn.href = streamUrl;
    el.playerOpenLinkBtn.style.display = "inline-flex";
  }

  el.videoLoadingSpinner.style.display = "none";

  // Apply active player mode (defaults to html5 for working speed & quality)
  applyPlayerMode(state.playerMode || "html5");
};

// Mode switch click events
if (el.html5ModeBtn) {
  el.html5ModeBtn.addEventListener("click", () => applyPlayerMode("html5"));
}
if (el.iframeModeBtn) {
  el.iframeModeBtn.addEventListener("click", () => applyPlayerMode("iframe"));
}

// Quality change event
if (el.playerQualitySelect) {
  el.playerQualitySelect.addEventListener("change", (e) => {
    const levelIdx = parseInt(e.target.value, 10);
    if (state.hlsInstance) {
      state.hlsInstance.currentLevel = levelIdx;
    }
  });
}

// Speed buttons event
document.querySelectorAll(".speed-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const speed = parseFloat(btn.dataset.speed || "1");
    state.currentSpeed = speed;
    if (el.mainVideoPlayer) {
      el.mainVideoPlayer.playbackRate = speed;
    }
    document.querySelectorAll(".speed-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  });
});

el.closeVideoBtn.addEventListener("click", () => {
  el.videoModal.style.display = "none";
  if (state.hlsInstance) {
    state.hlsInstance.destroy();
    state.hlsInstance = null;
  }
  if (el.mainVideoPlayer) {
    el.mainVideoPlayer.pause();
    el.mainVideoPlayer.removeAttribute("src");
    el.mainVideoPlayer.load();
    el.mainVideoPlayer.style.display = "none";
  }
  if (el.mainIframePlayer) {
    el.mainIframePlayer.src = "about:blank";
    el.mainIframePlayer.style.display = "none";
  }
  state.activePlayback = null;
});

el.videoModal.addEventListener("click", (e) => {
  if (e.target === el.videoModal) {
    el.closeVideoBtn.click();
  }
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
