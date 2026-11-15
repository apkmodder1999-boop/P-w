import { createFileRoute, Link } from "@tanstack/react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  FileText,
  Clock,
  HelpCircle,
  Award,
  Play,
  Calendar,
  AlertCircle,
  RefreshCw,
  Eye,
  Download,
  Loader2,
} from "lucide-react";
import {
  fetchTopicContentPage,
  itemAttachments,
  attachmentUrl,
  attachmentProxyUrl,
  extractVideoId,
  type ContentType,
  type ContentItem,
} from "@/lib/api";
import { recordDocumentStudied } from "@/lib/xp";
import { Shell, PageTitle, Crumbs, Loading, ErrorBox, EmptyBox } from "@/components/shell";
import { PdfOptionsDialog, type PdfItem } from "@/components/pdf/PdfOptionsDialog";

const TABS: { key: ContentType; label: string }[] = [
  { key: "Videos", label: "Lectures" },
  { key: "DppVideos", label: "DPP Videos" },
  { key: "notes", label: "Notes" },
  { key: "DppNotes", label: "DPPs" },
  { key: "Test", label: "Tests" },
];

export const Route = createFileRoute("/batches/$batchId/subject/$subjectId/topic/$topicId/")({
  validateSearch: (search: Record<string, unknown>) => ({
    name: typeof search["name"] === "string" ? (search["name"] as string) : undefined,
    slug: typeof search["slug"] === "string" ? (search["slug"] as string) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Chapter content — PHYSICS WALLAH" },
      {
        name: "description",
        content: "Lectures, DPP videos, notes, DPP PDFs and online tests for this chapter.",
      },
      { property: "og:title", content: "Chapter content — PHYSICS WALLAH" },
      {
        property: "og:description",
        content:
          "Watch lectures, DPP video solutions, view chapter PDFs, or attempt practice tests.",
      },
    ],
  }),
  component: TopicPage,
});

function TopicPage() {
  const { batchId, subjectId, topicId } = Route.useParams();
  const { name, slug } = Route.useSearch();
  const initialTab: ContentType =
    name?.toLowerCase().includes("pdf") ||
    name?.toLowerCase().includes("note") ||
    name?.toLowerCase().includes("book") ||
    name?.toLowerCase().includes("sheet")
      ? "notes"
      : name?.toLowerCase().includes("dpp video")
        ? "DppVideos"
        : name?.toLowerCase().includes("dpp")
          ? "DppNotes"
          : "Videos";
  const [tab, setTab] = useState<ContentType>(initialTab);
  const [previewPdf, setPreviewPdf] = useState<PdfItem | null>(null);

  const { data, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useInfiniteQuery({
      queryKey: ["content", batchId, subjectId, topicId, tab, slug],
      initialPageParam: 1,
      queryFn: ({ pageParam }) =>
        fetchTopicContentPage(batchId, subjectId, tab, topicId, pageParam, name, slug),
      getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    });

  const items = useMemo(() => {
    const flat = data?.pages.flatMap((p) => p.items) ?? [];
    const seen = new Set<string>();
    return flat.filter((item) => {
      const id = item._id || item.id;
      if (!id) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [data]);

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
            label: "Subject",
            to: (
              <Link
                to="/batches/$batchId/subject/$subjectId"
                params={{ batchId, subjectId }}
                className="hover:text-foreground"
              >
                Subject
              </Link>
            ),
          },
          { label: name ?? "Chapter" },
        ]}
      />
      <PageTitle title={name ?? "Chapter"} />

      <div className="mb-6 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={
              "rounded-full px-4 py-1.5 text-xs font-medium transition " +
              (tab === t.key
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-surface text-muted-foreground hover:text-foreground")
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {isLoading && <Loading />}
      {error && (
        <div className="mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/20 text-amber-400">
            <AlertCircle className="h-5 w-5" />
          </div>
          <h3 className="text-sm font-semibold text-foreground">
            Upstream Server Session Expired (HTTP 401)
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
            {(error as Error).message}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition hover:bg-primary/90"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        </div>
      )}
      {!isLoading && !error && items.length === 0 && (
        <EmptyBox message={`No ${tab.toLowerCase()} published for this chapter yet.`} />
      )}

      <div
        className={
          tab === "notes" || tab === "DppNotes"
            ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            : "grid gap-3"
        }
      >
        {items.map((item, i) => {
          if (tab === "Videos" || tab === "DppVideos") {
            return (
              <VideoRow
                key={`${item._id}-${i}`}
                item={item}
                batchId={batchId}
                subjectId={subjectId}
                topicId={topicId}
              />
            );
          }
          if (tab === "Test") {
            return (
              <TestCard
                key={`${item._id}-${i}`}
                item={item}
                batchId={batchId}
                subjectId={subjectId}
                topicId={topicId}
                onPreviewPdf={(pdf) => {
                  recordDocumentStudied(pdf.url, pdf.name);
                  setPreviewPdf(pdf);
                }}
              />
            );
          }
          return (
            <DocRow
              key={`${item._id}-${i}`}
              item={item}
              onPreviewPdf={(pdf) => {
                recordDocumentStudied(pdf.url, pdf.name);
                setPreviewPdf(pdf);
              }}
            />
          );
        })}
      </div>

      {/* Load More Pagination Button */}
      {hasNextPage && (
        <div className="mt-7 flex justify-center">
          <button
            type="button"
            onClick={() => fetchNextPage()}
            disabled={isFetchingNextPage}
            className="inline-flex min-w-[140px] items-center justify-center gap-2 rounded-lg border border-border bg-surface px-6 py-2.5 text-sm font-medium text-foreground transition hover:border-primary hover:bg-surface-2 disabled:opacity-60 cursor-pointer"
          >
            {isFetchingNextPage ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading...</span>
              </>
            ) : (
              <span>Load More</span>
            )}
          </button>
        </div>
      )}

      {/* PDF Options Dialog: Save PDF & Open Direct */}
      <PdfOptionsDialog pdf={previewPdf} onClose={() => setPreviewPdf(null)} />
    </Shell>
  );
}

function VideoRow({
  item,
  batchId,
  subjectId,
  topicId,
}: {
  item: ContentItem;
  batchId: string;
  subjectId: string;
  topicId: string;
}) {
  // Strictly use top-level lecture item._id (data._id) as primary lectureId
  const lectureId = item._id || item.id;
  const videoDetailsId = item.videoDetails?._id || item.videoDetails?.id;
  const fallbackStreamUrl =
    item.url ||
    item.videoDetails?.videoUrl ||
    (videoDetailsId ? `https://apipw.cc.cd/stream/${videoDetailsId}/video.mp4` : undefined);
  const thumb = item.videoDetails?.image || item.image;
  const title = item.topic || item.name || item.videoDetails?.name || "Lecture Video";
  const duration = item.videoDetails?.duration || item.duration;
  const status = item.videoDetails?.status || item.status;

  return (
    <div className="card-surface group flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3 transition hover:bg-surface-2">
      <Link
        to="/batches/$batchId/subject/$subjectId/topic/$topicId/lecture/$lectureId"
        params={{ batchId, subjectId, topicId, lectureId }}
        search={{
          videoId: videoDetailsId,
          title: item.topic || item.name,
          fallbackUrl: fallbackStreamUrl,
        }}
        className="flex items-center gap-4 min-w-0 flex-1"
      >
        {thumb ? (
          <div className="relative h-20 w-32 flex-none overflow-hidden rounded-lg">
            <img
              src={thumb}
              alt={title}
              loading="lazy"
              className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
            />
            <div className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition duration-200 group-hover:opacity-100">
              <Play className="h-6 w-6 fill-current text-white drop-shadow" />
            </div>
          </div>
        ) : (
          <div className="grid h-20 w-32 flex-none place-items-center rounded-lg bg-surface-2 text-xl text-primary transition duration-200 group-hover:scale-105">
            <Play className="h-6 w-6 fill-current" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 text-sm font-semibold transition group-hover:text-primary">
            {title}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {duration && <span>{duration}</span>}
            {status && !duration && <span>{status}</span>}
            {item.startTime && <span>· {new Date(item.startTime).toLocaleDateString()}</span>}
            <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
              HD Video
            </span>
          </div>
        </div>
      </Link>

      <div className="flex items-center gap-2 self-end sm:self-center pr-1">
        <Link
          to="/batches/$batchId/subject/$subjectId/topic/$topicId/lecture/$lectureId"
          params={{ batchId, subjectId, topicId, lectureId }}
          search={{
            videoId: videoDetailsId,
            title: item.topic || item.name,
            fallbackUrl: fallbackStreamUrl,
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow transition hover:bg-primary/90"
        >
          <Play className="h-3 w-3 fill-current" />
          <span>Play Video</span>
        </Link>
      </div>
    </div>
  );
}

function TestCard({
  item,
  batchId,
  subjectId,
  topicId,
  onPreviewPdf,
}: {
  item: ContentItem;
  batchId: string;
  subjectId: string;
  topicId: string;
  onPreviewPdf?: (pdf: { name: string; url: string; proxyUrl: string }) => void;
}) {
  const title = item.name ?? item.topic ?? "Online Test";
  const files = itemAttachments(item);
  const questions = item.totalQuestions ?? 0;
  const marks = item.totalMarks ?? 0;
  const duration = item.maxDuration ?? 60;
  const mode = item.modeType ?? "Online";

  // Check if item is a video-based test discussion/solution or interactive test
  const isVideoItem =
    item.isVideoLecture || !!item.videoDetails?.videoUrl || !!extractVideoId(item.url);

  return (
    <div className="card-surface relative overflow-hidden p-5 transition hover:border-primary/40">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
              <Award className="h-3.5 w-3.5" />
              {isVideoItem ? "Video Test Solution" : `${mode} Test`}
            </span>
            {item.type && (
              <span className="rounded-md border border-border bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                {item.type}
              </span>
            )}
          </div>

          <h2 className="text-base font-bold text-foreground leading-snug">{title}</h2>

          {/* Test Metrics Grid */}
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground pt-1">
            {questions > 0 && (
              <div className="flex items-center gap-1.5">
                <HelpCircle className="h-3.5 w-3.5 text-primary" />
                <span>{questions} Questions</span>
              </div>
            )}
            {marks > 0 && (
              <div className="flex items-center gap-1.5">
                <Award className="h-3.5 w-3.5 text-amber-500" />
                <span>{marks} Marks</span>
              </div>
            )}
            {duration > 0 && (
              <div className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-blue-500" />
                <span>{duration} Mins</span>
              </div>
            )}
            {item.startTime && (
              <div className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                <span>{new Date(item.startTime).toLocaleDateString()}</span>
              </div>
            )}
          </div>

          {item.infoMessage && (
            <p className="text-[11px] text-muted-foreground/80 leading-relaxed max-w-xl">
              {item.infoMessage}
            </p>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
          {isVideoItem ? (
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <Link
                to="/batches/$batchId/subject/$subjectId/topic/$topicId/lecture/$lectureId"
                params={{ batchId, subjectId, topicId, lectureId: item._id }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-2.5 text-xs font-bold text-primary-foreground shadow transition hover:opacity-90 flex-1 sm:flex-initial"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Watch Solution</span>
              </Link>
            </div>
          ) : item.slug ? (
            <a
              href={`https://pw.live/test-series/${item.slug}`}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground shadow transition hover:opacity-90 w-full sm:w-auto"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{item.tag2 ?? "Start Test"}</span>
            </a>
          ) : null}

          {files.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {files.map((f, i) => (
                <div key={`${f.url}-${i}`} className="inline-flex items-center gap-1">
                  {onPreviewPdf && (
                    <button
                      type="button"
                      onClick={() => onPreviewPdf(f)}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs font-medium text-foreground transition hover:bg-surface hover:text-primary cursor-pointer"
                    >
                      <Eye className="h-3 w-3 text-primary" />
                      <span>
                        {f.name.toLowerCase().endsWith(".pdf") ? "Question Paper" : f.name}
                      </span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function formatUploadedDate(dateStr?: string) {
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

function DocRow({
  item,
  onPreviewPdf,
}: {
  item: ContentItem;
  onPreviewPdf?: (pdf: { name: string; url: string; proxyUrl: string }) => void;
}) {
  const [downloadingIdx, setDownloadingIdx] = useState<number | null>(null);
  const fallbackTitle = (item.topic || item.name || "Class Notes").trim();
  const dateText = formatUploadedDate(item.startTime || item.date);

  const handleDirectDownload = async (file: { title: string; url: string }, idx: number) => {
    if (!file.url || downloadingIdx !== null) return;
    recordDocumentStudied(file.url, file.title);
    setDownloadingIdx(idx);
    const cleanName = file.title
      .replace(/[/\\?%*:|"<>#]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const filename = cleanName.toLowerCase().endsWith(".pdf")
      ? cleanName
      : `${cleanName || "Class_Notes"}.pdf`;

    try {
      const response = await fetch(file.url, { mode: "cors" });
      if (!response.ok) throw new Error("Fetch failed");
      const blob = await response.blob();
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
      a.href = file.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setDownloadingIdx(null);
    }
  };

  // Collect all files from homeworkIds and attachmentIds
  const allFiles: { name: string; url: string; proxyUrl: string; title: string }[] = [];

  for (const hw of item.homeworkIds ?? []) {
    const hwTitle = (hw.topic || fallbackTitle).trim();
    for (const a of hw.attachmentIds ?? []) {
      const url = attachmentUrl(a);
      if (url) {
        allFiles.push({
          name: a.name || hwTitle,
          title: hwTitle,
          url,
          proxyUrl: attachmentProxyUrl(url),
        });
      }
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
      allFiles.push({
        name: hwTitle,
        title: hwTitle,
        url: directHwUrl,
        proxyUrl: attachmentProxyUrl(directHwUrl),
      });
    }
  }

  for (const a of item.attachmentIds ?? []) {
    const url = attachmentUrl(a);
    if (url) {
      allFiles.push({
        name: a.name || fallbackTitle,
        title: fallbackTitle,
        url,
        proxyUrl: attachmentProxyUrl(url),
      });
    }
  }

  if (allFiles.length === 0) {
    const singleUrl = item.url;
    if (singleUrl && /^https?:\/\//i.test(singleUrl)) {
      allFiles.push({
        name: fallbackTitle,
        title: fallbackTitle,
        url: singleUrl,
        proxyUrl: attachmentProxyUrl(singleUrl),
      });
    }
  }

  if (allFiles.length === 0) {
    return (
      <div className="card-surface flex flex-col justify-between p-4 min-h-[145px] border border-border/60 rounded-xl">
        <div>
          <h3 className="line-clamp-2 text-sm font-bold text-foreground leading-snug">
            {fallbackTitle}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">{dateText}</p>
        </div>
        <div className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground/60 border-t border-border/40 pt-3">
          <Clock className="h-3.5 w-3.5" />
          <span>Notes not uploaded yet</span>
        </div>
      </div>
    );
  }

  return (
    <>
      {allFiles.map((f, idx) => (
        <div
          key={`${f.url}-${idx}`}
          className="card-surface flex flex-col justify-between p-4 min-h-[145px] border border-border/60 rounded-xl transition hover:border-primary/40 hover:-translate-y-0.5"
        >
          <div>
            <h3
              className="line-clamp-2 text-sm font-bold text-foreground leading-snug"
              title={f.title}
            >
              {f.title}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">{dateText}</p>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-border/40 pt-3">
            <button
              type="button"
              onClick={() => onPreviewPdf?.(f)}
              title="View Document"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-border/80 bg-surface-2 text-muted-foreground transition hover:border-primary hover:text-foreground hover:bg-surface-3 cursor-pointer"
            >
              <FileText className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => handleDirectDownload(f, idx)}
              disabled={downloadingIdx === idx}
              title="Download Document"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-border/80 bg-surface-2 text-muted-foreground transition hover:border-primary hover:text-foreground hover:bg-surface-3 disabled:opacity-60 cursor-pointer"
            >
              {downloadingIdx === idx ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      ))}
    </>
  );
}
