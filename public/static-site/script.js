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
  videoLoadingSpinner: document.getElementById("videoLoadingSpinner"),
  videoInfoBar: document.getElementById("videoInfoBar"),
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

// Utility: Normalize API request with timeout
async function apiGet(endpoint) {
  const url = endpoint.startsWith("http") ? endpoint : `${API_BASE}${endpoint}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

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

// View: Topic Contents (Lectures, Notes, DPPs)
async function renderContentsView(batchId, subjectId, topicId, tab = state.currentTab) {
  state.currentTab = tab;
  el.filterSection.style.display = "none";
  updateBreadcrumbs({
    view: "contents",
    params: { batchId, subjectId, topicId },
  });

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

  try {
    let items = [];
    try {
      const res = await apiGet(
        `/v1/${batchId}/subject/${subjectId}/contents?page=1&tag=${topicId}&contentType=${tab}`,
      );
      if (Array.isArray(res?.data) && res.data.length > 0) {
        items = res.data;
      }
    } catch {
      // ignore
    }

    // Fallback: tag=all
    if (items.length === 0) {
      try {
        const allRes = await apiGet(
          `/v1/${batchId}/subject/${subjectId}/contents?page=1&tag=all&contentType=${tab}`,
        );
        if (Array.isArray(allRes?.data)) {
          items = allRes.data.filter((i) => i.tags?.some((t) => t._id === topicId));
          if (items.length === 0) items = allRes.data;
        }
      } catch {
        // ignore
      }
    }

    renderTabItems(items, batchId, tab);
  } catch (err) {
    document.getElementById("tabContentArea").innerHTML = `
      <div class="item-row" style="flex-direction:column;text-align:center;padding:2rem;">
        <h3 style="color:#ef4444;margin-bottom:0.5rem;">Failed to load ${tab}</h3>
        <p style="font-size:0.85rem;color:var(--text-muted);margin-bottom:1rem;">${escapeHtml(err.message)}</p>
        <button class="btn btn-primary" onclick="renderContentsView('${batchId}', '${subjectId}', '${topicId}', '${tab}')">Retry</button>
      </div>
    `;
  }
}

window.switchContentTab = function (batchId, subjectId, topicId, tab) {
  renderContentsView(batchId, subjectId, topicId, tab);
};

function renderTabItems(items, batchId, tab) {
  const container = document.getElementById("tabContentArea");
  if (!items || items.length === 0) {
    container.innerHTML = `<div class="item-row" style="justify-content:center;padding:3rem;color:var(--text-muted);">No ${tab} available in this chapter.</div>`;
    return;
  }

  // Videos
  if (tab === "videos" || tab === "DppVideos") {
    container.innerHTML = items
      .map((item) => {
        const title = item.topic || item.name || item.videoDetails?.name || "Lecture Video";
        const thumb = item.videoDetails?.image || item.image || "";
        const duration = item.videoDetails?.duration || item.duration || "";
        const lectureId = item._id || item.id;
        const directUrl = item.videoDetails?.videoUrl || item.videoUrl || item.url || "";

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
                  ${item.startTime ? `<span>· ${new Date(item.startTime).toLocaleDateString()}</span>` : ""}
                </div>
              </div>
            </div>
            <button class="btn btn-primary" onclick="playVideoDirect('${batchId}', '${lectureId}', '${encodeURIComponent(title)}', '${encodeURIComponent(directUrl)}')">
              ▶ Play
            </button>
          </div>
        `;
      })
      .join("");
    return;
  }

  // Notes & DPP Notes
  container.innerHTML = items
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

      return `
        <div class="item-row">
          <div class="item-left">
            <div style="width:40px;height:40px;border-radius:8px;background:rgba(245,158,11,0.12);color:var(--accent-gold);display:grid;place-items:center;">📄</div>
            <div class="item-details">
              <div class="item-title">${escapeHtml(displayTitle)}</div>
              <div class="item-meta">
                ${item.startTime ? `<span>${new Date(item.startTime).toLocaleDateString()}</span>` : "<span>PDF Document</span>"}
              </div>
            </div>
          </div>
          ${
            attachments.length > 0
              ? `<button class="btn btn-primary" onclick="openPdfDialog('${encodeURIComponent(displayTitle)}', '${encodeURIComponent(attachments[0].url)}')">
                  Open PDF
                </button>`
              : '<span style="font-size:0.75rem;color:var(--text-muted);">No File</span>'
          }
        </div>
      `;
    })
    .join("");
}

// Video Player logic
window.playVideoDirect = async function (batchId, lectureId, encodedTitle, encodedDirectUrl) {
  const title = decodeURIComponent(encodedTitle);
  const directUrl = encodedDirectUrl ? decodeURIComponent(encodedDirectUrl) : "";

  el.videoModalTitle.textContent = title;
  el.videoModal.style.display = "flex";
  el.videoLoadingSpinner.style.display = "grid";
  el.videoInfoBar.textContent = "Connecting playback stream...";

  try {
    let streamUrl = directUrl;

    // If direct stream URL not in item, fetch from /v1/video-url-details
    if (!streamUrl || !/^https?:\/\//i.test(streamUrl)) {
      const res = await apiGet(
        `/v1/video-url-details?parentId=${batchId}&childId=${lectureId}&batchId=${batchId}`,
      );
      const streamData = res?.data || res;
      streamUrl = streamData.url || streamData.videoUrl || streamData.streamUrl || "";
    }

    if (!streamUrl) throw new Error("No playback stream URL returned.");

    el.videoLoadingSpinner.style.display = "none";
    el.videoInfoBar.textContent = "Stream connected";

    if (streamUrl.includes(".m3u8") && window.Hls && Hls.isSupported()) {
      if (state.hlsInstance) state.hlsInstance.destroy();
      const hls = new Hls();
      hls.loadSource(streamUrl);
      hls.attachMedia(el.mainVideoPlayer);
      hls.on(Hls.Events.MANIFEST_PARSED, () => el.mainVideoPlayer.play());
      state.hlsInstance = hls;
    } else {
      el.mainVideoPlayer.src = streamUrl;
      el.mainVideoPlayer.play();
    }
  } catch (err) {
    el.videoLoadingSpinner.style.display = "none";
    el.videoInfoBar.innerHTML = `<span style="color:#ef4444;">Playback error: ${escapeHtml(err.message)}</span>`;
  }
};

el.closeVideoBtn.addEventListener("click", () => {
  el.videoModal.style.display = "none";
  el.mainVideoPlayer.pause();
  el.mainVideoPlayer.src = "";
  if (state.hlsInstance) {
    state.hlsInstance.destroy();
    state.hlsInstance = null;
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
