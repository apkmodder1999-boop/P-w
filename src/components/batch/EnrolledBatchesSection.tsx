import { useState, useMemo } from "react";
import { Link } from "@tanstack/react-router";
import {
  GraduationCap,
  ArrowRight,
  Search,
  BookOpen,
  Calendar,
  Sparkles,
  CheckCircle2,
  Trash2,
} from "lucide-react";
import { useEnrolledBatches, type EnrolledBatch } from "@/lib/enrollment";

interface EnrolledBatchesSectionProps {
  onExploreAllBatches?: () => void;
}

const MONTH_NAMES = [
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

function formatEnrolledDate(timestamp: number): string {
  try {
    const d = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    if (diffHours < 1) return "Enrolled just now";
    if (diffHours < 24) return `Enrolled ${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return "Enrolled yesterday";
    if (diffDays < 7) return `Enrolled ${diffDays} days ago`;
    return `Enrolled ${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  } catch {
    return "Enrolled";
  }
}

export function EnrolledBatchesSection({ onExploreAllBatches }: EnrolledBatchesSectionProps) {
  const { enrolledBatches, unenroll, count } = useEnrolledBatches();
  const [search, setSearch] = useState("");
  const [unenrollConfirmId, setUnenrollConfirmId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return enrolledBatches;
    return enrolledBatches.filter((b) =>
      (
        b.name +
        " " +
        (b.byName ?? "") +
        " " +
        (b.class ? `Class ${b.class}` : "") +
        " " +
        (b.language ?? "")
      )
        .toLowerCase()
        .includes(q),
    );
  }, [enrolledBatches, search]);

  if (count === 0) {
    return (
      <div className="card-surface rounded-2xl border border-dashed border-border p-8 text-center sm:p-12">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <GraduationCap className="h-7 w-7" />
        </div>
        <h3 className="text-base font-bold text-foreground">No Enrolled Batches Yet</h3>
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-muted-foreground">
          You haven&apos;t enrolled in any batches yet. Browse our library of free batches, click{" "}
          <strong className="text-foreground">Enroll Free</strong> on any batch to save it here, and
          track your video lectures and notes easily.
        </p>
        {onExploreAllBatches && (
          <div className="mt-6">
            <button
              type="button"
              onClick={onExploreAllBatches}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90"
            >
              <span>Explore Batches</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Enrolled Batches Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
            <CheckCircle2 className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <span>My Enrolled Batches</span>
              <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-bold text-emerald-500">
                {count} {count === 1 ? "batch" : "batches"}
              </span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Direct access to all your registered classes, lectures, notes & DPPs.
            </p>
          </div>
        </div>

        {count > 2 && (
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search enrolled batches…"
              className="w-full rounded-xl border border-border bg-surface py-2 pl-9 pr-3 text-xs text-foreground placeholder:text-muted-foreground shadow-xs focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="card-surface p-8 text-center text-xs text-muted-foreground">
          No enrolled batch matches &ldquo;{search}&rdquo;.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          {filtered.map((b) => (
            <EnrolledBatchCard
              key={b.id}
              batch={b}
              isConfirmingUnenroll={unenrollConfirmId === b.id}
              onPromptUnenroll={() => setUnenrollConfirmId(b.id)}
              onCancelUnenroll={() => setUnenrollConfirmId(null)}
              onConfirmUnenroll={() => {
                unenroll(b.id);
                setUnenrollConfirmId(null);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function EnrolledBatchCard({
  batch,
  isConfirmingUnenroll,
  onPromptUnenroll,
  onCancelUnenroll,
  onConfirmUnenroll,
}: {
  batch: EnrolledBatch;
  isConfirmingUnenroll: boolean;
  onPromptUnenroll: () => void;
  onCancelUnenroll: () => void;
  onConfirmUnenroll: () => void;
}) {
  return (
    <div className="group card-surface flex flex-col justify-between overflow-hidden transition duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md hover:shadow-primary/5">
      <div>
        {batch.previewImage ? (
          <div className="relative h-44 w-full overflow-hidden bg-surface-2">
            <img
              src={batch.previewImage}
              alt={`${batch.name} cover`}
              loading="lazy"
              className="h-full w-full object-cover transition duration-300 group-hover:scale-102"
            />
            <div className="absolute right-3 top-3 flex items-center gap-1.5 rounded-md bg-emerald-600/90 px-2 py-0.5 text-[11px] font-bold text-white shadow-sm backdrop-blur-xs">
              <CheckCircle2 className="h-3 w-3" />
              <span>Enrolled</span>
            </div>
          </div>
        ) : (
          <div className="relative h-44 w-full bg-gradient-to-br from-primary/10 to-primary/20 flex items-center justify-center text-primary font-bold text-2xl border-b border-border">
            {batch.name.slice(0, 2).toUpperCase()}
            <div className="absolute right-3 top-3 flex items-center gap-1.5 rounded-md bg-emerald-600/90 px-2 py-0.5 text-[11px] font-bold text-white shadow-sm backdrop-blur-xs">
              <CheckCircle2 className="h-3 w-3" />
              <span>Enrolled</span>
            </div>
          </div>
        )}

        <div className="p-5">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
            <span>{batch.language ?? "Hinglish"}</span>
            {batch.class && (
              <>
                <span className="text-border">·</span>
                <span>Class {batch.class}</span>
              </>
            )}
            <span className="text-border">·</span>
            <span suppressHydrationWarning className="text-emerald-500 font-semibold">
              {formatEnrolledDate(batch.enrolledAt)}
            </span>
          </div>

          <h3 className="text-base font-bold text-foreground group-hover:text-primary transition leading-snug">
            {batch.name}
          </h3>

          {batch.byName && (
            <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground leading-relaxed">
              {batch.byName}
            </p>
          )}
        </div>
      </div>

      <div className="border-t border-border bg-surface-2/40 px-5 py-3.5 flex items-center justify-between gap-3">
        {isConfirmingUnenroll ? (
          <div className="flex items-center gap-2 w-full justify-between">
            <span className="text-xs font-medium text-rose-500">Unenroll from this batch?</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onConfirmUnenroll}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-rose-700 transition"
              >
                Yes, unenroll
              </button>
              <button
                type="button"
                onClick={onCancelUnenroll}
                className="rounded-lg border border-border bg-surface px-2 py-1 text-xs font-medium text-foreground hover:bg-surface-2 transition"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={onPromptUnenroll}
              title="Unenroll from batch"
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-rose-500 transition"
            >
              <Trash2 className="h-3 w-3" />
              <span className="hidden sm:inline">Unenroll</span>
            </button>

            <Link
              to="/batches/$batchId"
              params={{ batchId: batch.id }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-xs transition hover:bg-primary/90 active:scale-98"
            >
              <span>Continue Learning</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Compact horizontal carousel / quick-access bar shown on the All Batches page
 * when the student has enrolled in batches, allowing 1-click continuation!
 */
export function EnrolledBatchesQuickBar({ onViewAllEnrolled }: { onViewAllEnrolled: () => void }) {
  const { enrolledBatches, count } = useEnrolledBatches();

  if (count === 0) return null;

  return (
    <div className="mb-8 rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/5 via-surface to-primary/5 p-4 sm:p-5 shadow-xs">
      <div className="flex items-center justify-between mb-3.5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500">
            <CheckCircle2 className="h-3.5 w-3.5" />
          </span>
          <span className="text-xs font-bold uppercase tracking-wider text-foreground">
            My Enrolled Batches ({count})
          </span>
        </div>
        <button
          type="button"
          onClick={onViewAllEnrolled}
          className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
        >
          <span>View All Enrolled</span>
          <ArrowRight className="h-3 w-3" />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {enrolledBatches.slice(0, 3).map((b) => (
          <Link
            key={b.id}
            to="/batches/$batchId"
            params={{ batchId: b.id }}
            className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3 transition hover:border-primary/50 hover:bg-surface-2 group"
          >
            {b.previewImage ? (
              <img
                src={b.previewImage}
                alt={b.name}
                className="h-12 w-12 rounded-lg object-cover flex-none bg-surface-2"
              />
            ) : (
              <div className="flex h-12 w-12 flex-none items-center justify-center rounded-lg bg-primary/10 text-primary font-bold text-sm">
                {b.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h4 className="truncate text-xs font-bold text-foreground group-hover:text-primary transition">
                {b.name}
              </h4>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {b.class ? `Class ${b.class} · ` : ""}
                {b.language ?? "Hinglish"}
              </p>
            </div>
            <ArrowRight className="h-3.5 w-3.5 flex-none text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition" />
          </Link>
        ))}
      </div>
    </div>
  );
}
