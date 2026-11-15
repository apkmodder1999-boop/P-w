import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Search, Sparkles, ArrowRight, BookOpen, CheckCircle2, GraduationCap } from "lucide-react";
import { fetchBatches } from "@/lib/api";
import { Shell, PageTitle, Loading, ErrorBox, EmptyBox } from "@/components/shell";
import { EnrollButton } from "@/components/batch/EnrollButton";
import {
  EnrolledBatchesSection,
  EnrolledBatchesQuickBar,
} from "@/components/batch/EnrolledBatchesSection";
import { useEnrolledBatches } from "@/lib/enrollment";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "PHYSICS WALLAH PW by LEARN TOPPER" },
      {
        name: "description",
        content:
          "Browse study batches, stream video lectures, and access chapter notes and DPPs instantly.",
      },
      { property: "og:title", content: "PHYSICS WALLAH PW by LEARN TOPPER" },
      {
        property: "og:description",
        content:
          "Browse study batches, stream video lectures, and access chapter notes and DPPs instantly.",
      },
    ],
  }),
  component: BatchesPage,
});

const PAGE = 24;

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

function formatBatchDate(dateStr?: string): string {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  } catch {
    return dateStr;
  }
}

function BatchesPage() {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(PAGE);

  // Tab State: "all" or "enrolled" - initial SSR/hydration render is consistently "all"
  const [activeTab, setActiveTab] = useState<"all" | "enrolled">("all");

  const { isEnrolled, count: enrolledCount, isMounted } = useEnrolledBatches();

  const { data, isLoading, error } = useQuery({
    queryKey: ["batches"],
    queryFn: fetchBatches,
    staleTime: 10 * 60 * 1000,
  });

  // On client mount, check URL query param and listen to tab events
  useEffect(() => {
    if (typeof window !== "undefined") {
      const param = new URLSearchParams(window.location.search).get("tab");
      if (param === "enrolled") {
        setActiveTab("enrolled");
      }
    }

    const handleTabEvent = (e: Event) => {
      const custom = e as CustomEvent<{ tab?: "all" | "enrolled" }>;
      if (custom.detail?.tab) {
        setActiveTab(custom.detail.tab);
      }
    };

    const handlePopState = () => {
      const param = new URLSearchParams(window.location.search).get("tab");
      setActiveTab(param === "enrolled" ? "enrolled" : "all");
    };

    window.addEventListener("pw:navigate_tab", handleTabEvent);
    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("pw:navigate_tab", handleTabEvent);
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  const handleSwitchTab = (tab: "all" | "enrolled") => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (tab === "enrolled") {
        url.searchParams.set("tab", "enrolled");
      } else {
        url.searchParams.delete("tab");
      }
      window.history.pushState({}, "", url.toString());
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(q);
      setVisible(PAGE);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const all = data ?? [];
    if (!needle) return all;
    return all.filter((b) =>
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
        .includes(needle),
    );
  }, [data, query]);

  const batches = filtered.slice(0, visible);

  return (
    <Shell>
      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
        <Sparkles className="h-3.5 w-3.5 text-primary" />
        <span>PHYSICS WALLAH PW by LEARN TOPPER</span>
      </div>
      <PageTitle
        title={activeTab === "enrolled" ? "My Enrolled Batches" : "Explore Batches"}
        subtitle={
          activeTab === "enrolled"
            ? "Your registered courses and study batches. Continue learning from where you left off."
            : "Browse all completed and active batches, full lectures, notes, and DPPs."
        }
      />

      {/* Main Tab Switcher: All Batches vs Enrolled Batches */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2.5 border-b border-border pb-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleSwitchTab("all")}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition shrink-0 ${
              activeTab === "all"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-surface-2 hover:text-foreground"
            }`}
          >
            <BookOpen className="h-3 w-3" />
            <span>All Batches</span>
            {data && data.length > 0 && (
              <span
                className={`ml-1 rounded-full px-1.5 py-0.2 text-[9px] font-bold ${
                  activeTab === "all"
                    ? "bg-white/20 text-white"
                    : "bg-surface-2 text-muted-foreground"
                }`}
              >
                {data.length.toLocaleString("en-IN")}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleSwitchTab("enrolled")}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition shrink-0 ${
              activeTab === "enrolled"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-surface-2 hover:text-foreground"
            }`}
          >
            <CheckCircle2 className="h-3 w-3" />
            <span>My Batches</span>
            <span
              className={`ml-1 rounded-full px-1.5 py-0.2 text-[9px] font-bold ${
                activeTab === "enrolled"
                  ? "bg-white/20 text-white"
                  : isMounted && enrolledCount > 0
                    ? "bg-emerald-500/20 text-emerald-500"
                    : "bg-surface-2 text-muted-foreground"
              }`}
            >
              {isMounted ? enrolledCount : 0}
            </span>
          </button>
        </div>

        {activeTab === "all" && isMounted && enrolledCount > 0 && (
          <button
            type="button"
            onClick={() => handleSwitchTab("enrolled")}
            className="text-[11px] font-semibold text-emerald-500 hover:underline flex items-center gap-1"
          >
            <span>My Batches ({enrolledCount})</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* VIEW: ENROLLED BATCHES */}
      {activeTab === "enrolled" && (
        <EnrolledBatchesSection onExploreAllBatches={() => handleSwitchTab("all")} />
      )}

      {/* VIEW: ALL BATCHES */}
      {activeTab === "all" && (
        <>
          {/* Quick Enrolled Bar for immediate continuation without switching tab */}
          {isMounted && enrolledCount > 0 && (
            <EnrolledBatchesQuickBar onViewAllEnrolled={() => handleSwitchTab("enrolled")} />
          )}

          {/* Polished Search Bar with Semantic Theming */}
          <div className="relative mb-6">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search batches by name, class, faculty…"
              className="w-full rounded-2xl border border-border bg-surface py-3.5 pl-11 pr-4 text-sm text-foreground placeholder:text-muted-foreground shadow-sm transition hover:border-primary/40 focus:border-primary focus:bg-surface focus:outline-none focus:ring-4 focus:ring-primary/15"
            />
          </div>

          {isLoading && <Loading text="Loading batches list…" />}
          {error && <ErrorBox message={(error as Error).message} />}
          {!isLoading && !error && filtered.length === 0 && (
            <EmptyBox message="No batches found." />
          )}

          {!isLoading && !error && filtered.length > 0 && (
            <div className="mb-4 flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Showing <strong className="font-semibold text-foreground">{batches.length}</strong>{" "}
                of{" "}
                <strong className="font-semibold text-foreground">
                  {filtered.length.toLocaleString("en-IN")}
                </strong>{" "}
                batches
              </span>
            </div>
          )}

          {/* Batches Grid */}
          <div className="grid gap-5 sm:grid-cols-2">
            {batches.map((b) => {
              const enrolled = isEnrolled(b._id);

              return (
                <Link
                  key={b._id}
                  to="/batches/$batchId"
                  params={{ batchId: b._id }}
                  className="group card-surface flex flex-col justify-between overflow-hidden transition duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md hover:shadow-primary/5"
                >
                  <div>
                    {b.previewImage ? (
                      <div className="relative h-44 w-full overflow-hidden bg-surface-2">
                        <img
                          src={b.previewImage}
                          alt={`${b.name} batch cover`}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-102"
                        />
                        {/* Enrolled Badge */}
                        {enrolled && (
                          <div className="absolute left-3 top-3 flex items-center gap-1 rounded-md bg-blue-600/95 px-2 py-0.5 text-[11px] font-bold text-white shadow-sm backdrop-blur-xs">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Enrolled</span>
                          </div>
                        )}
                        {b.status && (
                          <div className="absolute right-3 top-3 rounded-md bg-surface/90 px-2 py-0.5 text-[11px] font-bold text-primary shadow-sm backdrop-blur-xs border border-border/40">
                            {b.status}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="relative h-44 w-full bg-gradient-to-br from-primary/10 to-primary/20 flex items-center justify-center text-primary font-bold text-xl border-b border-border">
                        {b.name.slice(0, 2).toUpperCase()}
                        {enrolled && (
                          <div className="absolute left-3 top-3 flex items-center gap-1 rounded-md bg-blue-600/95 px-2 py-0.5 text-[11px] font-bold text-white shadow-sm backdrop-blur-xs">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Enrolled</span>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="p-5">
                      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
                        <span>{b.language ?? "Hinglish"}</span>
                        {b.class && (
                          <>
                            <span className="text-border">·</span>
                            <span>Class {b.class}</span>
                          </>
                        )}
                        {b.type && !b.class && (
                          <>
                            <span className="text-border">·</span>
                            <span>{(b.type ?? "").replace("_", " ")}</span>
                          </>
                        )}
                      </div>

                      <h2 className="text-base font-bold text-foreground group-hover:text-primary transition leading-snug">
                        {b.name}
                      </h2>

                      {b.byName && (
                        <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground leading-relaxed">
                          {b.byName}
                        </p>
                      )}

                      {(b.startDate || b.endDate) && (
                        <p className="mt-3 text-xs text-muted-foreground font-medium">
                          {b.startDate ? formatBatchDate(b.startDate) : ""}
                          {b.endDate ? ` → ${formatBatchDate(b.endDate)}` : ""}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-border bg-surface-2/40 px-5 py-4 flex flex-col gap-2.5">
                    <div className="flex items-baseline gap-2">
                      <span className="text-base font-extrabold text-blue-500">₹ FREE</span>
                      {b.feeTotal ? (
                        <span className="text-xs text-muted-foreground line-through">
                          ₹{b.feeTotal?.toLocaleString("en-IN")}
                        </span>
                      ) : null}
                    </div>
                    <span className="inline-block self-start rounded-md bg-blue-600 px-2.5 py-1 text-xs font-bold text-white">
                      100% Free For Students
                    </span>
                    <div className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-bold text-foreground transition group-hover:border-blue-500 group-hover:text-blue-400">
                      <GraduationCap className="h-4 w-4" />
                      <span>Study</span>
                    </div>
                    <EnrollButton batch={b} variant="card" showUnenrollOption={false} />
                  </div>
                </Link>
              );
            })}
          </div>

          {visible < filtered.length && (
            <div className="mt-8 text-center">
              <button
                type="button"
                onClick={() => setVisible((v) => v + PAGE)}
                className="inline-flex items-center justify-center rounded-xl border border-border bg-surface px-6 py-3 text-xs font-bold text-foreground shadow-sm transition hover:bg-surface-2 hover:border-primary/50"
              >
                Load More Batches
              </button>
            </div>
          )}
        </>
      )}
    </Shell>
  );
}
