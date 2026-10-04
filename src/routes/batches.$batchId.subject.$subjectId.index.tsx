import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { fetchBatchDetails, fetchTopics } from "@/lib/api";
import { Shell, PageTitle, Crumbs, Loading, ErrorBox, EmptyBox } from "@/components/shell";

export const Route = createFileRoute("/batches/$batchId/subject/$subjectId/")({
  head: () => ({
    meta: [
      { title: "Subject topics — PHYSICS WALLAH" },
      { name: "description", content: "Chapter-wise topics with lectures, notes, DPPs and tests." },
      { property: "og:title", content: "Subject topics — PHYSICS WALLAH" },
      { property: "og:description", content: "Open a chapter to watch lectures or view PDFs." },
    ],
  }),
  component: SubjectPage,
});

function SubjectPage() {
  const { batchId, subjectId } = Route.useParams();
  const batch = useQuery({
    queryKey: ["batch", batchId],
    queryFn: () => fetchBatchDetails(batchId),
  });

  const subject = batch.data?.subjects?.find(
    (s) => s._id === subjectId || s.subjectId === subjectId,
  );
  const altSubjectId = subject?._id === subjectId ? subject?.subjectId : subject?._id;

  const { data, isLoading, error } = useQuery({
    queryKey: ["topics", batchId, subjectId, altSubjectId],
    queryFn: async () => {
      const primary = await fetchTopics(batchId, subjectId);
      if (primary && primary.length > 0) return primary;
      if (altSubjectId) {
        const secondary = await fetchTopics(batchId, altSubjectId);
        if (secondary && secondary.length > 0) return secondary;
      }
      return [];
    },
  });

  const topics = data ?? [];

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
            label: batch.data?.name ?? "Batch",
            to: (
              <Link to="/batches/$batchId" params={{ batchId }} className="hover:text-foreground">
                {batch.data?.name ?? "Batch"}
              </Link>
            ),
          },
          { label: subject?.subject ?? "Subject" },
        ]}
      />
      <PageTitle
        title={subject?.subject ?? "Chapters"}
        subtitle="Select a chapter to open its content."
      />

      {isLoading && <Loading />}
      {error && <ErrorBox message={(error as Error).message} />}
      {!isLoading && !error && topics.length === 0 && (
        <EmptyBox message="No chapters published yet." />
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {topics.map((t) => (
          <Link
            key={t._id}
            to="/batches/$batchId/subject/$subjectId/topic/$topicId"
            params={{ batchId, subjectId, topicId: t._id }}
            search={{ name: t.name, slug: t.slug }}
            className="card-surface flex items-center justify-between gap-3 p-4 transition hover:bg-surface-2"
          >
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold">{t.name}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {t.videos ?? 0} videos · {t.notes ?? 0} notes · {t.exercises ?? 0} DPPs
              </p>
            </div>
            <span className="text-muted-foreground">›</span>
          </Link>
        ))}
      </div>
    </Shell>
  );
}
