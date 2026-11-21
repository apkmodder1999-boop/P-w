/**
 * 100% Pure Static PW Portal Client (Root Entry)
 * Direct browser fetch to https://apipw.cc.cd
 */

const API_BASE = "https://apipw.cc.cd";
const BATCHES_JSON_URL = "https://rarestudy.github.io/rarestudy/batches.json";
const HLS_JS_CDN = "https://cdn.jsdelivr.net/npm/hls.js@1.6.16/dist/hls.min.js";
const SHAKA_CDN = "https://cdn.jsdelivr.net/npm/shaka-player@4.12.6/dist/shaka-player.compiled.js";
const DASH_JS_CDN = "https://cdn.jsdelivr.net/npm/dashjs@4.7.4/dist/dash.all.min.js";
const STREAM_URL_API = `${API_BASE}/url1/stream-url`;
// Primary Cloudflare Worker pool for Bunny CDN / Testwave HLS streams (rotates on failure)
const BUNNY_CDN_WORKERS = [
  "https://cdn.lrnt1.workers.dev",
  "https://cdn.lrnt2.workers.dev",
  "https://cdn.lrnt3.workers.dev",
  "https://cdn.lrnt4.workers.dev",
  "https://cdn.lrnt5.workers.dev",
];
const LECTURE_DOWNLOADER_BASE = "https://learntopper.in/downloader?";
const STREAM_PROXY_HOSTS = [
  "https://stream.lrnt1.workers.dev",
  "https://stream.lrnt2.workers.dev",
  "https://stream.lrnt3.workers.dev",
  "https://stream.lrnt4.workers.dev",
];
const BATCH_PAGE_SIZE = 48;
const ENROLLED_STORAGE_KEY = "pw_enrolled_batches";
const PREFERRED_QUALITY_KEY = "pw_preferred_quality";
const BATCH_IDB_NAME = "pw_portal_cache";
const BATCH_IDB_STORE = "kv";
const BATCH_IDB_KEY = "batches_v1";
const BATCH_SOFT_TTL_MS = 15 * 60 * 1000;
const API_CACHE_TTL_MS = 3 * 60 * 1000;
const STREAM_URL_CACHE_TTL_MS = 10 * 60 * 1000;

const apiResponseCache = new Map();
const inFlightApiGets = new Map();
const streamUrlCache = new Map();
const inFlightStreamUrlGets = new Map();
let hlsLoadPromise = null;
let shakaLoadPromise = null;
let dashLoadPromise = null;

function loadExternalScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

function ensureHlsLoaded() {
  if (window.Hls) return Promise.resolve(true);
  if (!hlsLoadPromise) {
    hlsLoadPromise = loadExternalScript(HLS_JS_CDN).catch(() => {
      hlsLoadPromise = null;
      return false;
    });
  }
  return hlsLoadPromise;
}

function ensureShakaLoaded() {
  if (window.shaka && window.shaka.Player) return Promise.resolve(true);
  if (!shakaLoadPromise) {
    shakaLoadPromise = loadExternalScript(SHAKA_CDN).catch(() => {
      shakaLoadPromise = null;
      return false;
    });
  }
  return shakaLoadPromise;
}

function ensureDashJsLoaded() {
  if (window.dashjs && window.dashjs.MediaPlayer) return Promise.resolve(true);
  if (!dashLoadPromise) {
    dashLoadPromise = loadExternalScript(DASH_JS_CDN).catch(() => {
      dashLoadPromise = null;
      return false;
    });
  }
  return dashLoadPromise;
}

function openBatchCacheDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(BATCH_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BATCH_IDB_STORE)) {
        db.createObjectStore(BATCH_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readCachedBatchesFromIdb() {
  try {
    const db = await openBatchCacheDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(BATCH_IDB_STORE, "readonly");
      const req = tx.objectStore(BATCH_IDB_STORE).get(BATCH_IDB_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeCachedBatchesToIdb(batches) {
  try {
    const db = await openBatchCacheDb();
    await new Promise((resolve) => {
      const tx = db.transaction(BATCH_IDB_STORE, "readwrite");
      tx.objectStore(BATCH_IDB_STORE).put({ savedAt: Date.now(), batches }, BATCH_IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore storage failures
  }
}

function loadEnrolledBatchesList() {
  try {
    const raw = localStorage.getItem(ENROLLED_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const initialEnrolled = loadEnrolledBatchesList();

// App State
const state = {
  batches: [],
  filteredBatches: [],
  batchViewTab: "all",
  enrolledBatches: initialEnrolled,
  enrolledIdSet: new Set(initialEnrolled.map((item) => item._id || item.id).filter(Boolean)),
  batchDisplayLimit: BATCH_PAGE_SIZE,
  currentRoute: { view: "batches", params: {} },
  routeToken: 0,
  currentTab: "videos",
  activePdf: null,
  hlsInstance: null,
  shakaInstance: null,
  dashInstance: null,
  nativeFallbackTimer: null,
  mpdPlayToken: 0,
  currentSpeed: 1,
  activePlayback: null,
  streamProxyIndex: 0,
  proxyVerified: false,
  proxyCooldownUntil: [0, 0, 0, 0],
  bunnyWorkerIndex: 0,
  bunnyWorkerCooldownUntil: [0, 0, 0, 0, 0],
  subjectSlugToId: {},
  qualityMode: { type: "single" },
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
  tabAllBatchesBtn: document.getElementById("tabAllBatchesBtn"),
  tabEnrolledBatchesBtn: document.getElementById("tabEnrolledBatchesBtn"),
  allBatchesCountPill: document.getElementById("allBatchesCountPill"),
  enrolledBatchesCountPill: document.getElementById("enrolledBatchesCountPill"),
  contentView: document.getElementById("contentView"),
  themeToggleBtn: document.getElementById("themeToggleBtn"),
  // Video Modal
  videoModal: document.getElementById("videoModal"),
  videoModalTitle: document.getElementById("videoModalTitle"),
  closeVideoBtn: document.getElementById("closeVideoBtn"),
  mainVideoPlayer: document.getElementById("mainVideoPlayer"),
  playerQualityContainer: document.getElementById("playerQualityContainer"),
  playerQualitySelect: document.getElementById("playerQualitySelect"),
  playerSpeedContainer: document.getElementById("playerSpeedContainer"),
  videoLoadingSpinner: document.getElementById("videoLoadingSpinner"),
  videoUnplayableOverlay: document.getElementById("videoUnplayableOverlay"),
  unplayableReasonText: document.getElementById("unplayableReasonText"),
  unplayableUrlInput: document.getElementById("unplayableUrlInput"),
  copyUnplayableUrlBtn: document.getElementById("copyUnplayableUrlBtn"),
  retryUnplayableBtn: document.getElementById("retryUnplayableBtn"),
  playerDurationText: document.getElementById("playerDurationText"),
  playerDownloadBtn: document.getElementById("playerDownloadBtn"),
  playerCopyUrlBtn: document.getElementById("playerCopyUrlBtn"),
  playerCopyUrlLabel: document.getElementById("playerCopyUrlLabel"),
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

function apiGetCached(endpoint, timeoutMs = 20000, ttlMs = API_CACHE_TTL_MS) {
  const cached = apiResponseCache.get(endpoint);
  if (cached && Date.now() - cached.ts < ttlMs) {
    return Promise.resolve(cached.data);
  }
  const existing = inFlightApiGets.get(endpoint);
  if (existing) return existing;

  const req = apiGet(endpoint, timeoutMs)
    .then((data) => {
      apiResponseCache.set(endpoint, { ts: Date.now(), data });
      inFlightApiGets.delete(endpoint);
      return data;
    })
    .catch((err) => {
      inFlightApiGets.delete(endpoint);
      throw err;
    });
  inFlightApiGets.set(endpoint, req);
  return req;
}

function normalizeStreamUrl(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s) || s.startsWith("/")) return s;
  return `https://${s.replace(/^\/+/, "")}`;
}

async function copyTextToClipboard(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function hideUnplayableOverlay() {
  if (el.videoUnplayableOverlay) {
    el.videoUnplayableOverlay.style.display = "none";
  }
}

function isBunnyOrTestwaveUrl(url) {
  if (!url) return false;
  return /bunny-cdn|testwave\.cc|b-cdn\.net|\.de5\.net|\.(docx|pdf)\?.*(Policy=|Signature=|Key-Pair-Id=)/i.test(
    String(url),
  );
}

function toPlayableWorkerCopyUrl(url) {
  const clean = String(url || "").trim();
  if (!clean) return "";
  if (getBunnyWorkerIndexFromUrl(clean) >= 0) return clean;
  if (isBunnyOrTestwaveUrl(clean)) {
    return buildBunnyWorkerUrl(clean, pickInitialBunnyWorkerIndex());
  }
  return clean;
}

function buildLectureDownloaderUrl(activeStreamUrl) {
  const targetUrl = toPlayableWorkerCopyUrl(activeStreamUrl);
  if (!targetUrl) return "";

  // learntopper.in/downloader runs decodeURIComponent(location.search.substring(1)) once.
  // Escaping "%" -> "%25" keeps the URL readable (?https://cdn.lrntX.workers.dev/stream.m3u8?dnurl=...)
  // while preserving nested %3F / %26 inside dnurl (Policy, Signature, Key-Pair-Id) intact after decoding.
  const safeQueryTarget = targetUrl.replace(/%/g, "%25").replace(/#/g, "%23");
  return `${LECTURE_DOWNLOADER_BASE}${safeQueryTarget}`;
}

function hidePlayerDownloadBtn() {
  if (!el.playerDownloadBtn) return;
  el.playerDownloadBtn.style.display = "none";
  el.playerDownloadBtn.setAttribute("href", "#");
}

function showPlayerDownloadBtn(activeStreamUrl) {
  if (!el.playerDownloadBtn) return;
  const redirectUrl = buildLectureDownloaderUrl(activeStreamUrl);
  if (!redirectUrl) {
    hidePlayerDownloadBtn();
    return;
  }
  el.playerDownloadBtn.setAttribute("href", redirectUrl);
  el.playerDownloadBtn.style.display = "inline-flex";
}

function encodeAttrArg(value) {
  return encodeURIComponent(String(value ?? "")).replace(/'/g, "%27");
}

function safeDecodeURIComponent(value) {
  const s = String(value ?? "");
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function showUnplayableOverlay(streamUrl, reason, rawApiResponse = "") {
  hidePlayerDownloadBtn();
  if (state.hlsInstance) {
    state.hlsInstance.destroy();
    state.hlsInstance = null;
  }
  if (el.mainVideoPlayer) {
    el.mainVideoPlayer.pause();
    el.mainVideoPlayer.style.display = "none";
  }
  if (el.unplayableReasonText) {
    if (rawApiResponse) {
      el.unplayableReasonText.textContent = rawApiResponse;
      el.unplayableReasonText.classList.add("is-api-error");
    } else {
      el.unplayableReasonText.textContent =
        reason || "This stream URL cannot be played directly in the browser player.";
      el.unplayableReasonText.classList.remove("is-api-error");
    }
  }
  const displayStreamUrl = toPlayableWorkerCopyUrl(streamUrl || "");
  const urlBox = el.unplayableUrlInput?.closest(".unplayable-url-box");
  if (el.unplayableUrlInput) {
    el.unplayableUrlInput.value = displayStreamUrl;
  }
  if (urlBox) {
    urlBox.style.display = displayStreamUrl ? "flex" : "none";
  }
  if (el.copyUnplayableUrlBtn) {
    el.copyUnplayableUrlBtn.textContent = "Copy URL";
  }
  if (el.videoUnplayableOverlay) {
    el.videoUnplayableOverlay.style.display = "flex";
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
    parts[5] &&
    parts[6] === "schedule" &&
    parts[7]
  ) {
    return {
      view: "scheduleDetails",
      params: {
        batchId: parts[1],
        subjectId: parts[3],
        topicId: parts[5],
        scheduleId: parts[7],
      },
    };
  }
  if (
    parts[0] === "batch" &&
    parts[1] &&
    parts[2] === "subject" &&
    parts[3] &&
    parts[4] === "schedule" &&
    parts[5]
  ) {
    return {
      view: "scheduleDetails",
      params: {
        batchId: parts[1],
        subjectId: parts[3],
        scheduleId: parts[5],
      },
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
      view: "topicContent",
      params: { batchId: parts[1], subjectId: parts[3], topicId: parts[5] },
    };
  }
  return { view: "batches", params: {} };
}

function navigate(path) {
  window.location.hash = path;
}

// Escape HTML to prevent XSS
function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Format date cleanly: "Uploaded on 16 Oct 2026"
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
    return `Uploaded on ${day} ${months[d.getMonth()]} ${d.getFullYear()}`;
  } catch {
    return "Uploaded document";
  }
}

// Update Breadcrumbs
function updateBreadcrumbs(route) {
  const { view, params } = route;
  const crumbs = ['<a href="#/" class="crumb">Batches</a>'];

  if (view === "batches") {
    el.breadcrumbs.innerHTML = '<span class="crumb active">Batches</span>';
    return;
  }

  if (params.batchId) {
    if (view === "subjects") {
      crumbs.push('<span class="crumb active">Subjects</span>');
    } else {
      crumbs.push(`<a href="#/batch/${params.batchId}" class="crumb">Subjects</a>`);
    }
  }

  if (params.subjectId) {
    if (view === "topics") {
      crumbs.push('<span class="crumb active">Chapters</span>');
    } else {
      crumbs.push(
        `<a href="#/batch/${params.batchId}/subject/${params.subjectId}" class="crumb">Chapters</a>`,
      );
    }
  }

  if (params.topicId) {
    if (view === "topicContent") {
      crumbs.push('<span class="crumb active">Study Material</span>');
    } else {
      crumbs.push(
        `<a href="#/batch/${params.batchId}/subject/${params.subjectId}/topic/${params.topicId}" class="crumb">Study Material</a>`,
      );
    }
  }

  if (view === "scheduleDetails") {
    crumbs.push('<span class="crumb active">Notes &amp; More</span>');
  }

  el.breadcrumbs.innerHTML = crumbs.join(" <span>/</span> ");
}

// Format Name Filter: Checks if a name is an ID / UUID / Generic placeholder
function isIdOrGeneric(name) {
  if (!name) return true;
  const s = String(name).trim().toLowerCase();
  if (/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}(\.pdf)?$/i.test(s)) {
    return true;
  }
  if (/^[a-f0-9]{16,}(\.pdf)?$/i.test(s)) return true;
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

function resolveBatchThumb(b) {
  if (typeof b.previewImage === "string") return b.previewImage;
  if (b.previewImage?.baseUrl && b.previewImage?.key) {
    return `${b.previewImage.baseUrl}${b.previewImage.key}`;
  }
  if (b.previewImageId?.baseUrl && b.previewImageId?.key) {
    return `${b.previewImageId.baseUrl}${b.previewImageId.key}`;
  }
  return "";
}

function compactBatchItem(b) {
  const id = b._id || b.id || "";
  const examStr = Array.isArray(b.exam) ? b.exam.join(" ") : b.exam || "";
  return {
    _id: id,
    id,
    name: b.name || "Untitled Batch",
    previewImage: resolveBatchThumb(b),
    class: b.class || "",
    byName: b.byName || "",
    language: b.language || "",
    feeTotal: Number(b.feeTotal ?? b.fee?.total ?? b.fee?.amount ?? 0),
    _searchText: `${b.name || ""} ${b.byName || ""} ${b.class || ""} ${examStr} ${b.slug || ""}`.toLowerCase(),
  };
}

// View: Batches
async function renderBatchesView() {
  const token = state.routeToken;
  el.filterSection.style.display = "block";
  updateBreadcrumbs({ view: "batches", params: {} });

  // Clean up legacy partial cache from older API if present
  try {
    localStorage.removeItem("pw_static_batches_cache");
  } catch {
    // Ignore storage error
  }

  // Fetch all batches from rarestudy batches.json when memory state is empty
  if (state.batches.length === 0) {
    const cached = await readCachedBatchesFromIdb();
    if (token !== state.routeToken) return;

    if (cached && Array.isArray(cached.batches) && cached.batches.length > 0) {
      state.batches = cached.batches;
      state.filteredBatches = cached.batches;
      applyBatchFilter(true);

      // Background refresh if older than soft TTL
      if (!cached.savedAt || Date.now() - cached.savedAt > BATCH_SOFT_TTL_MS) {
        apiGet(BATCHES_JSON_URL, 35000)
          .then((res) => {
            const rawList = Array.isArray(res)
              ? res
              : Array.isArray(res?.batches)
                ? res.batches
                : Array.isArray(res?.data)
                  ? res.data
                  : [];
            if (rawList.length > 0) {
              const compact = rawList.map(compactBatchItem);
              state.batches = compact;
              writeCachedBatchesToIdb(compact);
              if (state.currentRoute?.view === "batches") {
                applyBatchFilter(false);
              }
            }
          })
          .catch(() => {});
      }
      return;
    }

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
      const res = await apiGet(BATCHES_JSON_URL, 35000);
      if (token !== state.routeToken) return;

      const rawList = Array.isArray(res)
        ? res
        : Array.isArray(res?.batches)
          ? res.batches
          : Array.isArray(res?.data)
            ? res.data
            : [];

      if (rawList.length === 0) throw new Error("No batches found.");

      const compact = rawList.map(compactBatchItem);
      state.batches = compact;
      state.filteredBatches = compact;
      writeCachedBatchesToIdb(compact);
      applyBatchFilter(true);
    } catch (err) {
      if (token !== state.routeToken) return;
      if (state.batches.length === 0) {
        el.contentView.innerHTML = `
          <div class="item-row" style="flex-direction:column;text-align:center;padding:2rem;">
            <h3 style="color:#ef4444;margin-bottom:0.5rem;">Failed to load batches</h3>
            <p style="font-size:0.85rem;color:var(--text-muted);margin-bottom:1rem;">${escapeHtml(err.message)}</p>
            <button class="btn btn-primary" type="button" onclick="renderBatchesView()">Retry</button>
          </div>
        `;
        return;
      }
    }
  } else {
    applyBatchFilter(false);
  }
}

window.renderBatchesView = renderBatchesView;

function saveEnrolledBatchesList(list) {
  state.enrolledBatches = list;
  state.enrolledIdSet = new Set(list.map((item) => item._id || item.id).filter(Boolean));
  try {
    localStorage.setItem(ENROLLED_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

function isBatchEnrolled(batchId) {
  return state.enrolledIdSet.has(batchId);
}

function updateBatchTabCounts() {
  if (el.allBatchesCountPill) {
    el.allBatchesCountPill.textContent = state.batches.length.toLocaleString("en-IN");
  }
  if (el.enrolledBatchesCountPill) {
    el.enrolledBatchesCountPill.textContent = String(state.enrolledBatches.length);
  }
  if (el.tabAllBatchesBtn) {
    el.tabAllBatchesBtn.classList.toggle("active", state.batchViewTab === "all");
  }
  if (el.tabEnrolledBatchesBtn) {
    el.tabEnrolledBatchesBtn.classList.toggle("active", state.batchViewTab === "enrolled");
  }
}

window.switchBatchViewTab = function (tab) {
  state.batchViewTab = tab === "enrolled" ? "enrolled" : "all";
  updateBatchTabCounts();
  applyBatchFilter(true);
};

window.toggleBatchEnroll = function (batchId) {
  if (!batchId) return;
  const exists = isBatchEnrolled(batchId);
  if (exists) {
    const updated = state.enrolledBatches.filter((item) => (item._id || item.id) !== batchId);
    saveEnrolledBatchesList(updated);
  } else {
    const found =
      state.batches.find((b) => (b._id || b.id) === batchId) ||
      state.filteredBatches.find((b) => (b._id || b.id) === batchId);
    const entry = found
      ? {
          _id: found._id || found.id || batchId,
          id: found._id || found.id || batchId,
          name: found.name || "Untitled Batch",
          previewImage: resolveBatchThumb(found),
          class: found.class,
          byName: found.byName,
          language: found.language,
          feeTotal: found.feeTotal ?? found.fee?.total ?? found.fee?.amount ?? 0,
          enrolledAt: new Date().toISOString(),
        }
      : { _id: batchId, id: batchId, name: "Enrolled Batch", enrolledAt: new Date().toISOString() };
    saveEnrolledBatchesList([entry, ...state.enrolledBatches]);
  }
  updateBatchTabCounts();
  applyBatchFilter(false);
};

window.loadMoreBatches = function () {
  state.batchDisplayLimit += BATCH_PAGE_SIZE;
  applyBatchFilter(false);
};

function applyBatchFilter(resetLimit = true) {
  if (resetLimit !== false) {
    state.batchDisplayLimit = BATCH_PAGE_SIZE;
  }

  updateBatchTabCounts();

  const sourceList = state.batchViewTab === "enrolled" ? state.enrolledBatches : state.batches;

  const q = (el.searchInput.value || "").trim().toLowerCase();
  el.searchClearBtn.style.display = q ? "block" : "none";

  if (!q) {
    state.filteredBatches = sourceList;
  } else {
    state.filteredBatches = sourceList.filter((b) => {
      if (b._searchText !== undefined) {
        return b._searchText.includes(q);
      }
      const name = (b.name || "").toLowerCase();
      const byName = (b.byName || "").toLowerCase();
      const cls = (b.class || "").toLowerCase();
      const slug = (b.slug || "").toLowerCase();
      const exam = (Array.isArray(b.exam) ? b.exam.join(" ") : b.exam || "").toLowerCase();
      return (
        name.includes(q) ||
        byName.includes(q) ||
        cls.includes(q) ||
        exam.includes(q) ||
        slug.includes(q)
      );
    });
  }

  const visibleBatches = state.filteredBatches.slice(0, state.batchDisplayLimit);
  const totalMatching = state.filteredBatches.length;
  const totalAll = sourceList.length;

  if (state.batchViewTab === "enrolled") {
    el.batchStats.textContent =
      totalAll === 0
        ? "No enrolled batches yet"
        : `Showing ${visibleBatches.length} of ${totalMatching} enrolled batch${totalMatching === 1 ? "" : "es"}`;
  } else {
    el.batchStats.textContent =
      totalMatching === totalAll
        ? `Showing ${visibleBatches.length} of ${totalAll} batches`
        : `Showing ${visibleBatches.length} of ${totalMatching} matching batches (${totalAll} total)`;
  }

  if (totalMatching === 0) {
    el.contentView.innerHTML =
      state.batchViewTab === "enrolled" && !q
        ? `
          <div class="item-row" style="flex-direction:column;justify-content:center;text-align:center;padding:3rem;gap:0.85rem;color:var(--text-muted);">
            <p>You haven't enrolled in any batch yet. Click <strong>Enroll Now</strong> on any batch to save it here.</p>
            <button type="button" class="btn btn-primary" onclick="switchBatchViewTab('all')">Explore Batches</button>
          </div>
        `
        : `
          <div class="item-row" style="justify-content:center;padding:3rem;color:var(--text-muted);">
            No batches match your search "${escapeHtml(q)}".
          </div>
        `;
    return;
  }

  const remaining = totalMatching - visibleBatches.length;
  const loadMoreHtml =
    remaining > 0
      ? `
        <div class="load-more-wrapper">
          <button id="loadMoreBatchesBtn" class="btn-load-more" type="button" onclick="loadMoreBatches()">
            Load More Batches (${remaining} more)
          </button>
        </div>
      `
      : "";

  const studyCapIcon = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`;
  const enrollBookmarkIcon = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/><line x1="12" x2="12" y1="7" y2="13"/><line x1="15" x2="9" y1="10" y2="10"/></svg>`;
  const enrolledCheckIcon = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;

  el.contentView.innerHTML = `
    <div class="grid-cards">
      ${visibleBatches
        .map((b) => {
          const id = b._id || b.id;
          const thumb = resolveBatchThumb(b);
          const name = escapeHtml(b.name || "Untitled Batch");
          const cls = escapeHtml(b.class ? `Class ${b.class}` : b.byName || "");
          const lang = escapeHtml(b.language || "");
          const enrolled = isBatchEnrolled(id);
          const rawFee = Number(b.feeTotal ?? b.fee?.total ?? b.fee?.amount ?? 0);
          const strikeFeeHtml =
            rawFee > 0
              ? `<span class="batch-price-strike">₹${rawFee.toLocaleString("en-IN")}</span>`
              : "";

          return `
            <div class="card">
              <a href="#/batch/${id}" class="card-thumb-link">
                ${
                  thumb
                    ? `<img src="${escapeHtml(thumb)}" alt="${name}" class="card-thumb" loading="lazy" decoding="async" />`
                    : `<div class="card-thumb-placeholder">PW</div>`
                }
                ${
                  enrolled
                    ? `<span class="card-enrolled-badge">${enrolledCheckIcon}<span>Enrolled</span></span>`
                    : ""
                }
              </a>
              <div class="card-content">
                <a href="#/batch/${id}" class="card-title-link">
                  <h2 class="card-title">${name}</h2>
                </a>
                ${
                  cls || lang
                    ? `<div class="card-meta">
                        ${cls ? `<span class="badge badge-primary">${cls}</span>` : ""}
                        ${lang ? `<span class="badge">${lang}</span>` : ""}
                      </div>`
                    : ""
                }
                <div class="card-footer-actions">
                  <div class="batch-price-row">
                    <span class="batch-price-free">₹ FREE</span>
                    ${strikeFeeHtml}
                  </div>
                  <span class="batch-free-pill">100% Free For Students</span>
                  <a href="#/batch/${id}" class="batch-btn-study">
                    ${studyCapIcon}
                    <span>Study</span>
                  </a>
                  <button
                    type="button"
                    class="batch-btn-enroll ${enrolled ? "is-enrolled" : ""}"
                    onclick="toggleBatchEnroll('${escapeHtml(id)}')"
                  >
                    ${
                      enrolled
                        ? `${enrolledCheckIcon}<span>Enrolled</span>`
                        : `<span>Enroll Now</span>${enrollBookmarkIcon}`
                    }
                  </button>
                </div>
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
    ${loadMoreHtml}
  `;
}

// View: Subjects
async function renderSubjectsView(batchId) {
  const token = state.routeToken;
  el.filterSection.style.display = "none";
  updateBreadcrumbs({ view: "subjects", params: { batchId } });

  el.contentView.innerHTML = `
    <div class="page-header">
      <div class="skeleton" style="height:28px;width:240px;margin-bottom:8px;"></div>
    </div>
    <div class="grid-cards">
      ${Array(4).fill('<div class="card" style="height:120px;"><div class="skeleton" style="height:100%;width:100%;"></div></div>').join("")}
    </div>
  `;

  try {
    let subjects = [];
    let batchName = "Batch Subjects";

    // Primary: /v3/batches/{batchId}/details
    try {
      const detRes = await apiGetCached(`/v3/batches/${batchId}/details`);
      if (detRes?.data?.name) batchName = detRes.data.name;
      if (Array.isArray(detRes?.data?.subjects) && detRes.data.subjects.length > 0) {
        subjects = detRes.data.subjects;
      }
    } catch {
      // ignore and try fallback
    }

    if (token !== state.routeToken) return;

    if (subjects.length === 0) {
      try {
        const subRes = await apiGetCached(`/batches/${batchId}/subject`);
        if (Array.isArray(subRes?.data) && subRes.data.length > 0) {
          subjects = subRes.data;
        }
      } catch {
        // ignore
      }
    }

    if (token !== state.routeToken) return;

    if (subjects.length === 0) {
      el.contentView.innerHTML = `<div class="item-row" style="justify-content:center;padding:3rem;color:var(--text-muted);">No subjects available in this batch.</div>`;
      return;
    }

    subjects.forEach((s) => {
      const hexId = s._id || s.id || "";
      if (s.slug && /^[a-f0-9]{24}$/i.test(hexId)) {
        state.subjectSlugToId[`${batchId}::${s.slug}`] = hexId;
      }
    });

    el.contentView.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">${escapeHtml(batchName)}</h1>
        <p class="page-subtitle">Select a subject to view chapters, lectures, and notes</p>
      </div>
      <div class="grid-cards">
        ${subjects
          .map((s) => {
            const subId = s.slug || s._id || s.id;
            const subName = escapeHtml(s.subject || s.subjectName || "Subject");
            const img = s.imageId?.key
              ? `${s.imageId.baseUrl || "https://static.pw.live/"}${s.imageId.key}`
              : "";
            const lecCount = s.lectureCount ? `${s.lectureCount} Lectures` : "";

            return `
              <a href="#/batch/${batchId}/subject/${encodeURIComponent(subId)}" class="card">
                <div class="card-content" style="flex-direction:row;align-items:center;gap:1rem;">
                  ${
                    img
                      ? `<img src="${escapeHtml(img)}" alt="${subName}" loading="lazy" decoding="async" style="width:52px;height:52px;border-radius:12px;object-fit:cover;flex-shrink:0;" />`
                      : `<div class="item-icon" style="width:52px;height:52px;font-weight:800;font-size:1.1rem;">${subName.slice(0, 2).toUpperCase()}</div>`
                  }
                  <div style="min-width:0;flex:1;">
                    <h2 class="card-title" style="margin-bottom:0.2rem;">${subName}</h2>
                    ${lecCount ? `<span class="badge">${lecCount}</span>` : ""}
                  </div>
                </div>
              </a>
            `;
          })
          .join("")}
      </div>
    `;
  } catch (err) {
    if (token !== state.routeToken) return;
    el.contentView.innerHTML = `<div class="item-row" style="justify-content:center;padding:2rem;color:#ef4444;">Error loading subjects: ${escapeHtml(err.message)}</div>`;
  }
}

// View: Topics (Chapters)
async function renderTopicsView(batchId, subjectId) {
  const token = state.routeToken;
  el.filterSection.style.display = "none";
  updateBreadcrumbs({ view: "topics", params: { batchId, subjectId } });

  el.contentView.innerHTML = `
    <div class="list-stack">
      ${Array(6).fill('<div class="item-row"><div class="skeleton" style="height:40px;width:100%;"></div></div>').join("")}
    </div>
  `;

  try {
    const cleanSubjectId = decodeURIComponent(subjectId);
    // Pre-warm subject hex ID & hls.js in background so lecture playback starts immediately
    resolveSubjectHexId(batchId, cleanSubjectId).catch(() => {});
    ensureHlsLoaded();
    let res;
    try {
      res = await apiGetCached(
        `/v2/batches/${batchId}/subject/${encodeURIComponent(cleanSubjectId)}/topics?page=1`,
      );
    } catch {
      res = await apiGetCached(
        `/v1/${batchId}/subject/${encodeURIComponent(cleanSubjectId)}/topics?page=1`,
      );
    }

    if (token !== state.routeToken) return;

    let topics = Array.isArray(res?.data) ? res.data : [];
    const totalCount = res?.paginate?.totalCount || 0;
    const limit = res?.paginate?.limit || 20;

    if (totalCount > topics.length && limit > 0) {
      const totalPages = Math.ceil(totalCount / limit);
      const pagePromises = [];
      for (let p = 2; p <= totalPages; p++) {
        pagePromises.push(
          apiGetCached(
            `/v2/batches/${batchId}/subject/${encodeURIComponent(cleanSubjectId)}/topics?page=${p}`,
          ).catch(() => null),
        );
      }
      const morePages = await Promise.all(pagePromises);
      if (token !== state.routeToken) return;
      for (const pRes of morePages) {
        if (Array.isArray(pRes?.data)) {
          topics = topics.concat(pRes.data);
        }
      }
    }

    if (topics.length === 0) {
      el.contentView.innerHTML = `<div class="item-row" style="justify-content:center;padding:3rem;color:var(--text-muted);">No chapters found in this subject.</div>`;
      return;
    }

    el.contentView.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">Chapters</h1>
        <p class="page-subtitle">${topics.length} chapters available</p>
      </div>
      <div class="list-stack">
        ${topics
          .map((t) => {
            const topicId = t.slug || t._id || t.id;
            const title = escapeHtml(t.name || "Untitled Chapter");
            const videos = t.videos || t.lectureVideos || 0;
            const notes = t.notes || 0;

            return `
              <a href="#/batch/${batchId}/subject/${subjectId}/topic/${encodeURIComponent(topicId)}" class="item-row" style="text-decoration:none;color:inherit;">
                <div class="item-left">
                  <div class="item-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
                  </div>
                  <div class="item-details">
                    <div class="item-title">${title}</div>
                    <div class="item-meta">
                      ${videos ? `<span>${videos} Lectures</span>` : ""}
                      ${notes ? `<span>· ${notes} Notes</span>` : ""}
                    </div>
                  </div>
                </div>
                <span class="btn btn-primary" style="padding:0.4rem 0.75rem;font-size:0.75rem;">Open</span>
              </a>
            `;
          })
          .join("")}
      </div>
    `;
  } catch (err) {
    if (token !== state.routeToken) return;
    el.contentView.innerHTML = `<div class="item-row" style="justify-content:center;padding:2rem;color:#ef4444;">Error loading chapters: ${escapeHtml(err.message)}</div>`;
  }
}

// View: Topic Content (Lectures / DPP Videos / Notes / DPP Notes) with Pagination
async function renderTopicContentView(batchId, subjectId, rawTopicId) {
  el.filterSection.style.display = "none";
  const topicId = decodeURIComponent(rawTopicId);
  updateBreadcrumbs({ view: "topicContent", params: { batchId, subjectId, topicId } });

  const tabs = [
    { key: "videos", label: "Lectures" },
    { key: "notes", label: "Notes" },
    { key: "DppNotes", label: "DPP PDF" },
    { key: "DppVideos", label: "DPP Video" },
  ];

  if (!tabs.some((t) => t.key === state.currentTab)) {
    state.currentTab = "videos";
  }

  el.contentView.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Chapter Resources</h1>
    </div>
    <div class="tabs-bar">
      ${tabs
        .map(
          (t) =>
            `<button class="tab-btn ${state.currentTab === t.key ? "active" : ""}" type="button" onclick="selectTab('${t.key}', '${encodeAttrArg(batchId)}', '${encodeAttrArg(subjectId)}', '${encodeAttrArg(topicId)}')">${t.label}</button>`,
        )
        .join("")}
    </div>
    <div id="tabContentArea" class="list-stack">
      <div class="item-row"><div class="skeleton" style="height:60px;width:100%;"></div></div>
      <div class="item-row"><div class="skeleton" style="height:60px;width:100%;"></div></div>
    </div>
  `;

  state.contentPagination = {
    batchId,
    subjectId,
    topicId,
    tab: state.currentTab,
    page: 1,
    limit: 20,
    totalCount: 0,
    items: [],
    hasMore: false,
    loading: false,
  };

  // Pre-warm hls.js and subject hex ID while chapter contents load
  ensureHlsLoaded();
  resolveSubjectHexId(batchId, decodeURIComponent(subjectId || "")).catch(() => {});

  await fetchAndRenderContentPage(1);
}

window.selectTab = function (tabKey, encodedBatchId, encodedSubjectId, encodedTopicId) {
  state.currentTab = tabKey;
  renderTopicContentView(
    safeDecodeURIComponent(encodedBatchId),
    safeDecodeURIComponent(encodedSubjectId),
    encodedTopicId,
  );
};

async function fetchAndRenderContentPage(page) {
  const area = document.getElementById("tabContentArea");
  if (!area) return;

  const pState = state.contentPagination;
  if (pState.loading) return;
  pState.loading = true;
  const token = state.routeToken;
  const activeTab = pState.tab;

  const loadMoreBtn = document.getElementById("loadMoreBtn");
  if (loadMoreBtn) {
    loadMoreBtn.disabled = true;
    loadMoreBtn.textContent = "Loading...";
  }

  try {
    const cleanSubjectId = decodeURIComponent(pState.subjectId);
    let res;
    try {
      res = await apiGetCached(
        `/v2/batches/${pState.batchId}/subject/${encodeURIComponent(cleanSubjectId)}/contents?page=${page}&contentType=${pState.tab}&tag=${encodeURIComponent(pState.topicId)}`,
      );
    } catch {
      res = await apiGetCached(
        `/v1/${pState.batchId}/subject/${encodeURIComponent(cleanSubjectId)}/contents?page=${page}&contentType=${pState.tab}&tag=${encodeURIComponent(pState.topicId)}`,
      );
    }

    if (token !== state.routeToken || pState.tab !== activeTab) return;

    const newItems = Array.isArray(res?.data) ? res.data : [];
    const paginate = res?.paginate || {};
    const limit = paginate.limit || 20;
    const totalCount = paginate.totalCount || 0;

    if (page === 1) {
      pState.items = newItems;
    } else {
      pState.items = pState.items.concat(newItems);
    }

    pState.page = page;
    pState.limit = limit;
    pState.totalCount = totalCount;
    pState.hasMore =
      totalCount > 0 ? page * limit < totalCount : newItems.length >= limit && newItems.length > 0;

    renderContentsList(area);
  } catch (err) {
    if (page === 1) {
      area.innerHTML = `<div class="item-row" style="justify-content:center;padding:2rem;color:#ef4444;">Failed to load ${pState.tab}: ${escapeHtml(err.message)}</div>`;
    } else if (loadMoreBtn) {
      loadMoreBtn.disabled = false;
      loadMoreBtn.textContent = "Retry Load More";
    }
  } finally {
    pState.loading = false;
  }
}

window.loadMoreContents = function () {
  const nextPage = state.contentPagination.page + 1;
  fetchAndRenderContentPage(nextPage);
};

function extractScheduleAttachments(data, fallbackTitle = "Class Notes") {
  const attachments = [];
  const seenUrls = new Set();

  const pushAttachment = (att, groupTitle, badgeLabel) => {
    if (!att) return;
    const directUrl =
      att.url ||
      att.download_url ||
      att.fileUrl ||
      (att.key ? `${att.baseUrl || "https://static.pw.live/"}${att.key}` : "");
    if (!directUrl || seenUrls.has(directUrl)) return;
    seenUrls.add(directUrl);
    attachments.push({
      title: cleanNotesTitle(att.name, groupTitle || fallbackTitle),
      subtitle: groupTitle || "",
      badge: badgeLabel || "PDF",
      url: directUrl,
      createdAt: att.createdAt || "",
    });
  };

  for (const hw of data?.homeworkIds || []) {
    const badge = hw.note || "Class Notes";
    const groupTitle = hw.topic || fallbackTitle;
    for (const a of hw.attachmentIds || []) {
      pushAttachment(a, groupTitle, badge);
    }
  }

  for (const hw of data?.dppHomeworks || []) {
    const badge = hw.note || "DPP";
    const groupTitle = hw.topic || fallbackTitle;
    for (const a of hw.attachmentIds || []) {
      pushAttachment(a, groupTitle, badge);
    }
  }

  for (const a of data?.attachmentIds || []) {
    pushAttachment(a, fallbackTitle, "Attachment");
  }

  return attachments;
}

// View: Schedule Details (/v1/batches/:batchId/subject/:subjectId/schedule/:scheduleId/schedule-details)
async function renderScheduleDetailsView(batchId, subjectId, scheduleId, topicId = "") {
  const token = state.routeToken;
  el.filterSection.style.display = "none";
  updateBreadcrumbs({
    view: "scheduleDetails",
    params: { batchId, subjectId, topicId, scheduleId },
  });

  el.contentView.innerHTML = `
    <div class="list-stack">
      <div class="item-row"><div class="skeleton" style="height:110px;width:100%;"></div></div>
      <div class="item-row"><div class="skeleton" style="height:80px;width:100%;"></div></div>
    </div>
  `;

  try {
    const cleanSubjectId = decodeURIComponent(subjectId);
    ensureHlsLoaded();
    resolveSubjectHexId(batchId, cleanSubjectId).catch(() => {});
    const res = await apiGetCached(
      `/v1/batches/${batchId}/subject/${encodeURIComponent(cleanSubjectId)}/schedule/${encodeURIComponent(scheduleId)}/schedule-details`,
    );
    if (token !== state.routeToken) return;

    const data = res?.data;
    if (!data) {
      throw new Error("Schedule details not found.");
    }

    const title = data.topic || data.videoDetails?.name || "Lecture Details";
    const thumb = data.videoDetails?.image || "";
    const duration = data.videoDetails?.duration || "";
    const dateLabel = data.startTime ? formatUploadedDate(data.startTime) : "";
    const fallbackUrl = data.url || data.videoDetails?.videoUrl || "";
    const videoDetailsId = data.videoDetails?._id || data.videoDetails?.id || "";
    const attachments = extractScheduleAttachments(data, title);
    const backHash = topicId
      ? `#/batch/${batchId}/subject/${subjectId}/topic/${topicId}`
      : `#/batch/${batchId}/subject/${subjectId}`;

    const attachmentsHtml =
      attachments.length > 0
        ? `
          <div class="notes-grid">
            ${attachments
              .map(
                (att) => `
                  <div class="note-card">
                    <div class="note-card-top">
                      <span class="badge badge-primary" style="margin-bottom:0.45rem;">${escapeHtml(att.badge)}</span>
                      <h3 class="note-card-title" title="${escapeHtml(att.title)}">${escapeHtml(att.title)}</h3>
                      <span class="note-card-date">${escapeHtml(att.createdAt ? formatUploadedDate(att.createdAt) : "PDF Document")}</span>
                    </div>
                    <div class="note-card-actions">
                      <button class="note-action-btn" type="button" title="View Document" onclick="openPdfDialog('${encodeAttrArg(att.title)}', '${encodeAttrArg(att.url)}')">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
                      </button>
                      <button class="note-action-btn" type="button" title="Download Document" onclick="downloadDirectPdf('${encodeAttrArg(att.title)}', '${encodeAttrArg(att.url)}')">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                      </button>
                    </div>
                  </div>
                `,
              )
              .join("")}
          </div>
        `
        : `<div class="item-row" style="justify-content:center;padding:2rem;color:var(--text-muted);">No notes or attachments available for this lecture.</div>`;

    const timelineItems = Array.isArray(data.timeline) ? data.timeline : [];
    const timelineHtml =
      timelineItems.length > 0
        ? `
          <div class="schedule-section">
            <h2 class="schedule-section-title">Topics Covered</h2>
            <div class="list-stack">
              ${timelineItems
                .map(
                  (t) => `
                    <div class="item-row">
                      <div class="item-details">
                        <div class="item-title">${escapeHtml(t.topic || t.title || t.name || "Topic")}</div>
                        ${t.time !== undefined ? `<div class="item-meta"><span>${escapeHtml(String(t.time))}</span></div>` : ""}
                      </div>
                    </div>
                  `,
                )
                .join("")}
            </div>
          </div>
        `
        : "";

    el.contentView.innerHTML = `
      <div class="schedule-back-row">
        <a href="${backHash}" class="btn btn-secondary">← Back</a>
      </div>
      <div class="schedule-hero-card">
        <div class="schedule-hero-main">
          <div class="item-video-thumb schedule-hero-thumb">
            ${thumb ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(title)}" decoding="async" />` : '<div class="card-thumb-placeholder">▶</div>'}
          </div>
          <div class="item-details">
            ${data.subject?.name ? `<span class="badge badge-primary" style="margin-bottom:0.4rem;">${escapeHtml(data.subject.name)}</span>` : ""}
            <h1 class="page-title" style="font-size:1.15rem;">${escapeHtml(title)}</h1>
            <div class="item-meta">
              ${duration ? `<span>${escapeHtml(duration)}</span>` : ""}
              ${dateLabel ? `<span>· ${escapeHtml(dateLabel)}</span>` : ""}
            </div>
          </div>
        </div>
        <div class="schedule-hero-actions">
          <button
            class="btn btn-primary"
            type="button"
            onpointerdown="prefetchLectureStream('${encodeAttrArg(batchId)}', '${encodeAttrArg(data._id || scheduleId)}', '${encodeAttrArg(cleanSubjectId)}')"
            onmouseenter="prefetchLectureStream('${encodeAttrArg(batchId)}', '${encodeAttrArg(data._id || scheduleId)}', '${encodeAttrArg(cleanSubjectId)}')"
            onclick="playVideoDirect('${encodeAttrArg(batchId)}', '${encodeAttrArg(data._id || scheduleId)}', '${encodeAttrArg(title)}', '${encodeAttrArg(videoDetailsId)}', '${encodeAttrArg(duration)}', '${encodeAttrArg(fallbackUrl)}', '${encodeAttrArg(cleanSubjectId)}')"
          >
            ▶ Watch Lecture
          </button>
        </div>
      </div>
      <div class="schedule-section">
        <h2 class="schedule-section-title">Notes &amp; Attachments (${attachments.length})</h2>
        ${attachmentsHtml}
      </div>
      ${timelineHtml}
    `;
  } catch (err) {
    if (token !== state.routeToken) return;
    el.contentView.innerHTML = `
      <div class="item-row" style="flex-direction:column;text-align:center;padding:2rem;">
        <h3 style="color:#ef4444;margin-bottom:0.5rem;">Failed to load lecture details</h3>
        <p style="font-size:0.85rem;color:var(--text-muted);margin-bottom:1rem;">${escapeHtml(err.message)}</p>
        <button class="btn btn-primary" type="button" onclick="window.location.reload()">Retry</button>
      </div>
    `;
  }
}

function renderContentsList(container) {
  const { items, tab, batchId, subjectId, topicId, hasMore } = state.contentPagination;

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
        const fallbackUrl = item.url || item.videoDetails?.videoUrl || "";
        const scheduleHash = `#/batch/${batchId}/subject/${subjectId}/topic/${encodeURIComponent(topicId)}/schedule/${encodeURIComponent(lectureId)}`;

        return `
          <div class="item-row">
            <div class="item-left">
              <div class="item-video-thumb">
                ${thumb ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(title)}" loading="lazy" decoding="async" />` : '<div class="card-thumb-placeholder">▶</div>'}
              </div>
              <div class="item-details">
                <div class="item-title">${escapeHtml(title)}</div>
                <div class="item-meta">
                  ${duration ? `<span>${escapeHtml(duration)}</span>` : ""}
                  ${item.startTime ? `<span>· ${formatUploadedDate(item.startTime)}</span>` : ""}
                </div>
              </div>
            </div>
            <div class="item-actions-group">
              <button
                class="btn btn-primary"
                type="button"
                onpointerdown="prefetchLectureStream('${encodeAttrArg(batchId)}', '${encodeAttrArg(lectureId)}', '${encodeAttrArg(safeDecodeURIComponent(subjectId || ""))}')"
                onmouseenter="prefetchLectureStream('${encodeAttrArg(batchId)}', '${encodeAttrArg(lectureId)}', '${encodeAttrArg(safeDecodeURIComponent(subjectId || ""))}')"
                onclick="playVideoDirect('${encodeAttrArg(batchId)}', '${encodeAttrArg(lectureId)}', '${encodeAttrArg(title)}', '${encodeAttrArg(videoDetailsId)}', '${encodeAttrArg(duration)}', '${encodeAttrArg(fallbackUrl)}', '${encodeAttrArg(safeDecodeURIComponent(subjectId || ""))}')"
              >
                ▶ Play
              </button>
              <a class="btn btn-secondary" href="${scheduleHash}">
                Notes &amp; more
              </a>
            </div>
          </div>
        `;
      })
      .join("");

    const loadMoreHtml = hasMore
      ? `
        <div class="load-more-wrapper">
          <button id="loadMoreBtn" class="btn-load-more" type="button" onclick="loadMoreContents()">Load More</button>
        </div>
      `
      : "";

    container.innerHTML = listHtml + loadMoreHtml;
    return;
  }

  // Notes & DPP Notes
  const cardsHtml = items
    .map((item) => {
      const fallbackTitle = item.topic || item.name || "Class Notes";
      const attachments = [];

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

      if (attachments.length === 0 && item.url && /^https?:\/\//i.test(item.url)) {
        attachments.push({ title: fallbackTitle, url: item.url });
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
                  <button class="note-action-btn" type="button" title="View Document" onclick="openPdfDialog('${encodeAttrArg(displayTitle)}', '${encodeAttrArg(pdfUrl)}')">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
                  </button>
                  <button class="note-action-btn" type="button" title="Download Document" onclick="downloadDirectPdf('${encodeAttrArg(displayTitle)}', '${encodeAttrArg(pdfUrl)}')">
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
        <button id="loadMoreBtn" class="btn-load-more" type="button" onclick="loadMoreContents()">Load More</button>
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
  const title = safeDecodeURIComponent(encodedTitle);
  const url = safeDecodeURIComponent(encodedUrl);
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

function isBunnyWorkerCooldown(index) {
  const until = state.bunnyWorkerCooldownUntil?.[index] || 0;
  return Date.now() < until;
}

function markBunnyWorkerCooldown(index, ms = 30000) {
  if (!Array.isArray(state.bunnyWorkerCooldownUntil)) {
    state.bunnyWorkerCooldownUntil = new Array(BUNNY_CDN_WORKERS.length).fill(0);
  }
  state.bunnyWorkerCooldownUntil[index] = Date.now() + ms;
}

function pickInitialBunnyWorkerIndex() {
  const current = state.bunnyWorkerIndex || 0;
  if (!isBunnyWorkerCooldown(current)) return current;
  for (let offset = 1; offset <= BUNNY_CDN_WORKERS.length; offset++) {
    const idx = (current + offset) % BUNNY_CDN_WORKERS.length;
    if (!isBunnyWorkerCooldown(idx)) return idx;
  }
  return current;
}

function getNextHealthyBunnyWorkerIndex(currentIndex) {
  for (let offset = 1; offset <= BUNNY_CDN_WORKERS.length; offset++) {
    const idx = (currentIndex + offset) % BUNNY_CDN_WORKERS.length;
    if (!isBunnyWorkerCooldown(idx)) return idx;
  }
  return (currentIndex + 1) % BUNNY_CDN_WORKERS.length;
}

function getBunnyWorkerIndexFromUrl(url) {
  if (!url) return -1;
  return BUNNY_CDN_WORKERS.findIndex((host) => url.startsWith(`${host}/`));
}

function buildBunnyWorkerUrl(targetUrl, workerIndex = pickInitialBunnyWorkerIndex()) {
  if (!targetUrl) return "";
  const host = BUNNY_CDN_WORKERS[workerIndex] || BUNNY_CDN_WORKERS[0];
  return `${host}/stream.m3u8?dnurl=${encodeURIComponent(targetUrl)}`;
}

function buildBunnyPlaybackSteps(rawBunnyUrl) {
  const workerIdx = pickInitialBunnyWorkerIndex();
  const primaryWorkerUrl = buildBunnyWorkerUrl(rawBunnyUrl, workerIdx);
  const steps = [
    {
      engine: "hls-direct",
      url: primaryWorkerUrl,
      copyUrl: primaryWorkerUrl,
      longFragTimeout: true,
    },
  ];
  // Safari/iOS native HLS fallback across the worker pool
  for (let offset = 0; offset < BUNNY_CDN_WORKERS.length; offset++) {
    const idx = (workerIdx + offset) % BUNNY_CDN_WORKERS.length;
    const workerUrl = buildBunnyWorkerUrl(rawBunnyUrl, idx);
    steps.push({
      engine: "native-direct",
      url: workerUrl,
      copyUrl: workerUrl,
      longFragTimeout: true,
    });
  }
  return steps;
}

function getStreamProxyBase(proxyIndex = 0) {
  const host = STREAM_PROXY_HOSTS[proxyIndex] || STREAM_PROXY_HOSTS[0];
  return `${host}/api/stream-proxy?url=`;
}

function buildStreamProxyUrl(targetUrl, proxyIndex = 0) {
  if (!targetUrl) return "";
  const cleanTarget = targetUrl.includes("/api/stream-proxy?")
    ? unwrapStreamProxyUrl(targetUrl)
    : targetUrl;
  return `${getStreamProxyBase(proxyIndex)}${encodeURIComponent(cleanTarget)}`;
}

function unwrapStreamProxyUrl(maybeProxy, baseDirUrl = "") {
  if (!maybeProxy) return maybeProxy;
  if (maybeProxy.includes("/api/stream-proxy?")) {
    try {
      const u = new URL(maybeProxy, window.location.href);
      return u.searchParams.get("url") || maybeProxy;
    } catch {
      return maybeProxy;
    }
  }
  if (baseDirUrl) {
    for (const host of STREAM_PROXY_HOSTS) {
      const proxyPrefix = `${host}/api/`;
      if (maybeProxy.startsWith(proxyPrefix)) {
        const rel = maybeProxy.slice(proxyPrefix.length);
        if (!rel.startsWith("stream-proxy")) {
          return `${baseDirUrl}${rel}`;
        }
      }
    }
  }
  return maybeProxy;
}

function getBucketRootUrl(url) {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    let dir = parsed.pathname.slice(0, parsed.pathname.lastIndexOf("/") + 1);
    const hlsIdx = dir.toLowerCase().indexOf("/hls/");
    if (hlsIdx !== -1) {
      dir = dir.slice(0, hlsIdx + 1);
    }
    return `${parsed.origin}${dir}`;
  } catch {
    return "";
  }
}

function convertMpdToM3u8Url(url) {
  if (!url) return "";
  if (/\.mpd(\?|#|$)/i.test(url)) {
    return url.replace(/\.mpd(\?|#|$)/i, ".m3u8$1");
  }
  return url;
}

function convertM3u8ToMpdUrl(url) {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    const root = getBucketRootUrl(url);
    if (!root) return "";
    if (/master\.m3u8$/i.test(parsed.pathname) || /\/hls\/\d+\/main\.m3u8$/i.test(parsed.pathname)) {
      return `${root}master.mpd${parsed.search}`;
    }
    return url.replace(/\.m3u8(\?|#|$)/i, ".mpd$1");
  } catch {
    return "";
  }
}

function appendQueryToSegment(url, query) {
  if (!url || !query) return url;
  const clean = query.startsWith("?") ? query.slice(1) : query;
  if (!clean || url.includes("Signature=") || url.includes(clean)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}${clean}`;
}


async function destroyActivePlayers() {
  let hadActiveMedia = false;
  if (state.nativeFallbackTimer) {
    clearTimeout(state.nativeFallbackTimer);
    state.nativeFallbackTimer = null;
  }
  if (state.hlsInstance) {
    hadActiveMedia = true;
    try {
      state.hlsInstance.destroy();
    } catch {
      // ignore
    }
    state.hlsInstance = null;
  }
  if (state.shakaInstance) {
    hadActiveMedia = true;
    try {
      await state.shakaInstance.destroy();
    } catch {
      // ignore
    }
    state.shakaInstance = null;
  }
  if (state.dashInstance) {
    hadActiveMedia = true;
    try {
      state.dashInstance.reset();
    } catch {
      // ignore
    }
    state.dashInstance = null;
  }
  if (el.mainVideoPlayer) {
    el.mainVideoPlayer.pause();
    if (hadActiveMedia || el.mainVideoPlayer.hasAttribute("src") || el.mainVideoPlayer.currentSrc) {
      el.mainVideoPlayer.removeAttribute("src");
      el.mainVideoPlayer.load();
    }
  }
}

function markStreamProxyCooldown(idx, durationMs = 60000) {
  if (!Array.isArray(state.proxyCooldownUntil)) {
    state.proxyCooldownUntil = new Array(STREAM_PROXY_HOSTS.length).fill(0);
  }
  state.proxyCooldownUntil[idx] = Date.now() + durationMs;
  if (state.streamProxyIndex === idx) {
    state.proxyVerified = false;
  }
}

function getNextHealthyProxyIndex(currentIdx) {
  const now = Date.now();
  const total = STREAM_PROXY_HOSTS.length;
  for (let offset = 1; offset <= total; offset++) {
    const candidate = (currentIdx + offset) % total;
    if (!state.proxyCooldownUntil || now >= (state.proxyCooldownUntil[candidate] || 0)) {
      return candidate;
    }
  }
  return (currentIdx + 1) % total;
}

function pickInitialProxyIndex() {
  const total = STREAM_PROXY_HOSTS.length;
  const current = ((state.streamProxyIndex || 0) % total + total) % total;
  const now = Date.now();
  if (!state.proxyCooldownUntil || now >= (state.proxyCooldownUntil[current] || 0)) {
    return current;
  }
  return getNextHealthyProxyIndex(current);
}

function buildPlaybackSteps(sources) {
  const steps = [];
  const seen = new Set();
  const pushStep = (step) => {
    if (!step.url) return;
    const key = `${step.engine}::${step.url}`;
    if (seen.has(key)) return;
    seen.add(key);
    steps.push(step);
  };

  sources.forEach((src) => {
    const raw = normalizeStreamUrl(src?.url);
    if (!raw) return;
    const isDirectStreamApi = Boolean(src?.directHlsOnly);

    if (isDirectStreamApi) {
      const longFragTimeout = Boolean(src?.longFragTimeout ?? true);
      pushStep({
        engine: "hls-direct",
        url: raw,
        copyUrl: raw,
        longFragTimeout,
      });
      pushStep({
        engine: "native-direct",
        url: raw,
        copyUrl: raw,
        longFragTimeout,
      });
      return;
    }

    // Raw Bunny CDN / Testwave URLs (.docx/.pdf) require Referer: https://vidcloud.eu.org/.
    // Route through cdn.lrnt1-5.workers.dev with automatic rotation and fallback.
    if (isBunnyOrTestwaveUrl(raw)) {
      buildBunnyPlaybackSteps(raw).forEach(pushStep);
      return;
    }

    const isMpd = /\.mpd(\?|#|$)/i.test(raw);
    const isM3u8 = /\.m3u8(\?|#|$)/i.test(raw);
    const m3u8Url = isMpd ? convertMpdToM3u8Url(raw) : isM3u8 ? raw : "";
    const mpdUrl = isMpd ? raw : isM3u8 ? convertM3u8ToMpdUrl(raw) : "";

    if (m3u8Url) {
      pushStep({ engine: "hls-proxy", url: m3u8Url, copyUrl: raw });
      pushStep({ engine: "hls-direct", url: m3u8Url, copyUrl: raw });
    }
    if (mpdUrl) {
      pushStep({ engine: "shaka-proxy", url: mpdUrl, copyUrl: raw });
      pushStep({ engine: "shaka-direct", url: mpdUrl, copyUrl: raw });
      pushStep({ engine: "dashjs-proxy", url: mpdUrl, copyUrl: raw });
    }
    if (m3u8Url) {
      pushStep({ engine: "native-direct", url: m3u8Url, copyUrl: raw });
    } else if (!mpdUrl) {
      pushStep({ engine: "native-direct", url: raw, copyUrl: raw });
    }
  });

  return steps;
}

async function resolveSubjectHexId(batchId, subjectId) {
  const clean = String(subjectId || "").trim();
  if (!clean) return "";
  if (/^[a-f0-9]{24}$/i.test(clean)) return clean;

  const cacheKey = `${batchId}::${clean}`;
  if (state.subjectSlugToId[cacheKey]) {
    return state.subjectSlugToId[cacheKey];
  }

  if (!batchId) return clean;

  let subjects = [];
  try {
    const detRes = await apiGetCached(`/v3/batches/${batchId}/details`);
    if (Array.isArray(detRes?.data?.subjects)) {
      subjects = detRes.data.subjects;
    }
  } catch {
    // ignore and try fallback endpoint
  }

  if (subjects.length === 0) {
    try {
      const subRes = await apiGetCached(`/batches/${batchId}/subject`);
      if (Array.isArray(subRes?.data)) {
        subjects = subRes.data;
      }
    } catch {
      // ignore
    }
  }

  subjects.forEach((s) => {
    const hexId = s._id || s.id || "";
    if (s.slug && /^[a-f0-9]{24}$/i.test(hexId)) {
      state.subjectSlugToId[`${batchId}::${s.slug}`] = hexId;
    }
  });

  return state.subjectSlugToId[cacheKey] || clean;
}

async function fetchStreamUrlPayload(batchId, subjectId, lectureId, timeoutMs = 25000) {
  const params = new URLSearchParams();
  if (batchId) params.set("batchId", batchId);
  if (subjectId) params.set("subjectId", subjectId);
  if (lectureId) params.set("lectureId", lectureId);

  const url = `${STREAM_URL_API}?${params.toString()}`;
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
      method: "GET",
      mode: "cors",
      credentials: "omit",
      headers: { Accept: "application/json, text/plain;q=0.9, */*;q=0.8" },
      signal: controller.signal,
    });
    clearTimeout(timer);
    const rawText = (await res.text()).trim();
    const makeApiError = (message, rawBody = rawText) => {
      const apiErr = new Error(message);
      apiErr.httpStatus = res.status;
      apiErr.rawApiResponse = rawBody || `HTTP ${res.status} ${res.statusText || ""}`.trim();
      return apiErr;
    };

    if (!res.ok) {
      throw makeApiError(rawText || `HTTP ${res.status}`);
    }
    if (!rawText) {
      throw makeApiError("Stream resolver returned an empty response", `HTTP ${res.status} (empty body)`);
    }

    let data = null;
    if (rawText.startsWith("{") || rawText.startsWith("[")) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }
    }

    if (data && typeof data === "object") {
      if (data.success === false) {
        throw makeApiError(
          data.error || data.message || "Stream API returned unsuccessful response",
          rawText,
        );
      }
      const rawStreamUrl = normalizeStreamUrl(
        data.rawTestwaveUrl ||
          data.bunnyStreamUrl ||
          data.actualStreamUrl ||
          data.streamUrl ||
          data.url ||
          data.data?.url ||
          "",
      );
      if (!rawStreamUrl) {
        throw makeApiError(
          data.error || data.message || "Stream resolver returned no stream URL",
          rawText,
        );
      }
      return {
        rawStreamUrl,
        streamType: data.streamType || "",
        details: data.details || null,
        isTestwaveOrBunny:
          Boolean(data.isTestwaveOrBunny) ||
          data.streamType === "testwave" ||
          isBunnyOrTestwaveUrl(rawStreamUrl),
      };
    }

    // Plain-text URL fallback
    const plainUrl = normalizeStreamUrl(rawText);
    if (!plainUrl) {
      throw makeApiError("Stream resolver returned an invalid URL", rawText);
    }
    return {
      rawStreamUrl: plainUrl,
      streamType: "",
      details: null,
      isTestwaveOrBunny: isBunnyOrTestwaveUrl(plainUrl),
    };
  } catch (err) {
    clearTimeout(timer);
    if (err && !err.rawApiResponse) {
      err.rawApiResponse = err.message || String(err);
    }
    throw err;
  }
}

function getStreamUrlCacheKey(batchId, subjectId, lectureId) {
  return `${batchId || ""}::${subjectId || ""}::${lectureId || ""}`;
}

function warmBunnyProxyPlaylist(rawBunnyUrl) {
  if (!rawBunnyUrl || !isBunnyOrTestwaveUrl(rawBunnyUrl)) return;
  try {
    // Pre-warm primary cdn.lrntX.workers.dev edge connection
    fetch(buildBunnyWorkerUrl(rawBunnyUrl), {
      method: "GET",
      mode: "cors",
      credentials: "omit",
    }).catch(() => {});
  } catch {
    // ignore
  }
}

function resolveAndFetchStreamUrl(
  batchId,
  subjectId,
  lectureId,
  timeoutMs = 20000,
  forceRefresh = false,
) {
  const cacheKey = getStreamUrlCacheKey(batchId, subjectId, lectureId);
  if (!forceRefresh) {
    const cached = streamUrlCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < STREAM_URL_CACHE_TTL_MS) {
      return Promise.resolve(cached.data);
    }
    const existing = inFlightStreamUrlGets.get(cacheKey);
    if (existing) return existing;
  }

  const req = (async () => {
    const hexSub = await resolveSubjectHexId(batchId, subjectId);
    let data;
    try {
      data = await fetchStreamUrlPayload(batchId, hexSub, lectureId, timeoutMs);
    } catch (hexErr) {
      if (subjectId && subjectId !== hexSub) {
        data = await fetchStreamUrlPayload(batchId, subjectId, lectureId, timeoutMs);
      } else {
        throw hexErr;
      }
    }
    streamUrlCache.set(cacheKey, { ts: Date.now(), data });
    if (data?.rawStreamUrl && data?.isTestwaveOrBunny) {
      warmBunnyProxyPlaylist(data.rawStreamUrl);
    }
    return data;
  })().finally(() => {
    inFlightStreamUrlGets.delete(cacheKey);
  });

  inFlightStreamUrlGets.set(cacheKey, req);
  return req;
}

window.prefetchLectureStream = function (encodedBatchId, encodedLectureId, encodedSubjectId = "") {
  const batchId = safeDecodeURIComponent(encodedBatchId);
  const lectureId = safeDecodeURIComponent(encodedLectureId);
  if (!batchId || !lectureId) return;
  const subjectId = safeDecodeURIComponent(
    encodedSubjectId || state.contentPagination.subjectId || state.currentRoute?.params?.subjectId || "",
  );
  ensureHlsLoaded();
  resolveAndFetchStreamUrl(batchId, subjectId, lectureId, 20000, false).catch(() => {});
};

function advanceToNextPlaybackStep(token) {
  if (token !== state.mpdPlayToken || !state.activePlayback) return;
  const nextIdx = (state.activePlayback.stepIndex ?? 0) + 1;
  runPlaybackStep(nextIdx, token);
}

function getSavedPreferredQuality() {
  try {
    const raw = localStorage.getItem(PREFERRED_QUALITY_KEY);
    if (!raw || raw === "auto" || raw === "-1") return "auto";
    const num = parseInt(raw, 10);
    return Number.isFinite(num) && num > 0 ? num : "auto";
  } catch {
    return "auto";
  }
}

function savePreferredQuality(pref) {
  try {
    localStorage.setItem(
      PREFERRED_QUALITY_KEY,
      pref === "auto" || pref === -1 || pref === "-1" ? "auto" : String(pref),
    );
  } catch {
    // ignore storage errors
  }
}

function formatBitrateShort(bps) {
  if (!Number.isFinite(bps) || bps <= 0) return "";
  if (bps >= 1000000) return `${(bps / 1000000).toFixed(1)} Mbps`;
  return `${Math.round(bps / 1000)} kbps`;
}

function updateAutoQualityLabel(height) {
  if (!el.playerQualitySelect) return;
  const autoOpt = el.playerQualitySelect.querySelector('option[value="-1"]');
  if (!autoOpt) return;
  autoOpt.textContent = height && height > 0 ? `Auto (${height}p)` : "Auto";
}

function updateSingleSourceQualityLabel(suffix = "Original") {
  if (!el.playerQualitySelect) return;
  const h = el.mainVideoPlayer?.videoHeight || 0;
  const label = h > 0 ? `${h}p (${suffix})` : suffix === "Native" ? "Auto / Native" : "Auto";
  el.playerQualitySelect.innerHTML = `<option value="-1">${label}</option>`;
  el.playerQualitySelect.value = "-1";
}

function pickPreferredQualityEntry(entries, preferredHeight) {
  if (preferredHeight === "auto" || !Number.isFinite(preferredHeight) || !entries.length) {
    return null;
  }
  const exact = entries.find((e) => e.height === preferredHeight);
  if (exact) return exact;
  // Pick closest available resolution (preferring <= preferredHeight when close)
  let best = entries[0];
  let bestDiff = Math.abs((best.height || 0) - preferredHeight);
  for (const e of entries) {
    const diff = Math.abs((e.height || 0) - preferredHeight);
    if (diff < bestDiff) {
      best = e;
      bestDiff = diff;
    }
  }
  return best;
}

function renderQualitySelectOptions(entries, selectedValue = "-1") {
  if (!el.playerQualitySelect) return;
  el.playerQualitySelect.innerHTML = '<option value="-1">Auto</option>';
  entries.forEach((entry) => {
    const opt = document.createElement("option");
    opt.value = String(entry.value);
    opt.dataset.height = entry.height ? String(entry.height) : "";
    opt.textContent = entry.label;
    el.playerQualitySelect.appendChild(opt);
  });
  el.playerQualitySelect.value = String(selectedValue);
}

function buildHlsQualityEntries(levels) {
  if (!Array.isArray(levels) || levels.length === 0) return [];
  const raw = levels
    .map((lvl, idx) => ({
      idx,
      height: Number(lvl?.height || 0),
      bitrate: Number(lvl?.bitrate || 0),
    }))
    .filter((lvl) => lvl.height > 0 || lvl.bitrate > 0);

  if (raw.length === 0) return [];

  raw.sort((a, b) => b.height - a.height || b.bitrate - a.bitrate);

  const heightCounts = new Map();
  raw.forEach((r) => {
    if (r.height > 0) {
      heightCounts.set(r.height, (heightCounts.get(r.height) || 0) + 1);
    }
  });

  return raw.map((r) => {
    const br = formatBitrateShort(r.bitrate);
    let label = "";
    if (r.height > 0) {
      label = (heightCounts.get(r.height) || 0) > 1 && br ? `${r.height}p (${br})` : `${r.height}p`;
    } else {
      label = br || `Level ${r.idx + 1}`;
    }
    return { value: r.idx, height: r.height, bitrate: r.bitrate, label };
  });
}

function playHlsStep(
  hlsUrl,
  copyUrl,
  token,
  useProxy = true,
  proxyIndex = pickInitialProxyIndex(),
  triedCount = 1,
  resumeTime = -1,
  longFragTimeout = false,
) {
  if (token !== state.mpdPlayToken) return;
  if (!window.Hls || !window.Hls.isSupported() || !el.mainVideoPlayer) {
    advanceToNextPlaybackStep(token);
    return;
  }

  const bunnyWorkerIdx = !useProxy ? getBunnyWorkerIndexFromUrl(hlsUrl) : -1;
  const isBunnyWorker = bunnyWorkerIdx >= 0;
  const useProgressiveFetch = !useProxy && (isBunnyWorker || longFragTimeout) && typeof window.fetch === "function";
  let baseDirUrl = "";
  let bucketRootUrl = "";
  let queryString = "";
  try {
    const parsed = new URL(hlsUrl, window.location.href);
    queryString = parsed.search;
    baseDirUrl = `${parsed.origin}${parsed.pathname.slice(0, parsed.pathname.lastIndexOf("/") + 1)}`;
    bucketRootUrl = getBucketRootUrl(parsed.href) || baseDirUrl;
  } catch {
    // ignore URL parse error
  }

  let mediaRetries = 0;
  let stepExited = false;
  const manifestPolicy = {
    maxTimeToFirstByteMs: longFragTimeout ? 25000 : 7000,
    maxLoadTimeMs: longFragTimeout ? 30000 : 11000,
    timeoutRetry: { maxNumRetry: isBunnyWorker ? 1 : longFragTimeout ? 1 : 0, retryDelayMs: 600, maxRetryDelayMs: 2000 },
    errorRetry: { maxNumRetry: isBunnyWorker ? 1 : 0, retryDelayMs: 600, maxRetryDelayMs: 2000 },
  };
  const fragPolicy = {
    maxTimeToFirstByteMs: longFragTimeout ? 30000 : 7000,
    maxLoadTimeMs: longFragTimeout ? 60000 : 11000,
    timeoutRetry: { maxNumRetry: isBunnyWorker ? 1 : longFragTimeout ? 2 : 0, retryDelayMs: 800, maxRetryDelayMs: 2500 },
    errorRetry: { maxNumRetry: isBunnyWorker ? 1 : 0, retryDelayMs: 800, maxRetryDelayMs: 2500 },
  };

  const hlsConfig = {
    enableSoftwareAES: true,
    enableWorker: true,
    lowLatencyMode: false,
    capLevelToPlayerSize: false,
    autoStartLoad: true,
    startFragPrefetch: true,
    startPosition: resumeTime > 0 ? resumeTime : -1,
    progressive: useProgressiveFetch,
    maxBufferLength: 30,
    maxMaxBufferLength: longFragTimeout ? 600 : 120,
    maxBufferSize: longFragTimeout ? 120 * 1000 * 1000 : 60 * 1000 * 1000,
    manifestLoadPolicy: { default: manifestPolicy },
    playlistLoadPolicy: { default: manifestPolicy },
    keyLoadPolicy: { default: manifestPolicy },
    fragLoadPolicy: { default: fragPolicy },
  };

  if (useProgressiveFetch) {
    hlsConfig.fetchSetup = (context, initParams) => {
      const reqUrl = String(context?.url || "");
      return new Request(reqUrl, {
        ...initParams,
        credentials: "omit",
      });
    };
  } else {
    hlsConfig.xhrSetup = (xhr, rawUrl) => {
      xhr.withCredentials = false;
      const unwrapped = unwrapStreamProxyUrl(rawUrl, baseDirUrl);
      const isSignedCloudFrontQuery = /Signature=|Key-Pair-Id=|Policy=/i.test(queryString);
      let finalUpstream = unwrapped;
      if (unwrapped.includes("get-hls-key")) {
        finalUpstream = appendQueryToSegment(
          `${bucketRootUrl}hls/enc.key`,
          isSignedCloudFrontQuery ? queryString : "",
        );
      } else if (
        unwrapped.includes("enc.key") &&
        (!bucketRootUrl || !unwrapped.startsWith(bucketRootUrl))
      ) {
        finalUpstream = appendQueryToSegment(
          `${bucketRootUrl}hls/enc.key`,
          isSignedCloudFrontQuery ? queryString : "",
        );
      } else if (isSignedCloudFrontQuery) {
        finalUpstream = appendQueryToSegment(unwrapped, queryString);
      }
      const transportUrl = useProxy ? buildStreamProxyUrl(finalUpstream, proxyIndex) : finalUpstream;
      if (transportUrl !== rawUrl) {
        xhr.open("GET", transportUrl, true);
      }
    };
  }

  const hls = new window.Hls(hlsConfig);

  const syncSingleVideoResolution = () => {
    if (token !== state.mpdPlayToken) return;
    if (state.qualityMode?.type === "single") {
      updateSingleSourceQualityLabel("Original");
    }
  };

  const hideSpinnerOnceReady = () => {
    if (token !== state.mpdPlayToken) return;
    if (el.videoLoadingSpinner) el.videoLoadingSpinner.style.display = "none";
    showPlayerDownloadBtn(hlsUrl);
    syncSingleVideoResolution();
    if (el.mainVideoPlayer) {
      el.mainVideoPlayer.removeEventListener("loadeddata", hideSpinnerOnceReady);
      el.mainVideoPlayer.removeEventListener("canplay", hideSpinnerOnceReady);
      el.mainVideoPlayer.removeEventListener("playing", hideSpinnerOnceReady);
    }
  };

  const cleanupMediaListeners = () => {
    if (el.mainVideoPlayer) {
      el.mainVideoPlayer.removeEventListener("loadeddata", hideSpinnerOnceReady);
      el.mainVideoPlayer.removeEventListener("canplay", hideSpinnerOnceReady);
      el.mainVideoPlayer.removeEventListener("playing", hideSpinnerOnceReady);
      el.mainVideoPlayer.removeEventListener("loadedmetadata", syncSingleVideoResolution);
      el.mainVideoPlayer.removeEventListener("resize", syncSingleVideoResolution);
    }
  };

  state.hlsInstance = hls;
  state.qualityMode = { type: "single" };
  el.mainVideoPlayer.style.display = "block";
  el.mainVideoPlayer.addEventListener("loadeddata", hideSpinnerOnceReady);
  el.mainVideoPlayer.addEventListener("canplay", hideSpinnerOnceReady);
  el.mainVideoPlayer.addEventListener("playing", hideSpinnerOnceReady);
  el.mainVideoPlayer.addEventListener("loadedmetadata", syncSingleVideoResolution);
  el.mainVideoPlayer.addEventListener("resize", syncSingleVideoResolution);
  hls.attachMedia(el.mainVideoPlayer);
  hls.loadSource(useProxy ? buildStreamProxyUrl(hlsUrl, proxyIndex) : hlsUrl);

  hls.on(window.Hls.Events.MANIFEST_PARSED, (_event, data) => {
    if (token !== state.mpdPlayToken) return;
    if (useProxy) {
      state.streamProxyIndex = proxyIndex;
      state.proxyVerified = true;
    } else if (isBunnyWorker) {
      state.bunnyWorkerIndex = bunnyWorkerIdx;
    }

    const entries = buildHlsQualityEntries(data.levels || []);
    const cfVariantMatch = hlsUrl.match(/\/hls\/(\d{3,4})\/main\.m3u8/i);

    if (entries.length > 1) {
      state.qualityMode = { type: "hls", entries };
      const pref = getSavedPreferredQuality();
      const matched = pickPreferredQualityEntry(entries, pref);
      renderQualitySelectOptions(entries, matched ? matched.value : "-1");
      if (matched) {
        hls.startLevel = matched.value;
        hls.autoLevelCapping = -1;
        hls.currentLevel = matched.value;
      }
    } else if (cfVariantMatch && bucketRootUrl) {
      const currentHeight = parseInt(cfVariantMatch[1], 10);
      const renditionHeights = Array.from(new Set([720, 480, 360, 240, currentHeight])).sort(
        (a, b) => b - a,
      );
      const cfEntries = renditionHeights.map((h) => ({
        value: `cf:${h}`,
        height: h,
        label: `${h}p`,
        url: `${bucketRootUrl}hls/${h}/main.m3u8${queryString}`,
      }));
      state.qualityMode = {
        type: "hls-cloudfront-rendition",
        entries: cfEntries,
        useProxy,
        proxyIndex,
        copyUrl,
        longFragTimeout,
        masterUrl: `${bucketRootUrl}master.m3u8${queryString}`,
      };
      renderQualitySelectOptions(cfEntries, `cf:${currentHeight}`);
      updateAutoQualityLabel(currentHeight);
    } else if (entries.length === 1 && entries[0].height > 0) {
      state.qualityMode = { type: "single" };
      if (el.playerQualitySelect) {
        el.playerQualitySelect.innerHTML = `<option value="-1">${entries[0].height}p (Original)</option>`;
        el.playerQualitySelect.value = "-1";
      }
    } else {
      state.qualityMode = { type: "single" };
      updateSingleSourceQualityLabel("Original");
    }

    if (!hlsConfig.autoStartLoad) {
      hls.startLoad(resumeTime > 0 ? resumeTime : -1);
    }

    if (el.mainVideoPlayer) {
      el.mainVideoPlayer.playbackRate = state.currentSpeed || 1;
      el.mainVideoPlayer.play().catch(() => {});
    }
  });

  hls.on(window.Hls.Events.LEVEL_SWITCHED, (_event, data) => {
    if (token !== state.mpdPlayToken) return;
    const lvl = hls.levels?.[data?.level];
    if (lvl?.height && state.qualityMode?.type === "hls") {
      updateAutoQualityLabel(lvl.height);
    }
  });

  hls.on(window.Hls.Events.FRAG_BUFFERED, () => {
    if (token !== state.mpdPlayToken) return;
    hideSpinnerOnceReady();
    if (el.mainVideoPlayer && el.mainVideoPlayer.paused) {
      el.mainVideoPlayer.play().catch(() => {});
    }
  });

  const switchToNextProxy = (httpCode = 0) => {
    stepExited = true;
    hidePlayerDownloadBtn();
    cleanupMediaListeners();
    if (httpCode === 0 || httpCode === 429 || httpCode >= 500) {
      markStreamProxyCooldown(proxyIndex, httpCode === 429 ? 90000 : 30000);
    }
    const nextIdx = getNextHealthyProxyIndex(proxyIndex);
    const savedPos =
      el.mainVideoPlayer && Number.isFinite(el.mainVideoPlayer.currentTime)
        ? el.mainVideoPlayer.currentTime
        : -1;
    console.warn(
      `HLS proxy ${STREAM_PROXY_HOSTS[proxyIndex]} failed (${httpCode || "network"}), switching to ${STREAM_PROXY_HOSTS[nextIdx]}`,
    );
    state.streamProxyIndex = nextIdx;
    try {
      hls.destroy();
    } catch {
      // ignore
    }
    if (state.hlsInstance === hls) state.hlsInstance = null;
    playHlsStep(hlsUrl, copyUrl, token, true, nextIdx, triedCount + 1, savedPos, longFragTimeout);
  };

  const switchToNextBunnyWorker = (httpCode = 0) => {
    stepExited = true;
    hidePlayerDownloadBtn();
    cleanupMediaListeners();
    if (httpCode === 0 || httpCode === 403 || httpCode === 429 || httpCode >= 500) {
      markBunnyWorkerCooldown(bunnyWorkerIdx, httpCode === 429 ? 90000 : 30000);
    }
    const nextIdx = getNextHealthyBunnyWorkerIndex(bunnyWorkerIdx);
    const savedPos =
      el.mainVideoPlayer && Number.isFinite(el.mainVideoPlayer.currentTime)
        ? el.mainVideoPlayer.currentTime
        : -1;
    let rawTarget = copyUrl || "";
    try {
      const parsed = new URL(hlsUrl);
      rawTarget = parsed.searchParams.get("dnurl") || parsed.searchParams.get("url") || rawTarget;
    } catch {
      // keep copyUrl
    }
    const nextUrl = buildBunnyWorkerUrl(rawTarget, nextIdx);
    console.warn(
      `Bunny worker ${BUNNY_CDN_WORKERS[bunnyWorkerIdx]} failed (${httpCode || "network"}), falling back to ${BUNNY_CDN_WORKERS[nextIdx]}`,
    );
    state.bunnyWorkerIndex = nextIdx;
    if (state.activePlayback) {
      state.activePlayback.streamUrl = nextUrl;
      state.activePlayback.copyUrl = nextUrl;
    }
    try {
      hls.destroy();
    } catch {
      // ignore
    }
    if (state.hlsInstance === hls) state.hlsInstance = null;
    playHlsStep(nextUrl, nextUrl, token, false, proxyIndex, triedCount + 1, savedPos, longFragTimeout);
  };

  hls.on(window.Hls.Events.ERROR, (_event, data) => {
    if (token !== state.mpdPlayToken || stepExited) return;

    const isNetworkErr = data.type === window.Hls.ErrorTypes.NETWORK_ERROR;
    const httpCode = data?.response?.code;
    const isCriticalLoadError =
      isNetworkErr &&
      (data.details === window.Hls.ErrorDetails.MANIFEST_LOAD_ERROR ||
        data.details === window.Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT ||
        data.details === window.Hls.ErrorDetails.LEVEL_LOAD_ERROR ||
        data.details === window.Hls.ErrorDetails.LEVEL_LOAD_TIMEOUT ||
        data.details === window.Hls.ErrorDetails.KEY_LOAD_ERROR ||
        data.details === window.Hls.ErrorDetails.KEY_LOAD_TIMEOUT);

    if (data.fatal || isCriticalLoadError) {
      console.warn("HLS playback error:", data.type, data.details, httpCode || "", data.url || "");
      if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
        mediaRetries += 1;
        if (mediaRetries === 2) {
          hls.swapAudioCodec();
        }
        hls.recoverMediaError();
        return;
      }

      if (useProxy && triedCount < STREAM_PROXY_HOSTS.length) {
        switchToNextProxy(httpCode);
        return;
      }

      if (isBunnyWorker && triedCount < BUNNY_CDN_WORKERS.length) {
        switchToNextBunnyWorker(httpCode);
        return;
      }

      stepExited = true;
      cleanupMediaListeners();
      try {
        hls.destroy();
      } catch {
        // ignore
      }
      if (state.hlsInstance === hls) state.hlsInstance = null;
      advanceToNextPlaybackStep(token);
    }
  });
}

async function playShakaStep(
  rawMpdUrl,
  token,
  useProxy = true,
  proxyIndex = pickInitialProxyIndex(),
  triedCount = 1,
) {
  if (token !== state.mpdPlayToken) return;

  let queryString = "";
  let baseDirUrl = "";
  let bucketRootUrl = "";
  try {
    const parsed = new URL(rawMpdUrl);
    queryString = parsed.search;
    baseDirUrl = `${parsed.origin}${parsed.pathname.slice(0, parsed.pathname.lastIndexOf("/") + 1)}`;
    bucketRootUrl = getBucketRootUrl(rawMpdUrl) || baseDirUrl;
  } catch {
    advanceToNextPlaybackStep(token);
    return;
  }

  const loaded = await ensureShakaLoaded();
  if (token !== state.mpdPlayToken) return;
  if (!loaded || !window.shaka || !window.shaka.Player || !el.mainVideoPlayer) {
    advanceToNextPlaybackStep(token);
    return;
  }

  try {
    if (window.shaka.polyfill) {
      window.shaka.polyfill.installAll();
    }
    const player = new window.shaka.Player();
    state.shakaInstance = player;
    await player.attach(el.mainVideoPlayer);
    if (token !== state.mpdPlayToken) {
      await player.destroy().catch(() => {});
      return;
    }

    player.configure({
      manifest: { retryParameters: { timeout: 8000, maxAttempts: 1 } },
      streaming: { retryParameters: { timeout: 8000, maxAttempts: 1 } },
    });

    player.getNetworkingEngine().registerRequestFilter((_type, request) => {
      request.uris = request.uris.map((rawU) => {
        const unwrapped = unwrapStreamProxyUrl(rawU, baseDirUrl);
        let modified = unwrapped;
        if (unwrapped.includes("get-hls-key")) {
          modified = appendQueryToSegment(`${bucketRootUrl}hls/enc.key`, queryString);
        } else if (
          unwrapped.includes("enc.key") &&
          (!bucketRootUrl || !unwrapped.startsWith(bucketRootUrl))
        ) {
          modified = appendQueryToSegment(`${bucketRootUrl}hls/enc.key`, queryString);
        } else if (queryString) {
          modified = appendQueryToSegment(unwrapped, queryString);
        }
        return useProxy ? buildStreamProxyUrl(modified, proxyIndex) : modified;
      });
    });

    el.mainVideoPlayer.style.display = "block";
    const entryUrl = useProxy ? buildStreamProxyUrl(rawMpdUrl, proxyIndex) : rawMpdUrl;
    await player.load(entryUrl, null, "application/dash+xml");
    if (token !== state.mpdPlayToken) return;

    if (useProxy) {
      state.streamProxyIndex = proxyIndex;
      state.proxyVerified = true;
    }
    if (el.videoLoadingSpinner) el.videoLoadingSpinner.style.display = "none";
    const seenHeights = new Set();
    const shakaEntries = [];
    player
      .getVariantTracks()
      .filter((t) => t.height)
      .sort((a, b) => b.height - a.height || b.bandwidth - a.bandwidth)
      .forEach((t) => {
        if (seenHeights.has(t.height)) return;
        seenHeights.add(t.height);
        shakaEntries.push({
          value: t.height,
          height: t.height,
          label: `${t.height}p`,
        });
      });

    if (shakaEntries.length > 1) {
      state.qualityMode = { type: "shaka", entries: shakaEntries };
      const pref = getSavedPreferredQuality();
      const matched = pickPreferredQualityEntry(shakaEntries, pref);
      renderQualitySelectOptions(shakaEntries, matched ? matched.value : "-1");
      if (matched) {
        const candidates = player
          .getVariantTracks()
          .filter((t) => t.height === matched.height)
          .sort((a, b) => b.bandwidth - a.bandwidth);
        if (candidates[0]) {
          player.configure({ abr: { enabled: false } });
          player.selectVariantTrack(candidates[0], true);
        }
      }
      const syncActiveShakaTrack = () => {
        if (token !== state.mpdPlayToken) return;
        const active = player.getVariantTracks().find((t) => t.active && t.height);
        if (active?.height) updateAutoQualityLabel(active.height);
      };
      syncActiveShakaTrack();
      player.addEventListener("adaptation", syncActiveShakaTrack);
    } else if (shakaEntries.length === 1) {
      state.qualityMode = { type: "single" };
      if (el.playerQualitySelect) {
        el.playerQualitySelect.innerHTML = `<option value="-1">${shakaEntries[0].height}p (Original)</option>`;
        el.playerQualitySelect.value = "-1";
      }
    } else {
      state.qualityMode = { type: "single" };
      updateSingleSourceQualityLabel("Original");
    }

    showPlayerDownloadBtn(rawMpdUrl);
    el.mainVideoPlayer.playbackRate = state.currentSpeed || 1;
    el.mainVideoPlayer.play().catch(() => {});
  } catch (shakaErr) {
    console.warn(
      `Shaka ${useProxy ? STREAM_PROXY_HOSTS[proxyIndex] : "direct"} failed:`,
      shakaErr,
    );
    if (token !== state.mpdPlayToken) return;
    if (state.shakaInstance) {
      try {
        await state.shakaInstance.destroy();
      } catch {
        // ignore
      }
      state.shakaInstance = null;
    }

    const shakaHttpStatus = shakaErr?.data?.[1];
    if (useProxy && triedCount < STREAM_PROXY_HOSTS.length) {
      if (shakaHttpStatus === 0 || shakaHttpStatus === 429 || shakaHttpStatus >= 500) {
        markStreamProxyCooldown(proxyIndex, shakaHttpStatus === 429 ? 90000 : 30000);
      }
      const nextIdx = getNextHealthyProxyIndex(proxyIndex);
      state.streamProxyIndex = nextIdx;
      await playShakaStep(rawMpdUrl, token, true, nextIdx, triedCount + 1);
      return;
    }

    advanceToNextPlaybackStep(token);
  }
}

async function playDashJsStep(rawMpdUrl, token, proxyIndex = pickInitialProxyIndex()) {
  if (token !== state.mpdPlayToken) return;

  let queryString = "";
  let baseDirUrl = "";
  let bucketRootUrl = "";
  try {
    const parsed = new URL(rawMpdUrl);
    queryString = parsed.search;
    baseDirUrl = `${parsed.origin}${parsed.pathname.slice(0, parsed.pathname.lastIndexOf("/") + 1)}`;
    bucketRootUrl = getBucketRootUrl(rawMpdUrl) || baseDirUrl;
  } catch {
    advanceToNextPlaybackStep(token);
    return;
  }

  const loaded = await ensureDashJsLoaded();
  if (token !== state.mpdPlayToken) return;
  if (!loaded || !window.dashjs || !window.dashjs.MediaPlayer || !el.mainVideoPlayer) {
    advanceToNextPlaybackStep(token);
    return;
  }

  let settled = false;
  let safetyTimer = null;
  const failStep = () => {
    if (settled || token !== state.mpdPlayToken) return;
    settled = true;
    if (safetyTimer) clearTimeout(safetyTimer);
    if (state.dashInstance) {
      try {
        state.dashInstance.reset();
      } catch {
        // ignore
      }
      state.dashInstance = null;
    }
    advanceToNextPlaybackStep(token);
  };

  try {
    const player = window.dashjs.MediaPlayer().create();
    state.dashInstance = player;

    player.extend(
      "RequestModifier",
      () => ({
        modifyRequestURL(rawU) {
          const unwrapped = unwrapStreamProxyUrl(rawU, baseDirUrl);
          let modified = unwrapped;
          if (unwrapped.includes("get-hls-key")) {
            modified = appendQueryToSegment(`${bucketRootUrl}hls/enc.key`, queryString);
          } else if (queryString) {
            modified = appendQueryToSegment(unwrapped, queryString);
          }
          return buildStreamProxyUrl(modified, proxyIndex);
        },
      }),
      true,
    );

    const ev = window.dashjs.MediaPlayer.events;
    player.on(ev.STREAM_INITIALIZED, () => {
      if (settled || token !== state.mpdPlayToken) return;
      settled = true;
      if (safetyTimer) clearTimeout(safetyTimer);
      state.streamProxyIndex = proxyIndex;
      state.proxyVerified = true;
      if (el.videoLoadingSpinner) el.videoLoadingSpinner.style.display = "none";

      const bitrates = typeof player.getBitrateInfoListFor === "function"
        ? player.getBitrateInfoListFor("video") || []
        : [];
      const dashEntries = bitrates
        .map((info) => ({
          value: info.qualityIndex,
          height: Number(info.height || 0),
          bitrate: Number(info.bitrate || 0),
          label: info.height
            ? `${info.height}p`
            : formatBitrateShort(info.bitrate) || `Quality ${info.qualityIndex + 1}`,
        }))
        .sort((a, b) => b.height - a.height || b.bitrate - a.bitrate);

      if (dashEntries.length > 1) {
        state.qualityMode = { type: "dash", entries: dashEntries };
        const pref = getSavedPreferredQuality();
        const matched = pickPreferredQualityEntry(dashEntries, pref);
        renderQualitySelectOptions(dashEntries, matched ? matched.value : "-1");
        if (matched) {
          player.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: false } } } });
          player.setQualityFor("video", matched.value);
        }
      } else {
        state.qualityMode = { type: "single" };
        updateSingleSourceQualityLabel("Original");
      }

      showPlayerDownloadBtn(rawMpdUrl);
      el.mainVideoPlayer.playbackRate = state.currentSpeed || 1;
      el.mainVideoPlayer.play().catch(() => {});
    });
    player.on(ev.QUALITY_CHANGE_RENDERED, (e) => {
      if (token !== state.mpdPlayToken || e?.mediaType !== "video") return;
      const list = typeof player.getBitrateInfoListFor === "function"
        ? player.getBitrateInfoListFor("video") || []
        : [];
      const active = list[e.newQuality];
      if (active?.height && state.qualityMode?.type === "dash") {
        updateAutoQualityLabel(active.height);
      }
    });
    player.on(ev.ERROR, () => failStep());

    el.mainVideoPlayer.style.display = "block";
    safetyTimer = setTimeout(failStep, 9000);
    player.initialize(el.mainVideoPlayer, buildStreamProxyUrl(rawMpdUrl, proxyIndex), true);
  } catch {
    failStep();
  }
}

function playNativeDirectStep(streamUrl, token, timeoutMs = 6500) {
  if (token !== state.mpdPlayToken || !el.mainVideoPlayer) {
    advanceToNextPlaybackStep(token);
    return;
  }

  let settled = false;
  const finish = (ok) => {
    if (settled || token !== state.mpdPlayToken) return;
    settled = true;
    if (state.nativeFallbackTimer) {
      clearTimeout(state.nativeFallbackTimer);
      state.nativeFallbackTimer = null;
    }
    el.mainVideoPlayer.removeEventListener("loadedmetadata", onReady);
    el.mainVideoPlayer.removeEventListener("canplay", onReady);
    el.mainVideoPlayer.removeEventListener("error", onError);
    if (ok) {
      state.qualityMode = { type: "single" };
      if (el.videoLoadingSpinner) el.videoLoadingSpinner.style.display = "none";
      showPlayerDownloadBtn(streamUrl);
      updateSingleSourceQualityLabel("Native");
      el.mainVideoPlayer.playbackRate = state.currentSpeed || 1;
      el.mainVideoPlayer.play().catch(() => {});
    } else {
      advanceToNextPlaybackStep(token);
    }
  };
  const onReady = () => finish(true);
  const onError = () => finish(false);

  el.mainVideoPlayer.style.display = "block";
  el.mainVideoPlayer.addEventListener("loadedmetadata", onReady, { once: true });
  el.mainVideoPlayer.addEventListener("canplay", onReady, { once: true });
  el.mainVideoPlayer.addEventListener("error", onError, { once: true });
  state.nativeFallbackTimer = setTimeout(() => finish(false), timeoutMs);
  el.mainVideoPlayer.src = streamUrl;
}

async function runPlaybackStep(stepIndex = 0, expectedToken = null) {
  const playback = state.activePlayback;
  if (!playback) return;

  const steps = playback.steps || [];
  if (stepIndex >= steps.length) {
    if (expectedToken !== null && expectedToken !== state.mpdPlayToken) return;
    if (el.videoLoadingSpinner) el.videoLoadingSpinner.style.display = "none";
    const apiErrText = playback.lastApiError || "";
    showUnplayableOverlay(
      playback.copyUrl || playback.streamUrl || "",
      "All fallback players and stream proxies failed in this browser. You can retry or copy the URL for VLC / MX Player / 1DM.",
      apiErrText,
    );
    return;
  }

  const token = ++state.mpdPlayToken;
  playback.stepIndex = stepIndex;
  const step = steps[stepIndex];
  playback.currentStepEngine = step.engine;
  if (step.url) {
    playback.streamUrl = step.url;
    playback.copyUrl = step.copyUrl || step.url;
  } else if (step.copyUrl) {
    playback.streamUrl = step.copyUrl;
  }

  hideUnplayableOverlay();
  hidePlayerDownloadBtn();
  if (el.playerQualityContainer) el.playerQualityContainer.style.display = "inline-flex";
  if (el.playerSpeedContainer) el.playerSpeedContainer.style.display = "inline-flex";
  if (el.videoLoadingSpinner) el.videoLoadingSpinner.style.display = "grid";

  await destroyActivePlayers();
  if (token !== state.mpdPlayToken) return;

  if (step.engine === "stream-url-api") {
    try {
      const resolved = playback.streamPrefetchPromise
        ? await playback.streamPrefetchPromise
        : await resolveAndFetchStreamUrl(step.batchId, step.subjectId, step.lectureId, 20000, false);
      if (token !== state.mpdPlayToken) return;

      const resolvedTitle = String(resolved.details?.title || "").trim();
      if (
        resolvedTitle &&
        !/^physics wallah lecture$/i.test(resolvedTitle) &&
        (!playback.title || /^lecture(\s+video)?$/i.test(playback.title.trim()))
      ) {
        playback.title = resolvedTitle;
        if (el.videoModalTitle) {
          el.videoModalTitle.textContent = resolvedTitle;
        }
      }

      const injected = [];
      // Play the raw upstream CDN URL (Bunny/Testwave via cdn.lrnt1-5.workers.dev, or CloudFront/HLS/DASH)
      if (resolved.rawStreamUrl) {
        if (
          resolved.isTestwaveOrBunny ||
          isBunnyOrTestwaveUrl(resolved.rawStreamUrl)
        ) {
          injected.push(...buildBunnyPlaybackSteps(resolved.rawStreamUrl));
        } else {
          injected.push(...buildPlaybackSteps([{ url: resolved.rawStreamUrl }]));
        }
      }
      const uniqueInjected = injected.filter(
        (inj) => !steps.some((existing) => existing.engine === inj.engine && existing.url === inj.url),
      );
      if (uniqueInjected.length > 0) {
        steps.splice(stepIndex + 1, 0, ...uniqueInjected);
      }
    } catch (err) {
      console.warn("/url1/stream-url lookup failed:", err);
      if (token !== state.mpdPlayToken) return;
      playback.lastApiError = err?.rawApiResponse || err?.message || String(err);
    }
    advanceToNextPlaybackStep(token);
    return;
  }

  if (step.engine === "hls-proxy" || step.engine === "hls-direct") {
    const hlsLoaded = await ensureHlsLoaded();
    if (token !== state.mpdPlayToken) return;
    if (!hlsLoaded || !window.Hls || !window.Hls.isSupported()) {
      advanceToNextPlaybackStep(token);
      return;
    }
    playHlsStep(
      step.url,
      step.copyUrl || step.url,
      token,
      step.engine === "hls-proxy",
      pickInitialProxyIndex(),
      1,
      -1,
      Boolean(step.longFragTimeout),
    );
  } else if (step.engine === "shaka-proxy" || step.engine === "shaka-direct") {
    await playShakaStep(
      step.url,
      token,
      step.engine === "shaka-proxy",
      pickInitialProxyIndex(),
      1,
    );
  } else if (step.engine === "dashjs-proxy") {
    await playDashJsStep(step.url, token, pickInitialProxyIndex());
  } else if (step.engine === "native-direct") {
    playNativeDirectStep(step.url, token, step.longFragTimeout ? 25000 : 6500);
  } else {
    advanceToNextPlaybackStep(token);
  }
}

if (el.copyUnplayableUrlBtn) {
  el.copyUnplayableUrlBtn.addEventListener("click", async () => {
    const url = el.unplayableUrlInput?.value || state.activePlayback?.streamUrl || "";
    const ok = await copyTextToClipboard(url);
    el.copyUnplayableUrlBtn.textContent = ok ? "Copied!" : "Select & Copy";
    if (!ok && el.unplayableUrlInput) {
      el.unplayableUrlInput.focus();
      el.unplayableUrlInput.select();
    }
    setTimeout(() => {
      if (el.copyUnplayableUrlBtn) el.copyUnplayableUrlBtn.textContent = "Copy URL";
    }, 2000);
  });
}

if (el.retryUnplayableBtn) {
  el.retryUnplayableBtn.addEventListener("click", () => {
    if (!state.activePlayback) return;
    state.proxyCooldownUntil = new Array(STREAM_PROXY_HOSTS.length).fill(0);
    state.proxyVerified = false;
    state.bunnyWorkerCooldownUntil = new Array(BUNNY_CDN_WORKERS.length).fill(0);
    state.bunnyWorkerIndex = 0;
    state.activePlayback.lastApiError = "";
    const { batchId, subjectId, lectureId } = state.activePlayback;
    if (batchId && lectureId) {
      streamUrlCache.delete(getStreamUrlCacheKey(batchId, subjectId, lectureId));
      state.activePlayback.streamPrefetchPromise = resolveAndFetchStreamUrl(
        batchId,
        subjectId,
        lectureId,
        20000,
        true,
      );
      state.activePlayback.streamPrefetchPromise.catch(() => {});
    } else {
      state.activePlayback.streamPrefetchPromise = null;
    }
    runPlaybackStep(0);
  });
}

if (el.playerCopyUrlBtn) {
  el.playerCopyUrlBtn.addEventListener("click", async () => {
    const rawCandidate = state.activePlayback?.copyUrl || state.activePlayback?.streamUrl || "";
    const url = toPlayableWorkerCopyUrl(rawCandidate);
    const ok = await copyTextToClipboard(url);
    if (el.playerCopyUrlLabel) {
      el.playerCopyUrlLabel.textContent = ok ? "Copied!" : "Copy failed";
      setTimeout(() => {
        if (el.playerCopyUrlLabel) el.playerCopyUrlLabel.textContent = "Copy URL";
      }, 2000);
    }
  });
}

window.playVideoDirect = async function (
  encodedBatchId,
  encodedLectureId,
  encodedTitle,
  encodedVideoDetailsId = "",
  encodedDuration = "",
  encodedFallbackUrl = "",
  encodedSubjectId = "",
) {
  const batchId = safeDecodeURIComponent(encodedBatchId);
  const lectureId = safeDecodeURIComponent(encodedLectureId);
  const _videoDetailsId = safeDecodeURIComponent(encodedVideoDetailsId || "");
  const title = safeDecodeURIComponent(encodedTitle);
  const duration = safeDecodeURIComponent(encodedDuration || "");
  const fallbackUrl = safeDecodeURIComponent(encodedFallbackUrl || "");
  const subjectId = safeDecodeURIComponent(
    encodedSubjectId || state.contentPagination.subjectId || state.currentRoute?.params?.subjectId || "",
  );

  hideUnplayableOverlay();
  el.videoModalTitle.textContent = title;
  el.videoModal.style.display = "flex";
  el.videoLoadingSpinner.style.display = "grid";

  if (el.mainVideoPlayer) el.mainVideoPlayer.style.display = "none";
  hidePlayerDownloadBtn();
  if (el.playerCopyUrlBtn) el.playerCopyUrlBtn.style.display = "none";

  if (el.playerDurationText) {
    el.playerDurationText.textContent = duration ? `Duration: ${duration}` : "";
  }

  // Preload hls.js immediately
  ensureHlsLoaded();

  const item = state.contentPagination.items.find(
    (i) =>
      (i._id || i.id) === lectureId ||
      (i.videoDetails?._id || i.videoDetails?.id) === _videoDetailsId,
  );
  const metadataFallbackUrl = normalizeStreamUrl(
    fallbackUrl || item?.url || item?.videoDetails?.videoUrl || "",
  );

  const steps = [];
  let initialCopyUrl = metadataFallbackUrl || "";

  // Kick off /url1/stream-url lookup immediately (uses cache / in-flight hover prefetch if already started)
  let streamPrefetchPromise = null;
  if (batchId && lectureId) {
    streamPrefetchPromise = resolveAndFetchStreamUrl(batchId, subjectId, lectureId, 20000, false);
    streamPrefetchPromise.catch(() => {});
  }

  if (batchId && lectureId) {
    if (metadataFallbackUrl && isBunnyOrTestwaveUrl(metadataFallbackUrl)) {
      // Instant playback if item metadata already contains a raw Bunny CDN URL
      steps.push(...buildPlaybackSteps([{ url: metadataFallbackUrl }]));
    }

    // Direct apipw /url1/stream-url -> cdn.lrnt1-5.workers.dev or direct CDN resolution
    steps.push({
      engine: "stream-url-api",
      batchId,
      subjectId,
      lectureId,
      url: "",
      copyUrl: initialCopyUrl,
    });

    if (
      metadataFallbackUrl &&
      !isBunnyOrTestwaveUrl(metadataFallbackUrl)
    ) {
      steps.push(...buildPlaybackSteps([{ url: metadataFallbackUrl }]));
    }
  } else if (metadataFallbackUrl) {
    steps.push(...buildPlaybackSteps([{ url: metadataFallbackUrl }]));
  }

  if (steps.length === 0) {
    el.videoLoadingSpinner.style.display = "none";
    if (el.playerDurationText) {
      el.playerDurationText.innerHTML = `<span style="color:#ef4444;">Stream URL not available for this lecture.</span>`;
    }
    return;
  }

  state.activePlayback = {
    batchId,
    subjectId,
    lectureId,
    title,
    duration,
    copyUrl: initialCopyUrl,
    streamUrl: initialCopyUrl,
    streamPrefetchPromise,
    lastApiError: "",
    steps,
    stepIndex: 0,
    currentStepEngine: "",
  };

  if (el.playerCopyUrlBtn) {
    el.playerCopyUrlBtn.style.display = "inline-flex";
    if (el.playerCopyUrlLabel) el.playerCopyUrlLabel.textContent = "Copy URL";
  }

  runPlaybackStep(0);
};

// Quality change event (supports HLS multi-level, CloudFront renditions, Shaka, Dash.js)
if (el.playerQualitySelect) {
  el.playerQualitySelect.addEventListener("change", (e) => {
    const rawVal = String(e.target.value || "-1");
    const selectedOpt = e.target.selectedOptions?.[0];
    const selectedHeight = parseInt(selectedOpt?.dataset?.height || "", 10);

    if (rawVal === "-1") {
      savePreferredQuality("auto");
    } else if (Number.isFinite(selectedHeight) && selectedHeight > 0) {
      savePreferredQuality(selectedHeight);
    }

    const mode = state.qualityMode || { type: "single" };

    if (mode.type === "hls-cloudfront-rendition") {
      const targetUrl =
        rawVal === "-1"
          ? mode.masterUrl
          : mode.entries?.find((entry) => String(entry.value) === rawVal)?.url;
      if (targetUrl) {
        const resumePos =
          el.mainVideoPlayer && Number.isFinite(el.mainVideoPlayer.currentTime)
            ? el.mainVideoPlayer.currentTime
            : -1;
        const token = ++state.mpdPlayToken;
        if (el.videoLoadingSpinner) el.videoLoadingSpinner.style.display = "grid";
        destroyActivePlayers().then(() => {
          if (token !== state.mpdPlayToken) return;
          playHlsStep(
            targetUrl,
            mode.copyUrl || targetUrl,
            token,
            Boolean(mode.useProxy),
            mode.proxyIndex ?? pickInitialProxyIndex(),
            1,
            resumePos,
            Boolean(mode.longFragTimeout),
          );
        });
      }
      return;
    }

    const val = parseInt(rawVal, 10);
    if (state.hlsInstance) {
      if (val === -1) {
        state.hlsInstance.autoLevelCapping = -1;
        state.hlsInstance.currentLevel = -1;
        state.hlsInstance.loadLevel = -1;
      } else {
        state.hlsInstance.autoLevelCapping = -1;
        state.hlsInstance.currentLevel = val;
      }
    } else if (state.shakaInstance) {
      if (val === -1) {
        state.shakaInstance.configure({ abr: { enabled: true } });
      } else {
        const candidates = state.shakaInstance
          .getVariantTracks()
          .filter((t) => t.height === val)
          .sort((a, b) => b.bandwidth - a.bandwidth);
        if (candidates[0]) {
          state.shakaInstance.configure({ abr: { enabled: false } });
          state.shakaInstance.selectVariantTrack(candidates[0], true);
        }
      }
    } else if (state.dashInstance) {
      if (val === -1) {
        state.dashInstance.updateSettings({
          streaming: { abr: { autoSwitchBitrate: { video: true } } },
        });
      } else {
        state.dashInstance.updateSettings({
          streaming: { abr: { autoSwitchBitrate: { video: false } } },
        });
        state.dashInstance.setQualityFor("video", val);
      }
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
  state.mpdPlayToken += 1;
  el.videoModal.style.display = "none";
  hideUnplayableOverlay();
  hidePlayerDownloadBtn();
  destroyActivePlayers();
  if (el.mainVideoPlayer) {
    el.mainVideoPlayer.style.display = "none";
  }
  state.activePlayback = null;
});

el.videoModal.addEventListener("click", (e) => {
  if (e.target === el.videoModal) {
    el.closeVideoBtn.click();
  }
});

// PDF Dialog Logic
window.openPdfDialog = function (encodedTitle, encodedUrl) {
  const title = safeDecodeURIComponent(encodedTitle);
  const url = safeDecodeURIComponent(encodedUrl);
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

function toDirectStaticPwUrl(url) {
  if (!url) return "";
  return String(url).replace(
    /^https?:\/\/cors\.testfile\.eu\.org\/static\.pw\.live/i,
    "https://static.pw.live",
  );
}

el.seePdfBtn.addEventListener("click", () => {
  if (!state.activePdf?.url) return;
  const openUrl = toDirectStaticPwUrl(state.activePdf.url);
  window.open(openUrl, "_blank", "noopener,noreferrer");
  el.pdfModal.style.display = "none";
});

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

el.pdfModal.addEventListener("click", (e) => {
  if (e.target === el.pdfModal) {
    el.pdfModal.style.display = "none";
    state.activePdf = null;
  }
});

// Search events (debounced for fast typing across thousands of batches)
let searchDebounceTimer = null;
el.searchInput.addEventListener("input", () => {
  const hasQuery = Boolean((el.searchInput.value || "").trim());
  el.searchClearBtn.style.display = hasQuery ? "block" : "none";
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => applyBatchFilter(true), 75);
});
el.searchClearBtn.addEventListener("click", () => {
  clearTimeout(searchDebounceTimer);
  el.searchInput.value = "";
  applyBatchFilter(true);
});

// Theme Toggle
function initTheme() {
  const saved = localStorage.getItem("pw_static_theme") || "dark";
  if (saved === "light") {
    document.documentElement.setAttribute("data-theme", "light");
  }
}

function toggleAppTheme() {
  const isLight = document.documentElement.getAttribute("data-theme") === "light";
  if (isLight) {
    document.documentElement.removeAttribute("data-theme");
    localStorage.setItem("pw_static_theme", "dark");
  } else {
    document.documentElement.setAttribute("data-theme", "light");
    localStorage.setItem("pw_static_theme", "light");
  }
}

el.themeToggleBtn.addEventListener("click", toggleAppTheme);

// Route Dispatcher
function handleRoute() {
  state.routeToken += 1;
  const route = parseHash();
  state.currentRoute = route;
  window.scrollTo(0, 0);

  if (route.view === "batches") {
    renderBatchesView();
  } else if (route.view === "subjects") {
    renderSubjectsView(route.params.batchId);
  } else if (route.view === "topics") {
    renderTopicsView(route.params.batchId, route.params.subjectId);
  } else if (route.view === "topicContent") {
    renderTopicContentView(route.params.batchId, route.params.subjectId, route.params.topicId);
  } else if (route.view === "scheduleDetails") {
    renderScheduleDetailsView(
      route.params.batchId,
      route.params.subjectId,
      route.params.scheduleId,
      route.params.topicId,
    );
  } else {
    navigate("#/");
  }
}

// Init
initTheme();
window.addEventListener("hashchange", handleRoute);
handleRoute();
