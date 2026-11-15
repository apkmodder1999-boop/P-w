export const API_BASE = "https://apipw.cc.cd";
export const BATCHES_JSON_URL = "https://rarestudy.github.io/rarestudy/batches.json";

/**
 * Normalizes an API URL to match the current page protocol (e.g. upgrades http:// to https://
 * when running in browser on an HTTPS origin, preventing mixed content blocks).
 */
export function normalizeApiUrl(url: string): string {
  if (typeof window !== "undefined" && window.location.protocol === "https:") {
    if (url.startsWith("http://")) {
      return "https://" + url.slice(7);
    }
  }
  return url;
}

export type Batch = {
  _id: string;
  name: string;
  class?: string | undefined;
  byName?: string | undefined;
  startDate?: string | undefined;
  endDate?: string | undefined;
  language?: string | undefined;
  previewImage?: string | undefined;
  feeTotal?: number | undefined;
  type?: string | undefined;
  slug?: string | undefined;
  status?: string | undefined;
  price?: Record<string, unknown> | undefined;
};

export type Subject = {
  _id: string;
  subject: string;
  subjectName?: string;
  subjectId?: string;
  status?: string;
  isCopilotEnabled?: boolean;
  imageId?: { baseUrl?: string; key?: string };
  teacherIds?: ({ firstName?: string; lastName?: string } | string)[];
  lectureCount?: number;
  tagCount?: number;
};

export type Topic = {
  _id: string;
  name: string;
  slug?: string | undefined;
  videos?: number | undefined;
  notes?: number | undefined;
  exercises?: number | undefined;
  lectureVideos?: number | undefined;
  displayOrder?: number | undefined;
};

export type Attachment = {
  baseUrl?: string | undefined;
  key?: string | undefined;
  name?: string | undefined;
  url?: string | undefined;
  download_url?: string | undefined;
  fileUrl?: string | undefined;
  _id?: string | undefined;
};

export type ContentItem = {
  _id: string;
  id?: string | undefined;
  name?: string | undefined;
  image?: string | undefined;
  duration?: string | undefined;
  status?: string | undefined;
  types?: string[] | undefined;
  description?: string | undefined;
  videoUrl?: string | undefined;
  topic?: string | undefined;
  type?: string | undefined;
  slug?: string | undefined;
  url?: string | undefined;
  urlType?: string | undefined;
  date?: string | undefined;
  startTime?: string | undefined;
  endTime?: string | undefined;
  maxStartTime?: string | undefined;
  maxDuration?: number | undefined;
  totalQuestions?: number | undefined;
  totalMarks?: number | undefined;
  modeType?: string | undefined;
  template?: string | undefined;
  tag2?: string | undefined;
  difficultyLevel?: string | undefined;
  infoMessage?: string | undefined;
  toastImage?:
    | {
        mobile?: string | undefined;
        web?: string | undefined;
        ios?: string | undefined;
      }
    | undefined;
  isDPPNotes?: boolean | undefined;
  isVideoLecture?: boolean | undefined;
  tags?: { _id: string; name: string }[] | undefined;
  videoDetails?:
    | {
        _id?: string | undefined;
        id?: string | undefined;
        name?: string | undefined;
        image?: string | undefined;
        duration?: string | undefined;
        videoUrl?: string | undefined;
        embedCode?: string | undefined;
        status?: string | undefined;
        types?: string[] | undefined;
        description?: string | undefined;
      }
    | undefined;
  homeworkIds?:
    | {
        _id?: string | undefined;
        topic?: string | undefined;
        note?: string | undefined;
        attachmentIds?: Attachment[] | undefined;
      }[]
    | undefined;
  attachmentIds?: Attachment[] | undefined;
};

export const CONTENT_TYPES = ["Videos", "DppVideos", "notes", "DppNotes", "Test"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export interface BatchAnnouncement {
  _id: string;
  type?: string;
  heading?: string;
  announcement?: string;
  createdAt?: string;
  scheduleTime?: string;
  attachment?: {
    name?: string;
    baseUrl?: string;
    key?: string;
    url?: string;
  };
}

export function announcementAttachmentUrl(attachment?: {
  name?: string;
  baseUrl?: string;
  key?: string;
  url?: string;
}): string | undefined {
  if (!attachment) return undefined;
  if (attachment.url && /^https?:\/\//i.test(attachment.url)) return attachment.url;
  if (attachment.key) {
    if (/^https?:\/\//i.test(attachment.key)) return attachment.key;
    const base = attachment.baseUrl || "https://static.pw.live/";
    const normalizedBase = base.endsWith("/") ? base : `${base}/`;
    const normalizedKey = attachment.key.startsWith("/") ? attachment.key.slice(1) : attachment.key;
    return `${normalizedBase}${normalizedKey}`;
  }
  return undefined;
}

export async function fetchBatchAnnouncements(
  batchId: string,
  page = 1,
): Promise<BatchAnnouncement[]> {
  try {
    const res = await getJSON<{ success?: boolean; data?: BatchAnnouncement[] }>(
      `${API_BASE}/v1/${batchId}/announcements?page=${page}`,
    );
    if (Array.isArray(res?.data)) return res.data;
  } catch {
    // If upstream does not have announcements endpoint, fallback gracefully
  }
  return [];
}

const BATCHES_CACHE_KEY = "pw_batches_cached_list_v2";
const BATCHES_CACHE_TIME_KEY = "pw_batches_cached_time_v2";
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes cache

// In-memory cache for instant route switches
let memoryBatchesCache: Batch[] | null = null;

/** Helper for fetching with a strict timeout */
async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 20000,
): Promise<Response> {
  const safeUrl = normalizeApiUrl(url);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    try {
      controller.abort("timeout");
    } catch {
      controller.abort();
    }
  }, timeoutMs);
  try {
    const res = await fetch(safeUrl, {
      ...options,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    return res;
  } catch (err) {
    clearTimeout(timeoutId);
    const msg = String((err as Error)?.message || "").toLowerCase();
    if ((err as Error)?.name === "AbortError" || msg.includes("abort") || msg.includes("timeout")) {
      throw new Error("Connection timed out. Please check your network and retry.");
    }
    throw err;
  }
}

/** Helper to read optional student token from client storage */
export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem("pw_token") || localStorage.getItem("token") || null;
  } catch {
    return null;
  }
}

export function setStoredToken(token: string) {
  if (typeof window === "undefined") return;
  try {
    if (token.trim()) {
      localStorage.setItem("pw_token", token.trim());
    } else {
      localStorage.removeItem("pw_token");
      localStorage.removeItem("token");
    }
  } catch (err) {
    void err;
  }
}

async function getJSON<T>(url: string): Promise<T> {
  const safeUrl = normalizeApiUrl(url);
  const token = getStoredToken();
  const requestHeaders: Record<string, string> = {
    accept: "application/json",
  };
  if (token) {
    requestHeaders["authorization"] = token.startsWith("Bearer ") ? token : `Bearer ${token}`;
  }

  // Direct fetch to apipw.cc.cd (no proxy)
  try {
    const res = await fetchWithTimeout(safeUrl, { headers: requestHeaders }, 20000);
    if (res.ok) {
      const data = await res.json();
      return data as T;
    }
    if (res.status === 401) {
      const errJson = await res.json().catch(() => null);
      const msg =
        errJson?.error?.message || errJson?.message || "Token expired / Unauthorised Access";
      throw new Error(
        `Upstream server session expired (${msg}). The Learn-Topper and PW public token must be renewed.`,
      );
    }
  } catch (e) {
    if ((e as Error).message?.includes("Upstream server session expired")) throw e;
  }

  // 3. If batch details failed, try direct Penpencil v3 API
  if (url.includes("/details")) {
    const match = url.match(/batches\/([^/]+)\/details/);
    if (match?.[1]) {
      try {
        const pwUrl = `https://api.penpencil.co/v3/batches/${match[1]}/details`;
        const res = await fetchWithTimeout(
          pwUrl,
          {
            headers: { "client-type": "WEB", "client-version": "1.0.0" },
          },
          7000,
        );
        if (res.ok) {
          const json = await res.json();
          return json as T;
        }
      } catch {
        // Fallback failed
      }
    }
  }

  throw new Error("Unable to fetch data from network or fallback endpoints.");
}

/**
 * Loads batches with instant in-memory & localStorage caching + multi-mirror fallback
 */
export async function fetchBatches(): Promise<Batch[]> {
  // 1. Return in-memory cache instantly if available
  if (memoryBatchesCache && memoryBatchesCache.length > 0) {
    return memoryBatchesCache;
  }

  // 2. Return localStorage cache if available
  if (typeof window !== "undefined") {
    try {
      const cached = localStorage.getItem(BATCHES_CACHE_KEY);
      const cachedTime = localStorage.getItem(BATCHES_CACHE_TIME_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as Batch[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          memoryBatchesCache = parsed;

          // If cache is not stale, return immediately
          const isFresh = cachedTime && Date.now() - Number(cachedTime) < CACHE_TTL_MS;
          if (isFresh) {
            return parsed;
          }

          // Otherwise, return cached immediately while updating in background
          refreshBatchesInBackground();
          return parsed;
        }
      }
    } catch {
      // Storage access error, continue to network
    }
  }

  // 3. Fetch from primary or backup sources
  return await fetchBatchesFromNetwork();
}

/** Helper to fetch and update batches in the background */
function refreshBatchesInBackground() {
  setTimeout(async () => {
    try {
      await fetchBatchesFromNetwork();
    } catch {
      // Silently ignore background refresh errors
    }
  }, 100);
}

interface RawBatchRecord {
  id?: string | number;
  _id?: string;
  batch_id?: string;
  name?: string;
  class?: string;
  byName?: string;
  cohort?: string;
  description?: string;
  start_date?: string;
  startDate?: string;
  end_date?: string;
  endDate?: string;
  language?: string;
  medium?: string;
  photo?: string;
  previewImage?: string | { baseUrl?: string; key?: string };
  pngUrl?: string;
  feeTotal?: number;
  batch_type?: string;
  type?: string;
  slug?: string;
  status?: string;
  price?: Record<string, unknown>;
}

export function getBatchImageUrl(
  previewImage?: string | { baseUrl?: string; key?: string } | null,
): string | undefined {
  if (!previewImage) return undefined;
  if (typeof previewImage === "string") return previewImage;
  if (previewImage.key) {
    const base = previewImage.baseUrl || "https://static.pw.live/";
    const normalizedBase = base.endsWith("/") ? base : `${base}/`;
    const normalizedKey = previewImage.key.startsWith("/")
      ? previewImage.key.slice(1)
      : previewImage.key;
    return `${normalizedBase}${normalizedKey}`;
  }
  return undefined;
}

/**
 * Normalize raw batch records into typed Batch objects with ID deduplication.
 */
function normalizeBatchRecords(allRecords: RawBatchRecord[]): Batch[] {
  const seen = new Set<string>();
  const list: Batch[] = [];

  for (const b of allRecords) {
    if (!b) continue;
    const id = String(b._id || b.batch_id || b.id || "");
    if (!id || seen.has(id)) continue;
    seen.add(id);

    list.push({
      _id: id,
      name: String(b.name || "Untitled Batch"),
      class: b.class,
      slug: b.slug,
      byName: b.byName ?? b.cohort ?? b.description ?? "",
      startDate: b.startDate ?? b.start_date,
      endDate: b.endDate ?? b.end_date,
      language: b.language ?? b.medium ?? "Hinglish",
      previewImage: getBatchImageUrl(b.previewImage) ?? b.photo ?? b.pngUrl,
      feeTotal: typeof b.feeTotal === "number" ? b.feeTotal : undefined,
      type: b.type ?? b.batch_type ?? (b.class ? `Class ${b.class}` : undefined),
      status: b.status,
      price: b.price,
    });
  }

  return list;
}

/**
 * Fetch batches from https://rarestudy.github.io/rarestudy/batches.json (primary),
 * falling back to /v1/batches?page=1&limit=200 on failure.
 */
async function fetchBatchesFromNetwork(): Promise<Batch[]> {
  // 1. Primary: rarestudy.github.io/rarestudy/batches.json
  try {
    const response = await fetchWithTimeout(
      BATCHES_JSON_URL,
      { headers: { accept: "application/json" } },
      35000,
    );
    if (response.ok) {
      const res = (await response.json()) as
        | RawBatchRecord[]
        | { success?: boolean; batches?: RawBatchRecord[]; data?: RawBatchRecord[] };

      const rawRecords = Array.isArray(res)
        ? res
        : Array.isArray(res?.batches)
          ? res.batches
          : Array.isArray(res?.data)
            ? res.data
            : [];

      const list = normalizeBatchRecords(rawRecords);
      if (list.length > 0) {
        saveBatchesToCache(list);
        return list;
      }
    }
  } catch {
    // Fallback to paginated API endpoint
  }

  // 2. Fallback: /v1/batches?page=1&limit=200
  try {
    const json1 = await getJSON<{
      success?: boolean;
      total?: number;
      limit?: number;
      page?: number;
      data?: RawBatchRecord[];
    }>(`${API_BASE}/v1/batches?page=1&limit=200`);

    if (Array.isArray(json1?.data) && json1.data.length > 0) {
      let allRecords: RawBatchRecord[] = [...json1.data];
      const total = typeof json1.total === "number" ? json1.total : allRecords.length;
      const limit = typeof json1.limit === "number" && json1.limit > 0 ? json1.limit : 200;

      if (total > allRecords.length && limit > 0) {
        const totalPages = Math.ceil(total / limit);
        const pagePromises: Promise<{ data?: RawBatchRecord[] } | null>[] = [];

        for (let p = 2; p <= totalPages; p++) {
          pagePromises.push(
            getJSON<{ data?: RawBatchRecord[] }>(
              `${API_BASE}/v1/batches?page=${p}&limit=200`,
            ).catch(() => null),
          );
        }

        const additionalPages = await Promise.all(pagePromises);
        for (const res of additionalPages) {
          if (Array.isArray(res?.data)) {
            allRecords = allRecords.concat(res.data);
          }
        }
      }

      const list = normalizeBatchRecords(allRecords);
      if (list.length > 0) {
        saveBatchesToCache(list);
        return list;
      }
    }
  } catch {
    // Network request error
  }

  // If memory cache exists from before, use it as fallback
  if (memoryBatchesCache && memoryBatchesCache.length > 0) {
    return memoryBatchesCache;
  }

  throw new Error("Could not load batches list. Please check your internet connection and reload.");
}

function saveBatchesToCache(list: Batch[]) {
  memoryBatchesCache = list;
  if (typeof window !== "undefined") {
    try {
      const cacheSlice = list.slice(0, 800);
      localStorage.setItem(BATCHES_CACHE_KEY, JSON.stringify(cacheSlice));
      localStorage.setItem(BATCHES_CACHE_TIME_KEY, String(Date.now()));
    } catch {
      // Storage quota or privacy mode error - silently ignore
    }
  }
}

/** Fetches subjects for a batch: /v1/{batchId}/get-batch-subjects */
export async function fetchBatchSubjects(batchId: string): Promise<Subject[]> {
  try {
    const data = await getJSON<{ success?: boolean; data?: Subject[] }>(
      `${API_BASE}/v1/${batchId}/get-batch-subjects`,
    );
    if (Array.isArray(data?.data)) {
      return data.data.map((s) => ({
        ...s,
        subject: s.subject || s.subjectName || "Subject",
      }));
    }
  } catch {
    // Ignore and return empty
  }
  return [];
}

/** Fetches full batch details and subjects via /v3/batches/{batchId}/details */
export async function fetchBatchDetails(batchId: string) {
  // 1. Try /v3/batches/{batchId}/details first
  try {
    const data = await getJSON<{
      success?: boolean;
      data: Batch & { subjects?: Subject[]; description?: string };
    }>(`${API_BASE}/v3/batches/${batchId}/details`);

    if (data?.data) {
      const batch = data.data;
      if (!batch.subjects || batch.subjects.length === 0) {
        batch.subjects = await fetchBatchSubjects(batchId);
      } else {
        batch.subjects = batch.subjects.map((s) => ({
          ...s,
          subject: s.subject || s.subjectName || "Subject",
        }));
      }
      return batch;
    }
  } catch {
    // Fall through to v1 details / subjects fallback
  }

  // 2. Fallback: /v1/{batchId}/details
  try {
    const data = await getJSON<{
      success?: boolean;
      data: Batch & { subjects?: Subject[]; description?: string };
    }>(`${API_BASE}/v1/${batchId}/details`);

    if (data?.data) {
      const batch = data.data;
      if (!batch.subjects || batch.subjects.length === 0) {
        batch.subjects = await fetchBatchSubjects(batchId);
      } else {
        batch.subjects = batch.subjects.map((s) => ({
          ...s,
          subject: s.subject || s.subjectName || "Subject",
        }));
      }
      return batch;
    }
  } catch {
    // Fall through to direct subjects fetch
  }

  // 3. Direct subjects fallback
  const subjects = await fetchBatchSubjects(batchId);
  return {
    _id: batchId,
    name: "Batch",
    subjects,
  };
}

/**
 * Normalizes content types for the PiMaxer upstream API:
 * Videos -> videos
 * notes -> notes (ensures attachments are populated by upstream API)
 * DppNotes -> DppNotes (ensures DPP attachments are populated by upstream API)
 * Test -> Test
 */
export function normalizeContentType(type: ContentType): string {
  switch (type) {
    case "Videos":
      return "videos";
    case "DppVideos":
      return "DppVideos";
    case "notes":
      return "notes";
    case "DppNotes":
      return "DppNotes";
    case "Test":
      return "Test";
    default:
      return type;
  }
}

/** Fetches topics/chapters for a subject: /v2/batches/{batch_id}/subject/{subject_id}/topics */
export async function fetchTopics(batchId: string, subjectId: string): Promise<Topic[]> {
  try {
    const data = await getJSON<{
      success?: boolean;
      data?: Topic[];
      paginate?: { limit?: number; totalCount?: number };
    }>(`${API_BASE}/v2/batches/${batchId}/subject/${encodeURIComponent(subjectId)}/topics?page=1`);
    if (data?.data && data.data.length > 0) {
      let topics = [...data.data];
      const totalCount = data.paginate?.totalCount ?? 0;
      const limit = data.paginate?.limit ?? 20;
      if (totalCount > topics.length && limit > 0) {
        const totalPages = Math.ceil(totalCount / limit);
        const pagePromises: Promise<{ data?: Topic[] } | null>[] = [];
        for (let p = 2; p <= totalPages; p++) {
          pagePromises.push(
            getJSON<{ data?: Topic[] }>(
              `${API_BASE}/v2/batches/${batchId}/subject/${encodeURIComponent(subjectId)}/topics?page=${p}`,
            ).catch(() => null),
          );
        }
        const extra = await Promise.all(pagePromises);
        for (const pRes of extra) {
          if (Array.isArray(pRes?.data)) {
            topics = topics.concat(pRes.data);
          }
        }
      }
      return topics;
    }
  } catch {
    // Fallback to v1 topics endpoint
  }

  try {
    const data = await getJSON<{ success?: boolean; data?: Topic[] }>(
      `${API_BASE}/v1/${batchId}/subject/${encodeURIComponent(subjectId)}/topics?page=1`,
    );
    if (data?.data && data.data.length > 0) return data.data;
  } catch {
    // ignore
  }
  return [];
}

export async function fetchContent(
  batchId: string,
  subjectId: string,
  contentType: ContentType,
  tag?: string,
  page = 1,
): Promise<ContentItem[]> {
  const activeTag = tag ?? "all";
  const mappedType = normalizeContentType(contentType);

  try {
    const v2Url = `${API_BASE}/v2/batches/${batchId}/subject/${encodeURIComponent(subjectId)}/contents?page=${page}&tag=${encodeURIComponent(activeTag)}&contentType=${mappedType}`;
    const res = await getJSON<{ success?: boolean; data?: ContentItem[] }>(v2Url);
    if (res?.data && res.data.length > 0) return res.data;
  } catch (e) {
    if ((e as Error).message?.includes("session expired")) throw e;
  }

  try {
    const v1Url = `${API_BASE}/v1/${batchId}/subject/${encodeURIComponent(subjectId)}/contents?page=${page}&tag=${encodeURIComponent(activeTag)}&contentType=${mappedType}`;
    const res = await getJSON<{ success?: boolean; data?: ContentItem[] }>(v1Url);
    if (res?.data && res.data.length > 0) return res.data;
  } catch (e) {
    if ((e as Error).message?.includes("session expired")) throw e;
  }

  if (activeTag !== "all") {
    try {
      const allRes = await getJSON<{ success?: boolean; data?: ContentItem[] }>(
        `${API_BASE}/v2/batches/${batchId}/subject/${encodeURIComponent(subjectId)}/contents?page=${page}&tag=all&contentType=${mappedType}`,
      );
      if (allRes?.data?.length) return allRes.data;
    } catch {
      // ignore
    }
  }

  return [];
}

export type TopicContentPaginate = {
  limit?: number;
  totalCount?: number;
  videosCount?: number;
};

export type TopicContentPage = {
  items: ContentItem[];
  paginate?: TopicContentPaginate;
  hasMore: boolean;
  page: number;
};

function computeHasMore(
  itemsCount: number,
  page: number,
  paginate?: TopicContentPaginate,
): boolean {
  if (itemsCount === 0) return false;
  const limit = paginate?.limit ?? 20;
  const totalCount = paginate?.totalCount ?? 0;
  if (totalCount > 0) {
    return page * limit < totalCount;
  }
  return itemsCount >= limit;
}

/** Paginated content for a topic with full `paginate` metadata for Load More */
export async function fetchTopicContentPage(
  batchId: string,
  subjectId: string,
  contentType: ContentType,
  topicId: string,
  page = 1,
  topicName?: string,
  topicSlug?: string,
): Promise<TopicContentPage> {
  const mappedType = normalizeContentType(contentType);
  const tagToUse = topicSlug || topicId;

  // 1. Try /v2/batches/{batchId}/subject/{subjectId}/contents with slug or topicId
  try {
    const v2Url = `${API_BASE}/v2/batches/${batchId}/subject/${encodeURIComponent(subjectId)}/contents?page=${page}&tag=${encodeURIComponent(tagToUse)}&contentType=${mappedType}`;
    const tagged = await getJSON<{
      success?: boolean;
      data?: ContentItem[];
      paginate?: TopicContentPaginate;
    }>(v2Url);
    if (tagged.data?.length) {
      const items = dedupe(tagged.data);
      return {
        items,
        paginate: tagged.paginate,
        hasMore: computeHasMore(tagged.data.length, page, tagged.paginate),
        page,
      };
    }
    if (page > 1) {
      return { items: [], paginate: tagged.paginate, hasMore: false, page };
    }
  } catch (e) {
    if ((e as Error).message?.includes("session expired")) {
      throw e;
    }
  }

  // 2. If topicId was used and didn't match, or vice versa
  if (topicSlug && topicId !== topicSlug) {
    try {
      const v2Url = `${API_BASE}/v2/batches/${batchId}/subject/${encodeURIComponent(subjectId)}/contents?page=${page}&tag=${encodeURIComponent(topicId)}&contentType=${mappedType}`;
      const tagged = await getJSON<{
        success?: boolean;
        data?: ContentItem[];
        paginate?: TopicContentPaginate;
      }>(v2Url);
      if (tagged.data?.length) {
        const items = dedupe(tagged.data);
        return {
          items,
          paginate: tagged.paginate,
          hasMore: computeHasMore(tagged.data.length, page, tagged.paginate),
          page,
        };
      }
      if (page > 1) {
        return { items: [], paginate: tagged.paginate, hasMore: false, page };
      }
    } catch {
      // ignore
    }
  }

  // 3. Fallback: tag=all with client-side filtering (only on page 1 or when paginated)
  try {
    const allRes = await getJSON<{
      success?: boolean;
      data?: ContentItem[];
      paginate?: TopicContentPaginate;
    }>(
      `${API_BASE}/v2/batches/${batchId}/subject/${encodeURIComponent(subjectId)}/contents?page=${page}&tag=all&contentType=${mappedType}`,
    );
    if (allRes?.data?.length) {
      const matched = allRes.data.filter((i) =>
        i.tags?.some(
          (t) =>
            t._id === topicId ||
            (topicSlug && t._id === topicSlug) ||
            (topicName && t.name?.trim() === topicName.trim()),
        ),
      );
      const finalItems = matched.length ? dedupe(matched) : dedupe(allRes.data);
      return {
        items: finalItems,
        paginate: allRes.paginate,
        hasMore: computeHasMore(allRes.data.length, page, allRes.paginate),
        page,
      };
    }
  } catch (e) {
    if ((e as Error).message?.includes("session expired")) {
      throw e;
    }
  }

  return { items: [], hasMore: false, page };
}

/** Content for a topic: fast fetch with slug or topicId */
export async function fetchTopicContent(
  batchId: string,
  subjectId: string,
  contentType: ContentType,
  topicId: string,
  topicName?: string,
  topicSlug?: string,
): Promise<ContentItem[]> {
  const res = await fetchTopicContentPage(
    batchId,
    subjectId,
    contentType,
    topicId,
    1,
    topicName,
    topicSlug,
  );
  return res.items;
}

function dedupe(items: ContentItem[]) {
  const seen = new Set<string>();
  return items.filter((i) => (seen.has(i._id) ? false : (seen.add(i._id), true)));
}

export function attachmentUrl(a?: Attachment) {
  if (!a) return undefined;
  const direct = a.url || a.download_url || a.fileUrl;
  if (direct && /^https?:\/\//i.test(direct)) {
    return direct;
  }
  const key = a.key?.trim();
  if (!key) return undefined;
  if (/^https?:\/\//i.test(key)) return key;
  const base = (a.baseUrl ?? "https://static.pw.live/").trim();
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  const normalizedKey = key.startsWith("/") ? key.slice(1) : key;
  return `${normalizedBase}${normalizedKey}`;
}

export function attachmentProxyUrl(url?: string): string {
  return url || "";
}

function isGenericOrIdName(val?: string): boolean {
  if (!val) return true;
  const s = val.trim().toLowerCase();
  const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}(\.pdf)?$/i;
  if (uuidPattern.test(s)) return true;
  // Long hex strings (MongoDB / AWS hash)
  if (/^[a-f0-9]{16,}(\.pdf)?$/i.test(s)) return true;
  // Generic placeholders
  if (/^(document|attachment|file|homework|notes|pdf)[-_0-9]*(\.pdf)?$/i.test(s)) return true;
  return false;
}

export function itemAttachments(item: ContentItem): {
  name: string;
  url: string;
  proxyUrl: string;
}[] {
  const out: { name: string; url: string; proxyUrl: string }[] = [];
  const seen = new Set<string>();

  const fallbackItemTitle = (item.topic || item.name || "Class Notes").trim();

  const add = (name: string, url?: string) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    const resolvedName = isGenericOrIdName(name) ? fallbackItemTitle : name;
    out.push({
      name: resolvedName || "Class Notes",
      url,
      proxyUrl: attachmentProxyUrl(url),
    });
  };

  for (const hw of item.homeworkIds ?? []) {
    const hwTitle = (hw.topic || item.topic || item.name || "Class Notes").trim();
    for (const a of hw.attachmentIds ?? []) {
      const candidateName = !isGenericOrIdName(a.name) ? a.name! : hwTitle;
      add(candidateName, attachmentUrl(a));
    }
    const hwRecord = hw as Record<string, unknown>;
    const directHwUrl =
      typeof hwRecord["url"] === "string"
        ? (hwRecord["url"] as string)
        : typeof hwRecord["download_url"] === "string"
          ? (hwRecord["download_url"] as string)
          : typeof hwRecord["fileUrl"] === "string"
            ? (hwRecord["fileUrl"] as string)
            : undefined;
    if (directHwUrl && /^https?:\/\//i.test(directHwUrl)) {
      add(hwTitle, directHwUrl);
    }
  }

  for (const a of item.attachmentIds ?? []) {
    const candidateName = !isGenericOrIdName(a.name) ? a.name! : fallbackItemTitle;
    add(candidateName, attachmentUrl(a));
  }

  return out;
}

export function subjectImage(s: Subject) {
  if (!s.imageId?.key) return undefined;
  return `${s.imageId.baseUrl ?? "https://static.pw.live/"}${s.imageId.key}`;
}

export function youtubeId(url?: string) {
  if (!url) return undefined;
  const m = url.match(/(?:embed\/|v=|youtu\.be\/|live\/)([\w-]{6,})/);
  return m?.[1];
}

/** Directly uses media URL without proxying */
export function proxyStream(absoluteUrl: string): string {
  return absoluteUrl;
}

export type Playback = {
  src: string;
  signedQuery?: string;
  isDirectMp4?: boolean;
  videoDetails?: VideoDetails;
};

export type VideoDetails = {
  _id: string;
  id?: string;
  name?: string;
  image?: string;
  duration?: string;
  status?: string;
  videoUrl?: string;
  types?: string[];
  description?: string;
  createdAt?: string;
  drmProtected?: boolean;
  isZipDownloadEnabled?: boolean;
  isOTTVideo?: boolean;
  isCmafEnabled?: boolean;
  dataFrom?: string;
};

/**
 * Ensures any video stream URL containing /stream/ routes cleanly through https://apipw.cc.cd/stream/...
 * and avoids mixed content blocking in HTTPS browser environments.
 */
export function buildPimaxerStreamUrl(rawUrl?: string): string {
  if (!rawUrl) return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/stream/")) {
    return `${API_BASE}${trimmed}`;
  }
  return trimmed
    .replace(/^https?:\/\/a\.pimaxer\.in\//i, `${API_BASE}/`)
    .replace(/^\/\/a\.pimaxer\.in\//i, `${API_BASE}/`)
    .replace(/^http:\/\/apipw\.cc\.cd\//i, `${API_BASE}/`)
    .replace(/^\/\/apipw\.cc\.cd\//i, `${API_BASE}/`)
    .replace(/^https?:\/\/stream\.srv-1\.pimaxer\.in\//i, `${API_BASE}/stream/`);
}

export function buildPimaxerStreamFallback(rawUrl?: string): string {
  return buildPimaxerStreamUrl(rawUrl);
}

export function normalizeVideoUrl(url?: string): string {
  return buildPimaxerStreamUrl(url);
}

export function extractContentVideoId(
  item?: Partial<ContentItem> | null,
  fallbackId?: string,
): string | undefined {
  if (!item && !fallbackId) return undefined;
  const cand =
    item?.videoDetails?._id || item?.videoDetails?.id || item?._id || item?.id || fallbackId;
  return cand && cand.trim().length > 0 ? cand.trim() : undefined;
}

export function getContentTitle(
  item?: Partial<ContentItem> | null,
  videoData?: Partial<VideoDetails> | null,
): string {
  return (
    videoData?.name || item?.videoDetails?.name || item?.topic || item?.name || "Lecture Video"
  );
}

export function getContentThumb(
  item?: Partial<ContentItem> | null,
  videoData?: Partial<VideoDetails> | null,
): string | undefined {
  return videoData?.image || item?.videoDetails?.image || item?.image;
}

export function getContentDuration(
  item?: Partial<ContentItem> | null,
  videoData?: Partial<VideoDetails> | null,
): string | undefined {
  return videoData?.duration || item?.videoDetails?.duration || item?.duration;
}

const toHls = (url: string) => url.replace(/\.mpd(\?|#|$)/i, ".m3u8$1");

export const PRIMARY_STREAM_HOST = `${API_BASE}/stream`;

/**
 * Fetches video metadata and direct MP4 streaming URL by video ID and parent/batch ID directly from apipw.cc.cd:
 * 1) https://apipw.cc.cd/v1/video-url-details?parentId={batchId}&childId={lectureId}&batchId={batchId}
 * 2) https://apipw.cc.cd/v1/videos/{videoId} (direct CORS fetch with access-control-allow-origin: *)
 */
export async function fetchVideoById(
  videoId: string,
  parentId?: string,
): Promise<VideoDetails | null> {
  if (!videoId || !videoId.trim()) return null;
  const cleanId = videoId.trim();
  const token = getStoredToken();
  const authHeader: Record<string, string> = {};
  if (token) {
    authHeader["authorization"] = token.startsWith("Bearer ") ? token : `Bearer ${token}`;
  }

  // 1. Primary: If parentId (bachhaID / batchId) is available, use official endpoint
  // https://apipw.cc.cd/v1/video-url-details?parentId={bachhaID}&childId={lectureid}
  if (parentId) {
    try {
      const directRes = await fetchWithTimeout(
        `${API_BASE}/v1/video-url-details?parentId=${parentId}&childId=${cleanId}&batchId=${parentId}`,
        {
          headers: {
            accept: "application/json",
            "client-type": "WEB",
            referer: "https://peedablu.com/",
            origin: "https://peedablu.com",
            ...authHeader,
          },
        },
        8000,
      );
      if (directRes.ok) {
        const json = (await directRes.json()) as {
          success?: boolean;
          data?: VideoDetails & { url?: string };
          videoUrl?: string;
          url?: string;
        };
        const rawUrl = json?.data?.videoUrl || json?.data?.url || json?.videoUrl || json?.url;
        if (rawUrl && typeof rawUrl === "string") {
          const streamUrl = buildPimaxerStreamUrl(rawUrl);
          return {
            _id: cleanId,
            id: cleanId,
            ...json.data,
            videoUrl: streamUrl,
          };
        }
      }
    } catch {
      /* fallback */
    }
  }

  // 2. Direct fetch to https://apipw.cc.cd/v1/videos/{videoId}
  try {
    const res = await fetchWithTimeout(
      `${API_BASE}/v1/videos/${cleanId}`,
      { headers: { accept: "application/json", ...authHeader } },
      8000,
    );
    if (res.ok) {
      const json = (await res.json()) as { success?: boolean; data?: VideoDetails };
      if (json?.data) {
        const vid = { ...json.data };
        const rawUrl = vid.videoUrl?.trim();
        if (rawUrl && rawUrl.length > 0) {
          vid.videoUrl = buildPimaxerStreamUrl(rawUrl);
          return vid;
        }
        if (vid._id || vid.id) {
          return vid;
        }
      }
    }
  } catch {
    /* fallback */
  }

  return null;
}

/**
 * Extracts a video ID (UUID or alphanumeric ID) from a URL or ID string.
 */
export function extractVideoId(urlOrId?: string): string | undefined {
  if (!urlOrId) return undefined;
  const trimmed = urlOrId.trim();

  // If already a UUID
  if (/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(trimmed)) {
    return trimmed;
  }

  // Match UUID or ID right before /master.(m3u8|mpd) or /video.mp4
  const masterMatch = trimmed.match(
    /([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|[a-zA-Z0-9_-]{12,})\/(?:master\.(?:m3u8|mpd)|video\.mp4)/i,
  );
  if (masterMatch?.[1]) {
    return masterMatch[1];
  }

  // Match UUID in URL pathname
  const uuidMatch = trimmed.match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/i);
  if (uuidMatch?.[0]) {
    return uuidMatch[0];
  }

  return undefined;
}

/** Builds the ultra-fast MP4 stream URL on apipw.cc.cd */
export function buildUltraFastMp4StreamUrl(streamUuid: string): string {
  return `${API_BASE}/stream/${streamUuid}/video.mp4`;
}

/** Converts any direct CDN or manifest URL to the HLS format */
function mirrorHls(url?: string) {
  if (!url) return undefined;
  const videoId = extractVideoId(url);
  if (videoId) {
    return `https://stream.srv-1.pimaxer.in/${videoId}/master.m3u8`;
  }
  return undefined;
}

/**
 * Resolves the playback source URL:
 * 1) Queries /v1/video-url-details?parentId={batchId}&childId={lectureId}
 * 2) Resolves direct MP4 URL from /v1/videos/{lectureId}
 * 3) Resolves from video-url details proxy
 * 4) Fallback to player worker proxy
 */
export async function resolvePlayback(
  batchId: string,
  subjectId: string,
  lectureId: string,
  directUrl?: string,
): Promise<Playback | undefined> {
  // 1. Try resolving video details and direct MP4 URL using parentId (batchId) and childId (lectureId)
  const videoData = await fetchVideoById(lectureId, batchId);
  if (videoData?.videoUrl) {
    const streamUrl = normalizeVideoUrl(videoData.videoUrl);
    return {
      src: streamUrl,
      isDirectMp4: streamUrl.endsWith(".mp4") || streamUrl.includes("/stream/"),
      videoDetails: videoData,
    };
  }

  // 2. If directUrl is an MP4 or stream URL on pimaxer, normalize
  if (directUrl && (directUrl.includes("/stream/") || directUrl.includes(".mp4"))) {
    const cleanUrl = normalizeVideoUrl(directUrl);
    return { src: cleanUrl, isDirectMp4: true };
  }

  // 3. If directUrl contains a videoId, try querying video endpoint with that ID
  const directVideoId = extractVideoId(directUrl);
  if (directVideoId && directVideoId !== lectureId) {
    const directData = await fetchVideoById(directVideoId, batchId);
    if (directData?.videoUrl) {
      const streamUrl = normalizeVideoUrl(directData.videoUrl);
      return {
        src: streamUrl,
        isDirectMp4: streamUrl.endsWith(".mp4") || streamUrl.includes("/stream/"),
        videoDetails: directData,
      };
    }
  }

  if (directUrl) {
    const cleanUrl = normalizeVideoUrl(directUrl);
    if (cleanUrl.endsWith(".mp4") || cleanUrl.includes("/stream/")) {
      return { src: cleanUrl, isDirectMp4: true };
    }
    return { src: toHls(directUrl) };
  }
  return undefined;
}
