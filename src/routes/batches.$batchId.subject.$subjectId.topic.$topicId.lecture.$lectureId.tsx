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
  X,
} from "lucide-react";
import {
  API_BASE,
  fetchContent,
  fetchVideoById,
  itemAttachments,
  normalizeVideoUrl,
  buildHerokuStreamUrl,
  buildPimaxerStreamFallback,
  proxyStream,
  resolvePlayback,
  extractVideoId,
  youtubeId,
  type ContentItem,
  type VideoDetails,
} from "@/lib/api";
import { Shell, Crumbs, ErrorBox } from "@/components/shell";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute(
  "/batches/$batchId/subject/$subjectId/topic/$topicId/lecture/$lectureId",
)({
  validateSearch: (search: Record<string, unknown>) => ({
    videoId: typeof search["videoId"] === "string" ? (search["videoId"] as string) : undefined,
    title: typeof search["title"] === "string" ? (search["title"] as string) : undefined,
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
  const { videoId: searchVideoId, title: searchTitle } = Route.useSearch();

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

  // 2. Query direct S3 MP4 stream: /v1/videos/{videoId}
  // Base URL is http://a.pimaxer.in
  const {
    data: videoData,
    isLoading: videoLoading,
    refetch: refetchVideo,
  } = useQuery({
    queryKey: [
      "lecture-video-stream",
      lectureId,
      searchVideoId,
      itemData?.videoDetails?._id,
      itemData?.videoDetails?.id,
    ],
    queryFn: async () => {
      // 1. If explicit videoId passed in search params, query immediately
      if (searchVideoId && searchVideoId.trim()) {
        const v = await fetchVideoById(searchVideoId.trim());
        if (v?.videoUrl) return v;
      }

      // 2. Try nested videoDetails ID from itemData
      const nestedId = itemData?.videoDetails?._id || itemData?.videoDetails?.id;
      if (nestedId && nestedId !== searchVideoId) {
        const vNested = await fetchVideoById(nestedId);
        if (vNested?.videoUrl) return vNested;
      }

      // 3. Try lectureId directly (if it's a video ID)
      if (lectureId && lectureId !== searchVideoId && lectureId !== nestedId) {
        const vDirect = await fetchVideoById(lectureId);
        if (vDirect?.videoUrl) return vDirect;
      }

      // 4. Try videoId extracted from any stream or manifest URL
      const extractedId =
        extractVideoId(itemData?.url) ||
        extractVideoId(itemData?.videoDetails?.videoUrl) ||
        extractVideoId(itemData?.videoUrl);
      if (
        extractedId &&
        extractedId !== lectureId &&
        extractedId !== nestedId &&
        extractedId !== searchVideoId
      ) {
        const vExtracted = await fetchVideoById(extractedId);
        if (vExtracted?.videoUrl) return vExtracted;
      }

      // 5. Fallback to resolvePlayback
      const playback = await resolvePlayback(
        batchId,
        subjectId,
        nestedId || lectureId,
        itemData?.videoDetails?.videoUrl || itemData?.videoUrl || itemData?.url,
      );
      if (playback?.src) {
        return {
          _id: nestedId || lectureId,
          videoUrl: playback.src,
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

  // Resolve and normalize stream URL:
  // e.g. http://a.pimaxer.in/stream/{uuid}/video.mp4
  const rawStreamUrl =
    videoData?.videoUrl || item.videoDetails?.videoUrl || item.videoUrl || item.url;

  const streamUrl = rawStreamUrl ? normalizeVideoUrl(rawStreamUrl) : undefined;

  const isDirectMp4 = Boolean(
    streamUrl && (streamUrl.includes(".mp4") || streamUrl.includes("/stream/")),
  );

  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [streamFallbackAttempted, setStreamFallbackAttempted] = useState(false);

  // Reset fallback state when streamUrl changes
  useEffect(() => {
    setStreamFallbackAttempted(false);
  }, [streamUrl]);

  // Multiple Quality Playback state
  const [qualityLevels, setQualityLevels] = useState<QualityOption[]>([]);
  const [currentQualityIndex, setCurrentQualityIndex] = useState<number>(-1);
  const [activeQualityLabel, setActiveQualityLabel] = useState<string>("Auto");
  const [isQualityOpen, setIsQualityOpen] = useState(false);
  const qualityMenuRef = useRef<HTMLDivElement | null>(null);

  // In-app PDF preview modal state (no open in new tab, no download)
  const [previewPdf, setPreviewPdf] = useState<{
    name: string;
    url: string;
    proxyUrl?: string;
  } | null>(null);

  // Close quality dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (qualityMenuRef.current && !qualityMenuRef.current.contains(event.target as Node)) {
        setIsQualityOpen(false);
      }
    }
    if (isQualityOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isQualityOpen]);

  // Initialize playback via native HTML5 video or HLS.js with multi-quality detection
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;

    // Handle direct MP4 playback
    if (isDirectMp4 || streamUrl.endsWith(".mp4")) {
      video.src = streamUrl;
      video.load();
      // Attempt auto-playback on stream load
      video.play().catch(() => {
        // Autoplay may be restricted until user interacts
      });
      setQualityLevels([
        { label: "Auto (Original)", height: 9999, index: -1 },
        { label: "1080p FHD", height: 1080, index: 1080 },
        { label: "720p HD", height: 720, index: 720 },
        { label: "480p SD", height: 480, index: 480 },
        { label: "360p Data Saver", height: 360, index: 360 },
      ]);
      setActiveQualityLabel("Auto (1080p)");
      return;
    }

    // Handle HLS stream (.m3u8 / .mpd) with adaptive bitrates & quality switcher
    const hlsSource = streamUrl.replace(/\.mpd(\?|#|$)/i, ".m3u8$1");
    const proxiedHls = hlsSource.startsWith("http") ? proxyStream(hlsSource) : hlsSource;

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        autoStartLoad: true,
        capLevelToPlayerSize: false,
      });
      hlsRef.current = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        video.play().catch(() => {});
        if (data.levels && data.levels.length > 0) {
          const detected = data.levels.map((lvl, index) => ({
            label: lvl.height ? `${lvl.height}p` : `Track ${index + 1}`,
            height: lvl.height || 0,
            index,
          }));
          // Sort descending by height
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

      hls.loadSource(proxiedHls);
      hls.attachMedia(video);

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = proxiedHls;
      video.load();
      video.play().catch(() => {});
      setQualityLevels([
        { label: "Auto (Adaptive)", height: 9999, index: -1 },
        { label: "1080p", height: 1080, index: 1080 },
        { label: "720p", height: 720, index: 720 },
        { label: "480p", height: 480, index: 480 },
      ]);
    } else {
      video.src = streamUrl;
      video.load();
      video.play().catch(() => {});
    }
  }, [streamUrl, isDirectMp4]);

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
    if (!video || streamFallbackAttempted) return;
    const currentSrc = video.currentSrc || video.src;
    if (
      currentSrc &&
      (currentSrc.includes("pw-api-proxy-v1-dc90b930c4fa.herokuapp.com/stream/") ||
        currentSrc.includes("/stream/"))
    ) {
      const fallbackSrc = buildPimaxerStreamFallback(currentSrc);
      if (fallbackSrc && fallbackSrc !== currentSrc) {
        setStreamFallbackAttempted(true);
        video.src = fallbackSrc;
        video.load();
        video.play().catch(() => {});
      }
    }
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
            />

            {/* Prominent centered Play overlay button when paused */}
            {!isPlaying && (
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
          </div>

          {/* Quick Controls, Speed & Quality Toolbar */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
                <Zap className="h-3 w-3 fill-current" />
                {isDirectMp4 ? "Direct HD Stream" : "High-Definition Stream"}
              </span>
              {duration && <span className="text-muted-foreground">· Duration: {duration}</span>}
            </div>

            <div className="flex flex-wrap items-center gap-2">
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

              {/* Multiple Quality Playback Selector */}
              <div className="relative ml-2" ref={qualityMenuRef}>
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

      {/* In-App PDF Document Modal */}
      <Dialog open={Boolean(previewPdf)} onOpenChange={(open) => !open && setPreviewPdf(null)}>
        <DialogContent className="max-w-4xl h-[85vh] p-4 flex flex-col bg-surface border-border">
          <DialogHeader className="flex flex-row items-center justify-between pb-2 pr-6">
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-sm sm:text-base font-semibold truncate">
                {previewPdf?.name ?? "PDF Document"}
              </DialogTitle>
              <p className="text-[11px] text-muted-foreground mt-0.5">In-app document viewer</p>
            </div>
          </DialogHeader>
          <div className="flex-1 w-full h-full min-h-0 bg-surface-2 rounded-lg overflow-hidden border border-border">
            {previewPdf && (
              <iframe
                src={previewPdf.proxyUrl || previewPdf.url}
                className="w-full h-full border-0"
                title={previewPdf.name}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
