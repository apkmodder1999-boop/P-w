import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { fetchBatchDetails, subjectImage } from "@/lib/api";
import { Shell, PageTitle, Crumbs, Loading, ErrorBox, EmptyBox } from "@/components/shell";
import { BatchAnnouncements } from "@/components/batch/BatchAnnouncements";
import { BookOpen, Search, ArrowRight, User } from "lucide-react";

export const Route = createFileRoute("/batches/$batchId/")({
  head: () => ({
    meta: [
      { title: "Batch Subjects — PHYSICS WALLAH PW by LEARN TOPPER" },
      {
        name: "description",
        content: "Explore all subjects, chapters, lectures, and DPP materials inside this batch.",
      },
      { property: "og:title", content: "Batch Subjects — PHYSICS WALLAH PW by LEARN TOPPER" },
      {
        property: "og:description",
        content: "Explore all subjects, chapters, lectures, and DPP materials inside this batch.",
      },
    ],
  }),
  component: BatchPage,
});

function BatchPage() {
  const { batchId } = Route.useParams();
  const [filter, setFilter] = useState("");

  const { data, isLoading, error } = useQuery({
    queryKey: ["batch", batchId],
    queryFn: () => fetchBatchDetails(batchId),
  });

  const allSubjects = useMemo(() => data?.subjects ?? [], [data?.subjects]);

  const filteredSubjects = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return allSubjects;
    return allSubjects.filter((s) => s.subject?.toLowerCase().includes(q));
  }, [allSubjects, filter]);

  return (
    <Shell>
      <Crumbs
        items={[
          {
            label: "Batches",
            to: (
              <Link to="/" className="hover:text-primary transition">
                Batches
              </Link>
            ),
          },
          { label: data?.name ?? "Batch" },
        ]}
      />

      <PageTitle
        title={data?.name ?? "Batch Subjects"}
        subtitle={
          data?.byName ??
          "Select a subject below to explore chapters, watch video lectures, and access study materials."
        }
      />

      {isLoading && <Loading text="Loading batch subjects…" />}
      {error && <ErrorBox message={(error as Error).message} />}

      {!isLoading && !error && (
        <div className="space-y-6">
          {/* Subjects Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border pb-4">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <BookOpen className="h-4 w-4" />
              </span>
              <span className="text-sm font-bold text-foreground">
                Subjects Available ({allSubjects.length})
              </span>
            </div>

            {allSubjects.length > 3 && (
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filter subjects…"
                  className="w-full rounded-xl border border-border bg-surface py-2 pl-9 pr-3 text-xs text-foreground placeholder:text-muted-foreground shadow-xs focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
            )}
          </div>

          {filteredSubjects.length === 0 && <EmptyBox message="No subjects found in this batch." />}

          {/* Subjects Grid */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredSubjects.map((s) => {
              const img = subjectImage(s);
              const teacher = s.teacherIds?.[0];
              const teacherName =
                typeof teacher === "string"
                  ? teacher
                  : teacher?.firstName
                    ? `${teacher.firstName} ${teacher.lastName ?? ""}`.trim()
                    : undefined;

              return (
                <Link
                  key={s._id}
                  to="/batches/$batchId/subject/$subjectId"
                  params={{ batchId, subjectId: s._id }}
                  className="group card-surface flex items-center justify-between gap-4 p-4.5 transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md hover:shadow-primary/5"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    {img ? (
                      <img
                        src={img}
                        alt={s.subject}
                        loading="lazy"
                        className="h-13 w-13 rounded-xl object-cover bg-surface-2 flex-none border border-border"
                      />
                    ) : (
                      <div className="grid h-13 w-13 flex-none place-items-center rounded-xl bg-primary/10 border border-primary/20 text-primary font-bold text-base">
                        {s.subject?.[0] ?? "S"}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-sm font-bold text-foreground group-hover:text-primary transition">
                        {s.subject}
                      </h2>
                      {teacherName && (
                        <p className="mt-1 flex items-center gap-1 truncate text-xs text-muted-foreground font-medium">
                          <User className="h-3 w-3 text-muted-foreground flex-none" />
                          <span className="truncate">{teacherName}</span>
                        </p>
                      )}
                      {!teacherName && (
                        <p className="mt-1 text-[11px] text-primary font-medium">
                          Tap to view chapters
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-surface-2 text-muted-foreground transition group-hover:bg-primary group-hover:text-primary-foreground">
                    <ArrowRight className="h-4 w-4" />
                  </div>
                </Link>
              );
            })}
          </div>

          <div className="pt-8 border-t border-border">
            <BatchAnnouncements batchId={batchId} />
          </div>
        </div>
      )}
    </Shell>
  );
}
