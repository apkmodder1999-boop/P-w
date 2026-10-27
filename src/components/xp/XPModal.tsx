import { useState } from "react";
import {
  Zap,
  Flame,
  Trophy,
  Clock,
  FileText,
  CheckCircle2,
  Sparkles,
  Award,
  ChevronRight,
  TrendingUp,
} from "lucide-react";
import { useXP, claimDailyStreakBonus, LEVEL_TIERS, type XPHistoryItem } from "@/lib/xp";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function XPHeaderButton({ onOpenModal }: { onOpenModal: () => void }) {
  const xp = useXP();

  return (
    <button
      type="button"
      onClick={onOpenModal}
      className="inline-flex h-7 items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 text-[11px] font-bold text-amber-400 transition hover:bg-amber-500/20 hover:border-amber-500/50 active:scale-95 shadow-xs cursor-pointer shrink-0"
      title="View your PW XP, Study Streak & Level"
    >
      <Zap className="h-3 w-3 fill-current text-amber-400 animate-pulse shrink-0" />
      <span suppressHydrationWarning>{xp.totalXP} XP</span>
      <span className="hidden sm:inline text-muted-foreground/60">·</span>
      <span className="hidden sm:inline-flex items-center gap-0.5 text-orange-400">
        <Flame className="h-3 w-3 fill-current shrink-0" />
        <span suppressHydrationWarning>{xp.streakDays}d</span>
      </span>
    </button>
  );
}

export function XPModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const xp = useXP();
  const [claimLoading, setClaimLoading] = useState(false);

  const handleClaimBonus = () => {
    setClaimLoading(true);
    setTimeout(() => {
      claimDailyStreakBonus();
      setClaimLoading(false);
    }, 400);
  };

  const progressPercent = Math.min(
    100,
    Math.round((xp.currentLevelXP / Math.max(1, xp.nextLevelXP)) * 100),
  );

  const watchHours = Math.floor(xp.watchSecondsTotal / 3600);
  const watchMinutes = Math.floor((xp.watchSecondsTotal % 3600) / 60);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 overflow-hidden bg-surface border-border shadow-2xl">
        <div className="bg-gradient-to-br from-amber-500/20 via-primary/10 to-transparent p-6 pb-4 border-b border-border/60">
          <DialogHeader className="flex flex-row items-center justify-between pb-1">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400">
                <Trophy className="h-4 w-4" />
              </span>
              <DialogTitle className="text-base font-bold text-foreground">
                PW Study XP & Rewards
              </DialogTitle>
            </div>
            <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground border border-border">
              Level {xp.level}
            </span>
          </DialogHeader>

          {/* User Level Card */}
          <div className="mt-4 flex items-center gap-4">
            <div className="relative flex h-16 w-16 flex-none items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg shadow-amber-500/20">
              <Zap className="h-8 w-8 fill-current" />
              <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-surface text-xs font-bold ring-2 ring-amber-400">
                {xp.level}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h3 className="text-base font-bold text-foreground">{xp.levelTitle}</h3>
                <span className="text-xs">⚡</span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {xp.totalXP} Total Study XP Earned
              </p>
              {/* Level Progress */}
              <div className="mt-2">
                <div className="flex justify-between text-[11px] text-muted-foreground font-medium mb-1">
                  <span>Level {xp.level}</span>
                  <span>
                    {xp.currentLevelXP} / {xp.nextLevelXP} XP ({progressPercent}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2 border border-border/40">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-500 to-primary transition-all duration-500"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
          {/* Daily Streak & Bonus Banner */}
          <div className="flex items-center justify-between rounded-xl border border-orange-500/30 bg-gradient-to-r from-orange-500/10 to-amber-500/10 p-3.5">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-orange-500/20 text-orange-400">
                <Flame className="h-6 w-6 fill-current animate-bounce" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold text-foreground">
                    {xp.streakDays} Day Study Streak!
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Study daily to multiply your XP earnings
                </p>
              </div>
            </div>

            <div>
              {xp.dailyBonusClaimed ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Claimed</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleClaimBonus}
                  disabled={claimLoading}
                  className="inline-flex items-center gap-1 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white shadow-md transition hover:bg-orange-600 active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Claim +25 XP</span>
                </button>
              )}
            </div>
          </div>

          {/* Quick Stats Grid */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-border bg-surface-2 p-2.5">
              <Clock className="h-4 w-4 mx-auto text-primary mb-1" />
              <div className="text-xs font-bold text-foreground">
                {watchHours > 0 ? `${watchHours}h ` : ""}
                {watchMinutes}m
              </div>
              <div className="text-[10px] text-muted-foreground">Watch Time</div>
            </div>

            <div className="rounded-xl border border-border bg-surface-2 p-2.5">
              <Award className="h-4 w-4 mx-auto text-emerald-400 mb-1" />
              <div className="text-xs font-bold text-foreground">{xp.completedLectures.length}</div>
              <div className="text-[10px] text-muted-foreground">Lectures Finished</div>
            </div>

            <div className="rounded-xl border border-border bg-surface-2 p-2.5">
              <FileText className="h-4 w-4 mx-auto text-amber-400 mb-1" />
              <div className="text-xs font-bold text-foreground">{xp.viewedNotes.length}</div>
              <div className="text-[10px] text-muted-foreground">Notes Read</div>
            </div>
          </div>

          {/* How to Earn XP Breakdown */}
          <div className="rounded-xl border border-border bg-surface-2/60 p-3.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5 text-primary" />
              <span>How to Earn PW XP</span>
            </h4>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                  Watch Video Lectures
                </span>
                <span className="font-semibold text-foreground">+1 XP / min</span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Finish Full Lecture
                </span>
                <span className="font-semibold text-foreground">+50 XP bonus</span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  Review Notes & DPP PDFs
                </span>
                <span className="font-semibold text-foreground">+15 XP each</span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
                  Daily Study Streak
                </span>
                <span className="font-semibold text-foreground">+25 XP daily</span>
              </div>
            </div>
          </div>

          {/* Level Ranks list */}
          <div className="rounded-xl border border-border bg-surface-2/60 p-3.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2 flex items-center justify-between">
              <span>PW Level Tiers</span>
              <span className="text-[10px] lowercase">current: level {xp.level}</span>
            </h4>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {LEVEL_TIERS.map((tier) => {
                const isCurrent = tier.level === xp.level;
                const isPassed = tier.level < xp.level;
                return (
                  <div
                    key={tier.level}
                    className={`flex items-center gap-2 rounded-lg p-2 border ${
                      isCurrent
                        ? "border-amber-500/50 bg-amber-500/10 font-semibold text-amber-400"
                        : isPassed
                          ? "border-emerald-500/20 bg-emerald-500/5 text-muted-foreground"
                          : "border-border/40 bg-surface text-muted-foreground/70"
                    }`}
                  >
                    <span>{tier.badge}</span>
                    <div className="min-w-0 flex-1 truncate">
                      <div className="text-[11px] truncate">{tier.title}</div>
                      <div className="text-[9px] text-muted-foreground">
                        {tier.minXP} - {tier.maxXP} XP
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent XP Activity Log */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
              Recent XP Activity
            </h4>
            <div className="space-y-1.5">
              {xp.history.slice(0, 6).map((item: XPHistoryItem) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-lg border border-border/50 bg-surface p-2 text-xs"
                >
                  <div className="min-w-0 flex-1 pr-2 truncate">
                    <p className="truncate text-[11px] font-medium text-foreground">
                      {item.reason}
                    </p>
                    <span className="text-[10px] text-muted-foreground">
                      {new Date(item.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-400">
                    +{item.amount} XP
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
