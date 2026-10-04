import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  FileText,
  Clock,
  HelpCircle,
  Award,
  Play,
  Calendar,
  BookOpen,
  AlertCircle,
  Terminal,
  RefreshCw,
  Eye,
} from "lucide-react";
import {
  fetchTopicContent,
  itemAttachments,
  attachmentUrl,
  attachmentProxyUrl,
  buildPimaxerStreamUrl,
  extractVideoId,
  type ContentType,
  type ContentItem,
} from "@/lib/api";
import { Shell, PageTitle, Crumbs, Loading, ErrorBox, EmptyBox } from "@/components/shell";
import { ApiInspectorButton, ApiInspectorModal } from "@/components/ApiInspectorModal";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const TABS: { key: ContentType; label: string }[] = [
  { key: "Videos", label: "Lectures" },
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
        content: "Lectures, notes, DPP PDFs and online tests for this chapter.",
      },
      { property: "og:title", content: "Chapter content — PHYSICS WALLAH" },
      {
        property: "og:description",
        content: "Watch lectures, view chapter PDFs, or attempt practice tests.",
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
      : name?.toLowerCase().includes("dpp")
        ? "DppNotes"
        : "Videos";
  const [tab, setTab] = useState<ContentType>(initialTab);
  const [isApiModalOpen, setIsApiModalOpen] = useState(false);
  const [previewPdf, setPreviewPdf] = useState<{
    name: string;
    url: string;
    proxyUrl: string;
  } | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["content", batchId, subjectId, topicId, tab, slug],
    queryFn: () => fetchTopicContent(batchId, subjectId, tab, topicId, name, slug),
  });

  const items = data ?? [];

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
      <PageTitle title={name ?? "Chapter"}>
        <ApiInspectorButton onClick={() => setIsApiModalOpen(true)} itemCount={items.length} />
      </PageTitle>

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
              onClick={() => setIsApiModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-surface-2"
            >
              <Terminal className="h-3.5 w-3.5 text-primary" />
              Inspect Endpoint & Response
            </button>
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

      <div className="grid gap-3">
        {items.map((item, i) => {
          if (tab === "Videos") {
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
                onPreviewPdf={(pdf) => setPreviewPdf(pdf)}
              />
            );
          }
          return (
            <DocRow
              key={`${item._id}-${i}`}
              item={item}
              onPreviewPdf={(pdf) => setPreviewPdf(pdf)}
            />
          );
        })}
      </div>

      {/* PDF In-App Preview Dialog */}
      <Dialog open={!!previewPdf} onOpenChange={(open) => !open && setPreviewPdf(null)}>
        <DialogContent className="max-w-4xl w-[95vw] h-[85vh] p-4 sm:p-6 flex flex-col gap-3">
          <DialogHeader className="flex flex-row items-center justify-between pb-2 border-b border-border">
            <div className="min-w-0 flex-1 pr-4">
              <DialogTitle className="text-sm sm:text-base font-semibold truncate">
                {previewPdf?.name ?? "PDF Document"}
              </DialogTitle>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Streamed via secure same-origin proxy
              </p>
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

      <ApiInspectorModal
        isOpen={isApiModalOpen}
        onClose={() => setIsApiModalOpen(false)}
        batchId={batchId}
        subjectId={subjectId}
        topicId={topicId}
        topicName={name}
        currentTab={tab}
        items={items}
        isLoading={isLoading}
      />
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
  const thumb = item.videoDetails?.image;

  return (
    <div className="card-surface group flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3 transition hover:bg-surface-2">
      <Link
        to="/batches/$batchId/subject/$subjectId/topic/$topicId/lecture/$lectureId"
        params={{ batchId, subjectId, topicId, lectureId: item._id }}
        className="flex items-center gap-4 min-w-0 flex-1"
      >
        {thumb ? (
          <div className="relative h-20 w-32 flex-none overflow-hidden rounded-lg">
            <img
              src={thumb}
              alt={item.topic ?? "Lecture"}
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
            {item.topic ?? item.videoDetails?.name ?? item.name}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {item.videoDetails?.duration && <span>{item.videoDetails.duration}</span>}
            {item.status && !item.videoDetails?.duration && <span>{item.status}</span>}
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
          params={{ batchId, subjectId, topicId, lectureId: item._id }}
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

function DocRow({
  item,
  onPreviewPdf,
}: {
  item: ContentItem;
  onPreviewPdf?: (pdf: { name: string; url: string; proxyUrl: string }) => void;
}) {
  // If this item contains an array of individual homework books / PDFs
  const homeworks =
    item.homeworkIds?.filter((h) => (h.attachmentIds && h.attachmentIds.length > 0) || h.topic) ??
    [];

  if (homeworks.length > 0) {
    return (
      <div className="space-y-3">
        {homeworks.map((hw, idx) => {
          const hwFiles: { name: string; url: string; proxyUrl: string }[] = [];
          for (const a of hw.attachmentIds ?? []) {
            const url = attachmentUrl(a);
            if (url) {
              hwFiles.push({
                name: a.name ?? hw.topic ?? "Document",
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
            hwFiles.push({
              name: hw.topic ?? "Document",
              url: directHwUrl,
              proxyUrl: attachmentProxyUrl(directHwUrl),
            });
          }

          const title = hw.topic ?? hwFiles[0]?.name ?? "Notes";

          return (
            <div
              key={hw._id ?? `${item._id}-hw-${idx}`}
              className="card-surface p-4 transition hover:border-primary/30"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-semibold text-foreground leading-snug">{title}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {hw.note && <span>{hw.note}</span>}
                    {item.startTime && (
                      <span>· {new Date(item.startTime).toLocaleDateString()}</span>
                    )}
                  </div>
                </div>
                <BookOpen className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
              </div>

              {hwFiles.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {hwFiles.map((f, i) => (
                    <div key={`${f.url}-${i}`} className="inline-flex items-center gap-1">
                      {onPreviewPdf && (
                        <button
                          type="button"
                          onClick={() => onPreviewPdf(f)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow transition hover:opacity-90 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>{f.name.toLowerCase().endsWith(".pdf") ? "Open PDF" : f.name}</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground/75">
                  <Clock className="h-3.5 w-3.5 text-muted-foreground/50 shrink-0" />
                  <span>Notes not uploaded yet by instructor for this session</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  const files = itemAttachments(item);
  const title =
    item.topic ?? item.name ?? item.homeworkIds?.[0]?.topic ?? item.videoDetails?.name ?? "Notes";

  return (
    <div className="card-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {item.startTime ? new Date(item.startTime).toLocaleDateString() : item.status}
          </p>
        </div>
        <BookOpen className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
      </div>

      {files.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {files.map((f, i) => (
            <div key={`${f.url}-${i}`} className="inline-flex items-center gap-1">
              {onPreviewPdf && (
                <button
                  type="button"
                  onClick={() => onPreviewPdf(f)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow transition hover:opacity-90 cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{f.name.toLowerCase().endsWith(".pdf") ? "Open PDF" : f.name}</span>
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground/75">
          <Clock className="h-3.5 w-3.5 text-muted-foreground/50 shrink-0" />
          <span>Notes not uploaded yet by instructor for this session</span>
        </div>
      )}
    </div>
  );
}
