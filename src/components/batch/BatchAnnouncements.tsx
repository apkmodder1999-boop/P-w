import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  fetchBatchAnnouncements,
  announcementAttachmentUrl,
  type BatchAnnouncement,
} from "@/lib/api";
import { Loading, ErrorBox, EmptyBox } from "@/components/shell";
import {
  Bell,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  ImageIcon,
} from "lucide-react";

interface BatchAnnouncementsProps {
  batchId: string;
}

export function BatchAnnouncements({ batchId }: BatchAnnouncementsProps) {
  const [page, setPage] = useState(1);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["batch-announcements", batchId, page],
    queryFn: () => fetchBatchAnnouncements(batchId, page),
    staleTime: 2 * 60 * 1000,
  });

  const announcements: BatchAnnouncement[] = data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
            Batch Announcements
          </h2>
          <p className="text-xs text-muted-foreground">
            Official circulars, class updates, and notices from faculty.
          </p>
        </div>

        {/* Page controls */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || isFetching}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40"
            title="Previous Page"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Prev</span>
          </button>
          <span className="rounded-lg border border-border/60 bg-surface/50 px-2.5 py-1 text-xs font-semibold">
            Page {page}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => p + 1)}
            disabled={announcements.length === 0 || isFetching}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40"
            title="Next Page"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {isLoading && <Loading text="Loading batch announcements…" />}
      {error && (
        <ErrorBox
          message={(error as Error).message || "Failed to load announcements for this batch."}
        />
      )}

      {!isLoading && !error && announcements.length === 0 && (
        <EmptyBox
          message={
            page === 1
              ? "No announcements published for this batch yet."
              : "No more announcements on this page."
          }
        />
      )}

      {!isLoading && announcements.length > 0 && (
        <div className="space-y-4">
          {announcements.map((item) => {
            const attUrl = announcementAttachmentUrl(item.attachment);
            const dateStr = item.createdAt || item.scheduleTime;
            const formattedDate = dateStr
              ? new Date(dateStr).toLocaleString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : null;

            return (
              <article
                key={item._id}
                className="card-surface group relative overflow-hidden p-5 transition hover:border-primary/40"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
                      <Bell className="h-3 w-3" />
                      {item.type || "Update"}
                    </span>
                    {item.heading && (
                      <h3 className="text-sm font-semibold text-foreground sm:text-base">
                        {item.heading}
                      </h3>
                    )}
                  </div>

                  {formattedDate && (
                    <time
                      dateTime={dateStr}
                      className="inline-flex items-center gap-1 text-[11px] text-muted-foreground"
                    >
                      <Calendar className="h-3 w-3" />
                      <span>{formattedDate}</span>
                    </time>
                  )}
                </div>

                {/* Announcement text body */}
                <div className="whitespace-pre-line text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {item.announcement}
                </div>

                {/* Attachment if present */}
                {attUrl && (
                  <div className="mt-4 rounded-xl border border-border/70 bg-surface/50 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                        {item.attachment?.name?.match(/\.(jpe?g|png|webp|gif)$/i) ? (
                          <ImageIcon className="h-3.5 w-3.5 text-primary" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 text-primary" />
                        )}
                        <span>Attached Notice</span>
                      </span>
                      <a
                        href={attUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                      >
                        <span>Open full</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {item.attachment?.name?.match(/\.(jpe?g|png|webp|gif)$/i) ||
                    attUrl.includes("ADMIN") ? (
                      <a
                        href={attUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block overflow-hidden rounded-lg border border-border/40"
                      >
                        <img
                          src={attUrl}
                          alt={item.attachment?.name || "Notice attachment"}
                          loading="lazy"
                          className="max-h-96 w-full object-contain bg-black/20"
                        />
                      </a>
                    ) : (
                      <a
                        href={attUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-xs font-medium hover:bg-surface"
                      >
                        <FileText className="h-4 w-4 text-primary" />
                        <span className="truncate">{item.attachment?.name || "View Notice"}</span>
                      </a>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination Footer */}
      {!isLoading && announcements.length > 0 && (
        <div className="flex items-center justify-between border-t border-border/50 pt-4 text-xs text-muted-foreground">
          <span>
            Page {page} • Showing {announcements.length}{" "}
            {announcements.length === 1 ? "item" : "items"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPage((p) => Math.max(1, p - 1));
                window.scrollTo({ top: 180, behavior: "smooth" });
              }}
              disabled={page <= 1 || isFetching}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 font-medium transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous Page
            </button>
            <button
              type="button"
              onClick={() => {
                setPage((p) => p + 1);
                window.scrollTo({ top: 180, behavior: "smooth" });
              }}
              disabled={announcements.length === 0 || isFetching}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 font-medium transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next Page
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
