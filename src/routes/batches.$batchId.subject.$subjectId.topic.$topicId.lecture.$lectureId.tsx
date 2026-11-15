import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import {
  Loader2,
  FileText,
  ArrowLeft,
  Zap,
  RotateCcw,
  RotateCw,
  Video,
  SlidersHorizontal,
  Check,
  Eye,
  Play,
  Moon,
  Sparkles,
  Flame,
  X,
  ExternalLink,
  Copy,
  AlertTriangle,
} from "lucide-react";
import {
  API_BASE,
  fetchContent,
  fetchVideoById,
  itemAttachments,
  normalizeVideoUrl,
  buildPimaxerStreamUrl,
  buildStreamProxyUrl,
  proxyStream,
  resolvePlayback,
  extractVideoId,
  toHls,
  youtubeId,
  type ContentItem,
  type VideoDetails,
} from "@/lib/api";
import { recordWatchTime, recordLectureComplete, recordDocumentStudied } from "@/lib/xp";
import { Shell, Crumbs, ErrorBox } from "@/components/shell";
import { PdfOptionsDialog, type PdfItem } from "@/components/pdf/PdfOptionsDialog";

export const Route = createFileRoute(
  "/batches/$batchId/subject/$subjectId/topic/$topicId/lecture/$lectureId",
)({
  validateSearch: (search: Record<string, unknown>) => ({
    videoId: typeof search["videoId"] === "string" ? (search["videoId"] as string) : undefined,
    title: typeof search["title"] === "string" ? (search["title"] as string) : undefined,
    fallbackUrl:
      typeof search["fallbackUrl"] === "string" ? (search["fallbackUrl"] as string) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Watch lecture — PHYSICS WALLAH" },
      {
        name: "description",
        content: "Stream the lecture in high-definition with multiple quality playback support.",
      },
      { property: "og:title", content: "Watch lecture — PHYSICS WALLAH" },
      {
        property: "og:description",
        content: "Watch the full lecture in high-definition with quality switching.",
      },
    ],
  }),
  component: LecturePage,
});

function LecturePage() {
  const { batchId, subjectId, topicId, lectureId } = Route.useParams();
  const {
    videoId: searchVideoId,
    title: searchTitle,
    fallbackUrl: searchFallbackUrl,
  } = Route.useSearch();

  // 1. Fetch item from content pages
  const {
    data: itemData,
    isLoading: itemLoading,
    error: itemError,
  } = useQuery({
    queryKey: ["lecture-item", batchId, subjectId, topicId, lectureId, searchVideoId],
    queryFn: async () => {
      const pages = await Promise.all([
        fetchContent(batchId, subjectId, "Videos", topicId, 1),
        fetchContent(batchId, subjectId, "Videos", topicId, 2),
        fetchContent(batchId, subjectId, "Videos", undefined, 1),
      ]);
      const all = pages.flat();
      let found = all.find(
        (i) =>
          i._id === lectureId ||
          i.id === lectureId ||
          i.videoDetails?._id === lectureId ||
          i.videoDetails?.id === lectureId ||
          (searchVideoId &&
            (i.videoDetails?._id === searchVideoId ||
              i.videoDetails?.id === searchVideoId ||
              i._id === searchVideoId ||
              i.id === searchVideoId)),
      );
      if (!found) {
        const dppVids = await fetchContent(batchId, subjectId, "DppVideos", topicId, 1);
        found = dppVids.find(
          (i) =>
            i._id === lectureId ||
            i.id === lectureId ||
            i.videoDetails?._id === lectureId ||
            i.videoDetails?.id === lectureId ||
            (searchVideoId &&
              (i.videoDetails?._id === searchVideoId ||
                i.videoDetails?.id === searchVideoId ||
                i._id === searchVideoId ||
                i.id === searchVideoId)),
        );
      }
      if (!found) {
        const dpp = await fetchContent(batchId, subjectId, "DppNotes", topicId, 1);
        found = dpp.find(
          (i) =>
            i._id === lectureId ||
            i.id === lectureId ||
            i.videoDetails?._id === lectureId ||
            i.videoDetails?.id === lectureId ||
            (searchVideoId &&
              (i.videoDetails?._id === searchVideoId ||
                i.videoDetails?.id === searchVideoId ||
                i._id === searchVideoId ||
                i.id === searchVideoId)),
        );
      }
      return found ?? null;
    },
  });

  // 2. Query direct stream via apipw.cc.cd/url1/get-video-url
  const {
    data: videoData,
    isLoading: videoLoading,
    refetch: refetchVideo,
  } = useQuery({
    queryKey: ["lecture-video-stream", batchId, subjectId, lectureId, itemData?._id],
    queryFn: async () => {
      const topLevelLectureId = itemData?._id || itemData?.id || lectureId;

      // 1. PRIMARY: Fetch stream URL via /url1/get-video-url
      if (topLevelLectureId) {
        try {
          const vDirect = await fetchVideoById(topLevelLectureId, batchId, subjectId);
          if (vDirect?.videoUrl) return vDirect;
        } catch {
          // ignore and fall back
        }
      }

      // 2. FALLBACK: Item content url if present
      const fallbackUrl =
        itemData?.url || itemData?.videoDetails?.videoUrl || searchFallbackUrl || undefined;

      if (fallbackUrl) {
        return {
          _id: topLevelLectureId,
          videoUrl: fallbackUrl,
          name: itemData?.videoDetails?.name || itemData?.topic || itemData?.name,
          duration: itemData?.videoDetails?.duration || itemData?.duration,
          image: itemData?.videoDetails?.image || itemData?.image,
        };
      }

      return null;
    },
  });

  // Only show full loader if neither videoData nor itemData is ready yet
  const isLoading = !videoData && !itemData && (itemLoading || videoLoading);

  return (
    <Shell>
      <Crumbs
        items={[
          {
            label: "Batches",
            to: (
              <Link to="/" className="hover:text-foreground">
                Batches
              </Link>
            ),
          },
          {
            label: "Chapter",
            to: (
              <Link
                to="/batches/$batchId/subject/$subjectId/topic/$topicId"
                params={{ batchId, subjectId, topicId }}
                search={{ name: undefined, slug: undefined }}
                className="hover:text-foreground"
              >
                Chapter
              </Link>
            ),
          },
          { label: "Lecture" },
        ]}
      />

      {isLoading && (
        <div className="card-surface aspect-video w-full flex flex-col items-center justify-center gap-3 bg-surface p-8 text-center border-primary/20 my-6">
          <Loader2 className="h-9 w-9 animate-spin text-primary" />
          <h2 className="text-base font-semibold text-foreground">Loading lecture…</h2>
          <p className="text-xs text-muted-foreground">
            Preparing high-definition stream & resources
          </p>
        </div>
      )}

      {itemError && !isLoading && !videoData && <ErrorBox message={(itemError as Error).message} />}

      {!isLoading && (
        <LecturePlayerView
          item={itemData ?? { _id: lectureId }}
          videoData={videoData}
          batchId={batchId}
          subjectId={subjectId}
          topicId={topicId}
          lectureId={lectureId}
          searchTitle={searchTitle}
          onRetryStream={() => refetchVideo()}
        />
      )}
    </Shell>
  );
}

interface QualityOption {
  label: string;
  height: number;
  index: number;
}

function LecturePlayerView({
  item,
  videoData,
  batchId,
  subjectId,
  topicId,
  searchTitle,
  onRetryStream,
}: {
  item: ContentItem;
  videoData: VideoDetails | null | undefined;
  batchId: string;
  subjectId: string;
  topicId: string;
  lectureId: string;
  searchTitle?: string;
  onRetryStream?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const files = itemAttachments(item);
  const title =
    videoData?.name ||
    item.videoDetails?.name ||
    item.topic ||
    item.name ||
    searchTitle ||
    "Lecture Video";
  const duration = videoData?.duration || item.videoDetails?.duration || item.duration;
  const thumb = videoData?.image || item.videoDetails?.image || item.image;

  // Resolve stream URL returned by /url1/get-video-url (.m3u8 primary, .mpd fallback)
  const rawStreamUrl =
    videoData?.videoUrl || item.videoDetails?.videoUrl || item.videoUrl || item.url;

  const normalizedStreamUrl = rawStreamUrl ? normalizeVideoUrl(rawStreamUrl) : undefined;
  const mpdFallbackUrl =
    normalizedStreamUrl && /\.mpd(\?|#|$)/i.test(normalizedStreamUrl)
      ? normalizedStreamUrl
      : undefined;
  const streamUrl = mpdFallbackUrl ? toHls(mpdFallbackUrl) : normalizedStreamUrl;

  const isDirectMp4 = Boolean(streamUrl && streamUrl.includes(".mp4"));

  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const playbackSpeedRef = useRef(1);
  useEffect(() => {
    playbackSpeedRef.current = playbackSpeed;
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [streamFallbackAttempted, setStreamFallbackAttempted] = useState(false);
  const [isUnplayable, setIsUnplayable] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Auto Sleep Timer states
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<number | "end_of_lecture" | null>(
    null,
  );
  const [sleepSecondsRemaining, setSleepSecondsRemaining] = useState<number | null>(null);
  const [isSleepModeTriggered, setIsSleepModeTriggered] = useState(false);
  const [isSleepMenuOpen, setIsSleepMenuOpen] = useState(false);
  const sleepMenuRef = useRef<HTMLDivElement | null>(null);

  // Reset fallback state when streamUrl changes
  useEffect(() => {
    setStreamFallbackAttempted(false);
    setIsUnplayable(false);
    setCopiedUrl(false);
  }, [streamUrl]);

  const handleCopyStreamUrl = async () => {
    if (!streamUrl) return;
    try {
      await navigator.clipboard.writeText(streamUrl);
      setCopiedUrl(true);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = streamUrl;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopiedUrl(true);
    }
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  // Multiple Quality Playback state
  const [qualityLevels, setQualityLevels] = useState<QualityOption[]>([]);
  const [currentQualityIndex, setCurrentQualityIndex] = useState<number>(-1);
  const [activeQualityLabel, setActiveQualityLabel] = useState<string>("Auto");
  const [isQualityOpen, setIsQualityOpen] = useState(false);
  const qualityMenuRef = useRef<HTMLDivElement | null>(null);

  // PDF options modal state (Save PDF & Open Direct)
  const [previewPdf, setPreviewPdf] = useState<PdfItem | null>(null);

  // Close menus when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (qualityMenuRef.current && !qualityMenuRef.current.contains(event.target as Node)) {
        setIsQualityOpen(false);
      }
      if (sleepMenuRef.current && !sleepMenuRef.current.contains(event.target as Node)) {
        setIsSleepMenuOpen(false);
      }
    }
    if (isQualityOpen || isSleepMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isQualityOpen, isSleepMenuOpen]);

  // Auto Sleep Countdown Timer (ticks while playing)
  useEffect(() => {
    if (sleepSecondsRemaining === null || sleepSecondsRemaining <= 0 || !isPlaying) return;
    const timer = setInterval(() => {
      setSleepSecondsRemaining((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(timer);
          const video = videoRef.current;
          if (video) video.pause();
          setIsSleepModeTriggered(true);
          setSleepTimerMinutes(null);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [sleepSecondsRemaining, isPlaying]);

  const handleSetSleepTimer = (minutes: number | "end_of_lecture" | null) => {
    if (minutes === null) {
      setSleepTimerMinutes(null);
      setSleepSecondsRemaining(null);
    } else if (minutes === "end_of_lecture") {
      setSleepTimerMinutes("end_of_lecture");
      setSleepSecondsRemaining(null);
    } else {
      setSleepTimerMinutes(minutes);
      setSleepSecondsRemaining(minutes * 60);
    }
    setIsSleepMenuOpen(false);
  };

  const handleExtendSleepTimer = (extraMinutes = 15) => {
    setSleepSecondsRemaining((prev) => (prev ? prev + extraMinutes * 60 : extraMinutes * 60));
    setSleepTimerMinutes((prev) => (typeof prev === "number" ? prev + extraMinutes : extraMinutes));
    setIsSleepMenuOpen(false);
  };

  const wakeUpAndResume = () => {
    setIsSleepModeTriggered(false);
    const video = videoRef.current;
    if (video) {
      video.play().catch(() => {});
    }
  };

  const formatSleepTime = (seconds: number | null): string => {
    if (seconds === null) return "";
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  // PW XP: Accumulate active watch time every 5 seconds of playback
  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      recordWatchTime(5, title);
    }, 5000);
    return () => clearInterval(interval);
  }, [isPlaying, title]);

  // Initialize playback via native HTML5 video or HLS.js with multi-quality detection
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;

    // Handle direct MP4 playback
    if (isDirectMp4 || streamUrl.endsWith(".mp4")) {
      video.src = streamUrl;
      video.load();
      video.playbackRate = playbackSpeedRef.current;
      video.play().catch(() => {
        // Autoplay may be restricted until user interacts
      });
      setQualityLevels([{ label: "Original / MP4", height: 9999, index: -1 }]);
      setActiveQualityLabel("Original / MP4");
      return;
    }

    // Handle HLS (.m3u8 primary) with .mpd Shaka Player fallback
    let queryString = "";
    let baseDirUrl = "";
    try {
      const parsed = new URL(streamUrl);
      queryString = parsed.search;
      const base = parsed.origin + parsed.pathname;
      baseDirUrl = base.slice(0, base.lastIndexOf("/") + 1);
    } catch {
      // ignore
    }

    const appendQuery = (u: string) => {
      if (!u || !queryString) return u;
      const clean = queryString.startsWith("?") ? queryString.slice(1) : queryString;
      if (!clean || u.includes("Signature=") || u.includes(clean)) return u;
      return `${u}${u.includes("?") ? "&" : "?"}${clean}`;
    };

    const unwrapProxy = (maybeProxy: string) => {
      if (!maybeProxy) return maybeProxy;
      if (maybeProxy.includes("/api/stream-proxy?")) {
        try {
          return new URL(maybeProxy, window.location.href).searchParams.get("url") || maybeProxy;
        } catch {
          return maybeProxy;
        }
      }
      const proxyPrefix = "https://stream.lrnt1.workers.dev/api/";
      if (baseDirUrl && maybeProxy.startsWith(proxyPrefix)) {
        const rel = maybeProxy.slice(proxyPrefix.length);
        if (!rel.startsWith("stream-proxy")) {
          return `${baseDirUrl}${rel}`;
        }
      }
      return maybeProxy;
    };

    let activeShaka: { destroy: () => Promise<void> } | null = null;
    let cancelled = false;

    const tryMpdFallback = async () => {
      if (!mpdFallbackUrl || cancelled) {
        setIsUnplayable(true);
        return;
      }
      const win = window as unknown as {
        shaka?: {
          polyfill?: { installAll: () => void };
          Player?: new () => {
            attach: (el: HTMLVideoElement) => Promise<void>;
            load: (uri: string) => Promise<void>;
            destroy: () => Promise<void>;
            getNetworkingEngine: () => {
              registerRequestFilter: (
                fn: (_type: unknown, req: { uris: string[] }) => void,
              ) => void;
            };
          };
        };
      };
      if (!win.shaka?.Player) {
        setIsUnplayable(true);
        return;
      }
      try {
        win.shaka.polyfill?.installAll();
        const player = new win.shaka.Player();
        activeShaka = player;
        await player.attach(video);
        if (cancelled) {
          await player.destroy().catch(() => {});
          return;
        }
        player.getNetworkingEngine().registerRequestFilter((_type, req) => {
          req.uris = req.uris.map((rawU) => {
            const unwrapped = unwrapProxy(rawU);
            let modified = unwrapped;
            if (unwrapped.includes("get-hls-key")) {
              modified = appendQuery(`${baseDirUrl}hls/enc.key`);
            } else if (
              unwrapped.includes("enc.key") &&
              (!baseDirUrl || !unwrapped.startsWith(baseDirUrl))
            ) {
              modified = appendQuery(`${baseDirUrl}hls/enc.key`);
            } else if (queryString) {
              modified = appendQuery(unwrapped);
            }
            return buildStreamProxyUrl(modified);
          });
        });
        await player.load(buildStreamProxyUrl(mpdFallbackUrl));
        if (!cancelled) {
          video.playbackRate = playbackSpeedRef.current;
          video.play().catch(() => {});
        }
      } catch {
        if (!cancelled) {
          setIsUnplayable(true);
        }
      }
    };

    const proxiedHls = streamUrl.includes(".m3u8")
      ? buildStreamProxyUrl(streamUrl)
      : proxyStream(streamUrl);

    if (Hls.isSupported() && streamUrl.includes(".m3u8")) {
      const hls = new Hls({
        enableWorker: true,
        enableSoftwareAES: true,
        autoStartLoad: true,
        capLevelToPlayerSize: false,
        xhrSetup(xhr, rawUrl) {
          const unwrapped = unwrapProxy(rawUrl);
          let finalUpstream = unwrapped;
          if (unwrapped.includes("get-hls-key")) {
            finalUpstream = appendQuery(`${baseDirUrl}hls/enc.key`);
          } else if (
            unwrapped.includes("enc.key") &&
            (!baseDirUrl || !unwrapped.startsWith(baseDirUrl))
          ) {
            finalUpstream = appendQuery(`${baseDirUrl}hls/enc.key`);
          } else if (queryString) {
            finalUpstream = appendQuery(unwrapped);
          }
          const transportUrl = buildStreamProxyUrl(finalUpstream);
          if (transportUrl !== rawUrl) {
            xhr.open("GET", transportUrl, true);
          }
        },
      });
      hlsRef.current = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        video.playbackRate = playbackSpeedRef.current;
        video.play().catch(() => {});
        if (data.levels && data.levels.length > 0) {
          const detected = data.levels.map((lvl, index) => ({
            label: lvl.height ? `${lvl.height}p` : `Track ${index + 1}`,
            height: lvl.height || 0,
            index,
          }));
          const sorted = [...detected].sort((a, b) => b.height - a.height);
          setQualityLevels([{ label: "Auto", height: 9999, index: -1 }, ...sorted]);
          setActiveQualityLabel("Auto");
        } else {
          setQualityLevels([
            { label: "Auto", height: 9999, index: -1 },
            { label: "1080p", height: 1080, index: 1080 },
            { label: "720p", height: 720, index: 720 },
            { label: "480p", height: 480, index: 480 },
            { label: "360p", height: 360, index: 360 },
          ]);
          setActiveQualityLabel("Auto");
        }
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        const lvl = hls.levels[data.level];
        if (lvl?.height) {
          if (hls.currentLevel === -1) {
            setActiveQualityLabel(`Auto (${lvl.height}p)`);
          } else {
            setActiveQualityLabel(`${lvl.height}p`);
          }
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          hls.destroy();
          hlsRef.current = null;
          void tryMpdFallback();
        }
      });

      hls.loadSource(proxiedHls);
      hls.attachMedia(video);

      return () => {
        cancelled = true;
        hls.destroy();
        hlsRef.current = null;
        if (activeShaka) {
          void activeShaka.destroy().catch(() => {});
        }
      };
    } else if (streamUrl.includes(".m3u8") && video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = proxiedHls;
      video.load();
      video.playbackRate = playbackSpeedRef.current;
      video.play().catch(() => {});
      setQualityLevels([
        { label: "Auto (Adaptive)", height: 9999, index: -1 },
        { label: "1080p", height: 1080, index: 1080 },
        { label: "720p", height: 720, index: 720 },
        { label: "480p", height: 480, index: 480 },
      ]);
    } else if (mpdFallbackUrl) {
      void tryMpdFallback();
      return () => {
        cancelled = true;
        if (activeShaka) {
          void activeShaka.destroy().catch(() => {});
        }
      };
    } else {
      video.src = streamUrl;
      video.load();
      video.playbackRate = playbackSpeedRef.current;
      video.play().catch(() => {});
    }
  }, [streamUrl, mpdFallbackUrl, isDirectMp4]);

  const handleTogglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const handleStreamError = () => {
    const video = videoRef.current;
    if (!video) return;
    if (!streamFallbackAttempted) {
      const currentSrc = video.currentSrc || video.src;
      if (currentSrc && currentSrc.includes("/stream/")) {
        const fallbackSrc = proxyStream(currentSrc);
        if (fallbackSrc && fallbackSrc !== currentSrc) {
          setStreamFallbackAttempted(true);
          video.src = fallbackSrc;
          video.load();
          video.play().catch(() => {});
          return;
        }
      }
    }
    setIsUnplayable(true);
  };

  const handleSeek = (deltaSeconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(
      0,
      Math.min(video.duration || 0, video.currentTime + deltaSeconds),
    );
  };

  const handleQualityChange = (option: QualityOption) => {
    setCurrentQualityIndex(option.index);
    if (hlsRef.current && hlsRef.current.levels.length > 0) {
      hlsRef.current.currentLevel = option.index;
      if (option.index === -1) {
        setActiveQualityLabel("Auto");
      } else {
        const selected = hlsRef.current.levels[option.index];
        setActiveQualityLabel(selected?.height ? `${selected.height}p` : option.label);
      }
    } else {
      setActiveQualityLabel(option.label);
    }
    setIsQualityOpen(false);
  };

  const handleOpenPdf = (file: { name: string; url: string; proxyUrl?: string }) => {
    if (!file.url) return;
    // Award PW XP for studying notes / DPP document
    recordDocumentStudied(file.url, file.name);
    setPreviewPdf({
      name: file.name || "Lecture Notes",
      url: file.url,
      proxyUrl: file.proxyUrl || (file.url.startsWith("http") ? proxyStream(file.url) : file.url),
    });
  };

  const ytId =
    youtubeId(streamUrl) ||
    youtubeId(rawStreamUrl) ||
    youtubeId(item.url) ||
    youtubeId(item.videoDetails?.videoUrl) ||
    youtubeId(item.videoDetails?.embedCode);

  return (
    <div className="space-y-6">
      {/* Video Streaming Area */}
      {ytId ? (
        <div className="card-surface overflow-hidden p-2 sm:p-4 bg-surface border-primary/20">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black shadow-2xl">
            <iframe
              src={`https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0`}
              title={title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>
          <div className="mt-3 flex items-center justify-between px-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-md bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-400">
              YouTube Video Lecture
            </span>
            {duration && <span className="text-muted-foreground">· Duration: {duration}</span>}
          </div>
        </div>
      ) : streamUrl ? (
        <div className="card-surface overflow-hidden p-2 sm:p-4 bg-surface border-primary/20">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black shadow-2xl group/player">
            <>
              <video
                ref={videoRef}
                controls
                controlsList="nodownload"
                onContextMenu={(e) => e.preventDefault()}
                playsInline
                poster={thumb}
                className="h-full w-full object-contain cursor-pointer"
                onClick={handleTogglePlay}
                onError={handleStreamError}
                onPlay={(e) => {
                  setIsPlaying(true);
                  e.currentTarget.playbackRate = playbackSpeed;
                }}
                onPause={() => setIsPlaying(false)}
                onEnded={() => {
                  setIsPlaying(false);
                  // Trigger auto sleep if end-of-lecture mode was selected
                  if (sleepTimerMinutes === "end_of_lecture") {
                    setIsSleepModeTriggered(true);
                    setSleepTimerMinutes(null);
                  }
                  // Award PW XP completion bonus
                  recordLectureComplete(lectureId, title);
                }}
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  if (v.duration && v.currentTime / v.duration > 0.88) {
                    recordLectureComplete(lectureId, title);
                  }
                }}
              />

              {/* Unplayable Stream Fallback Overlay with Copy URL */}
              {isUnplayable && streamUrl && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/95 p-5 text-center">
                  <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/20 text-amber-400">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Unable to play in browser
                  </h3>
                  <p className="mt-1 max-w-md text-xs text-zinc-400">
                    This video format cannot play directly in the browser player. Copy the stream
                    URL below to open it in VLC, MX Player, or 1DM.
                  </p>
                  <div className="mt-3 flex w-full max-w-lg items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={streamUrl}
                      onClick={(e) => e.currentTarget.select()}
                      className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-200 outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCopyStreamUrl}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
                    >
                      {copiedUrl ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedUrl ? "Copied!" : "Copy URL"}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Prominent centered Play overlay button when paused & not in sleep mode */}
              {!isPlaying && !isSleepModeTriggered && !isUnplayable && (
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="absolute inset-0 m-auto flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-full bg-primary/90 text-primary-foreground shadow-2xl transition hover:scale-110 hover:bg-primary z-20 cursor-pointer"
                  title="Play video"
                  aria-label="Play video"
                >
                  <Play className="h-8 w-8 sm:h-10 sm:w-10 translate-x-0.5 fill-current" />
                </button>
              )}

              {/* Auto Sleep Mode Dimmed Screen Overlay */}
              {isSleepModeTriggered && (
                <div
                  onClick={wakeUpAndResume}
                  className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-black/95 p-6 text-center backdrop-blur-md animate-in fade-in duration-300 cursor-pointer"
                >
                  <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-400 ring-2 ring-indigo-500/30">
                    <Moon className="h-8 w-8 fill-current animate-pulse" />
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-white">
                    Auto Sleep Activated
                  </h3>
                  <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-zinc-400">
                    Video paused automatically so you can rest. Tap anywhere to wake up and resume
                    studying.
                  </p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      wakeUpAndResume();
                    }}
                    className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground shadow-xl transition hover:scale-105 active:scale-95 cursor-pointer"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Wake Up & Resume</span>
                  </button>
                </div>
              )}
            </>
          </div>

          {/* Quick Controls, Speed, Auto Sleep & Quality Toolbar */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {duration && (
                <span className="text-muted-foreground font-medium text-[11px]">
                  Duration: {duration}
                </span>
              )}

              {/* PW XP Earning Indicator */}
              <span
                className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-400"
                title="Earn 1 XP every 1 minute of active video watch time!"
              >
                <Zap className="h-3 w-3 fill-current text-amber-400 animate-pulse" />
                <span>+1 XP / min</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Copy Stream Link */}
              {streamUrl && (
                <button
                  type="button"
                  onClick={handleCopyStreamUrl}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted hover:text-primary transition cursor-pointer"
                  title="Copy stream URL"
                >
                  {copiedUrl ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedUrl ? "Copied!" : "Copy URL"}</span>
                </button>
              )}
              {/* Open Stream Link */}
              {streamUrl && (
                <a
                  href={streamUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted hover:text-primary transition"
                  title="Open stream URL directly in new tab"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>Open Link</span>
                </a>
              )}
              {/* Skip backward 10s */}
              <button
                type="button"
                onClick={() => handleSeek(-10)}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-2 px-2 py-1 text-[11px] font-medium text-foreground transition hover:bg-surface"
                title="Rewind 10 seconds"
              >
                <RotateCcw className="h-3 w-3" />
                <span>10s</span>
              </button>

              {/* Skip forward 10s */}
              <button
                type="button"
                onClick={() => handleSeek(10)}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-2 px-2 py-1 text-[11px] font-medium text-foreground transition hover:bg-surface"
                title="Forward 10 seconds"
              >
                <RotateCw className="h-3 w-3" />
                <span>10s</span>
              </button>

              {/* Speed controls */}
              <span className="text-muted-foreground text-[11px] ml-1">Speed:</span>
              {[0.75, 1, 1.25, 1.5, 2].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setPlaybackSpeed(s);
                    if (videoRef.current) videoRef.current.playbackRate = s;
                  }}
                  className={`rounded px-1.5 py-0.5 text-[11px] font-medium transition ${
                    playbackSpeed === s
                      ? "bg-primary text-primary-foreground font-semibold"
                      : "bg-surface-2 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {s}x
                </button>
              ))}

              {/* Auto Sleep Timer Button & Dropdown */}
              <div className="relative ml-1" ref={sleepMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsSleepMenuOpen((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                    sleepSecondsRemaining !== null || sleepTimerMinutes !== null
                      ? "border-indigo-500/60 bg-indigo-500/20 text-indigo-300 font-semibold"
                      : "border-border bg-surface-2 text-foreground hover:bg-surface hover:border-indigo-500/40"
                  }`}
                  title="Configure Auto Sleep Timer"
                >
                  <Moon
                    className={`h-3 w-3 ${
                      sleepSecondsRemaining !== null || sleepTimerMinutes !== null
                        ? "fill-current text-indigo-400 animate-pulse"
                        : "text-indigo-400"
                    }`}
                  />
                  <span>
                    {sleepSecondsRemaining !== null
                      ? `Sleep: ${formatSleepTime(sleepSecondsRemaining)}`
                      : sleepTimerMinutes === "end_of_lecture"
                        ? "Sleep: End"
                        : "Auto Sleep"}
                  </span>
                </button>

                {isSleepMenuOpen && (
                  <div className="absolute bottom-full right-0 mb-2 w-52 rounded-xl border border-border bg-surface p-1.5 shadow-2xl z-30 animate-in fade-in zoom-in-95">
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border/50 mb-1 flex items-center justify-between">
                      <span>Auto Sleep Timer</span>
                      <Moon className="h-3 w-3 text-indigo-400" />
                    </div>

                    {/* Active Timer Info & Extend Options */}
                    {(sleepSecondsRemaining !== null || sleepTimerMinutes !== null) && (
                      <div className="mb-1.5 rounded-lg bg-indigo-500/10 p-2 text-xs border border-indigo-500/20">
                        <div className="flex items-center justify-between text-[11px] text-indigo-300 font-semibold mb-1">
                          <span>Active Status:</span>
                          <span>
                            {sleepSecondsRemaining !== null
                              ? `${formatSleepTime(sleepSecondsRemaining)} left`
                              : "At End of Lecture"}
                          </span>
                        </div>
                        <div className="flex gap-1.5 mt-1">
                          <button
                            type="button"
                            onClick={() => handleExtendSleepTimer(15)}
                            className="flex-1 rounded bg-indigo-500/20 py-1 text-[10px] font-bold text-indigo-300 hover:bg-indigo-500/30 cursor-pointer"
                          >
                            +15 Mins
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetSleepTimer(null)}
                            className="flex-1 rounded bg-red-500/15 py-1 text-[10px] font-bold text-red-400 hover:bg-red-500/25 cursor-pointer"
                          >
                            Turn Off
                          </button>
                        </div>
                      </div>
                    )}

                    {[15, 30, 45, 60].map((mins) => {
                      const isSelected = sleepTimerMinutes === mins;
                      return (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => handleSetSleepTimer(mins)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition cursor-pointer ${
                            isSelected
                              ? "bg-indigo-600 text-white font-semibold"
                              : "text-foreground hover:bg-surface-2"
                          }`}
                        >
                          <span>{mins} minutes</span>
                          {isSelected && <Check className="h-3.5 w-3.5" />}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => handleSetSleepTimer("end_of_lecture")}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition cursor-pointer ${
                        sleepTimerMinutes === "end_of_lecture"
                          ? "bg-indigo-600 text-white font-semibold"
                          : "text-foreground hover:bg-surface-2"
                      }`}
                    >
                      <span>End of lecture</span>
                      {sleepTimerMinutes === "end_of_lecture" && <Check className="h-3.5 w-3.5" />}
                    </button>

                    {sleepTimerMinutes !== null && (
                      <button
                        type="button"
                        onClick={() => handleSetSleepTimer(null)}
                        className="mt-1 flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-red-400 hover:bg-red-500/10 transition cursor-pointer border-t border-border/40 pt-1.5"
                      >
                        <span>Turn off timer</span>
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Multiple Quality Playback Selector */}
              <div className="relative ml-1" ref={qualityMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsQualityOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-foreground transition hover:bg-surface hover:border-primary/40"
                  title="Select playback quality"
                >
                  <SlidersHorizontal className="h-3 w-3 text-primary" />
                  <span>Quality: {activeQualityLabel}</span>
                </button>

                {isQualityOpen && (
                  <div className="absolute bottom-full right-0 mb-2 w-48 rounded-xl border border-border bg-surface p-1.5 shadow-2xl z-30">
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border/50 mb-1">
                      Stream Quality
                    </div>
                    {(qualityLevels.length > 0
                      ? qualityLevels
                      : [
                          { label: "Auto (Adaptive)", height: 9999, index: -1 },
                          { label: "1080p FHD", height: 1080, index: 1080 },
                          { label: "720p HD", height: 720, index: 720 },
                          { label: "480p SD", height: 480, index: 480 },
                          { label: "360p Data Saver", height: 360, index: 360 },
                        ]
                    ).map((q) => {
                      const isSelected = currentQualityIndex === q.index;
                      return (
                        <button
                          key={`${q.label}-${q.index}`}
                          type="button"
                          onClick={() => handleQualityChange(q)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition cursor-pointer ${
                            isSelected
                              ? "bg-primary text-primary-foreground font-semibold"
                              : "text-foreground hover:bg-surface-2"
                          }`}
                        >
                          <span>{q.label}</span>
                          {isSelected && <Check className="h-3.5 w-3.5" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Video not yet released or audio/live scheduled */
        <div className="card-surface p-8 text-center border-border">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-surface-2 text-muted-foreground">
            <Video className="h-6 w-6" />
          </div>
          <h2 className="text-base font-semibold text-foreground">
            {item.status === "SCHEDULED" ||
            (item.startTime && new Date(item.startTime).getTime() > Date.now())
              ? "Lecture Scheduled"
              : "Lecture Stream Loading / Processing"}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground max-w-sm mx-auto">
            {item.startTime
              ? `Scheduled for ${new Date(item.startTime).toLocaleDateString()} at ${new Date(item.startTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`
              : "Fetching direct video stream from proxy or preparing playback resources."}
          </p>
          {onRetryStream && (
            <div className="mt-4">
              <button
                type="button"
                onClick={onRetryStream}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>Retry Video Stream</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Title & Chapter Details */}
      <div className="card-surface p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-foreground leading-snug">{title}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {duration && <span>{duration}</span>}
              {item.startTime && (
                <span>· Scheduled: {new Date(item.startTime).toLocaleDateString()}</span>
              )}
              {item.status && (
                <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                  {item.status}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <Link
              to="/batches/$batchId/subject/$subjectId/topic/$topicId"
              params={{ batchId, subjectId, topicId }}
              search={{ name: undefined, slug: undefined }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-surface-2"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-primary" />
              <span>Back to Chapter</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Attachments Section (In-App PDF Viewer, No Download, No External Tabs) */}
      {files.length > 0 && (
        <div className="card-surface p-5 sm:p-6">
          <div className="flex items-center gap-2 text-foreground font-semibold text-sm mb-4">
            <FileText className="h-4 w-4 text-primary" />
            <span>Lecture Notes & Attached Documents ({files.length})</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {files.map((file, i) => (
              <button
                key={`${file.url}-${i}`}
                type="button"
                onClick={() => handleOpenPdf(file)}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface-2 p-3.5 transition hover:border-primary/40 hover:bg-surface text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="grid h-9 w-9 flex-none place-items-center rounded-lg bg-primary/10 text-primary">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground">{file.name}</p>
                    <span className="text-[10px] text-muted-foreground">In-App Document</span>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
                  <Eye className="h-3 w-3" />
                  <span>View PDF</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* PDF Options Modal: Save PDF & Open Direct */}
      <PdfOptionsDialog pdf={previewPdf} onClose={() => setPreviewPdf(null)} />
    </div>
  );
}
