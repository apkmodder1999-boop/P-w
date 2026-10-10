import React, { useState } from "react";
import { Check, CheckCircle2, GraduationCap, X, Sparkles } from "lucide-react";
import { useEnrolledBatches, type BatchEnrollInput } from "@/lib/enrollment";

interface EnrollButtonProps {
  batch: BatchEnrollInput;
  variant?: "primary" | "compact" | "card" | "header";
  className?: string;
  onEnrollSuccess?: () => void;
  showUnenrollOption?: boolean;
}

export function EnrollButton({
  batch,
  variant = "compact",
  className = "",
  onEnrollSuccess,
  showUnenrollOption = true,
}: EnrollButtonProps) {
  const { isEnrolled, enroll, unenroll } = useEnrolledBatches();
  const enrolled = isEnrolled(batch._id);
  const [showConfirmUnenroll, setShowConfirmUnenroll] = useState(false);
  const [justEnrolledAnim, setJustEnrolledAnim] = useState(false);

  const handleEnrollClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (enrolled) {
      if (showUnenrollOption) {
        setShowConfirmUnenroll(true);
      }
      return;
    }

    const success = enroll(batch);
    if (success) {
      setJustEnrolledAnim(true);
      setTimeout(() => setJustEnrolledAnim(false), 2400);
      onEnrollSuccess?.();
    }
  };

  const handleConfirmUnenroll = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    unenroll(batch._id);
    setShowConfirmUnenroll(false);
  };

  const handleCancelUnenroll = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setShowConfirmUnenroll(false);
  };

  if (showConfirmUnenroll) {
    return (
      <div
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-500 backdrop-blur-xs ${className}`}
      >
        <span className="font-medium text-[11px]">Unenroll?</span>
        <button
          type="button"
          onClick={handleConfirmUnenroll}
          className="rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-rose-700 transition"
        >
          Yes
        </button>
        <button
          type="button"
          onClick={handleCancelUnenroll}
          className="rounded-md bg-surface border border-border px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:bg-surface-2 transition"
        >
          <X className="h-2.5 w-2.5" />
        </button>
      </div>
    );
  }

  // Variant: Primary (For Batch detail banner or big CTA)
  if (variant === "primary" || variant === "header") {
    if (enrolled) {
      return (
        <div className={`flex items-center gap-2 w-full sm:w-auto ${className}`}>
          <button
            type="button"
            onClick={handleEnrollClick}
            className="group inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-500 transition hover:bg-emerald-500/15 active:scale-98 cursor-pointer"
            title="Click to unenroll"
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-none" />
            <span>Enrolled in Batch</span>
            {showUnenrollOption && (
              <span className="hidden group-hover:inline text-[10px] text-muted-foreground ml-1 underline underline-offset-2">
                (Unenroll?)
              </span>
            )}
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={handleEnrollClick}
        className={`inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-xs font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 active:scale-98 cursor-pointer ${
          justEnrolledAnim ? "ring-2 ring-emerald-500 animate-pulse" : ""
        } ${className}`}
      >
        <GraduationCap className="h-4 w-4 flex-none" />
        <span>Enroll Now (Free)</span>
        <Sparkles className="h-3.5 w-3.5 opacity-80 flex-none" />
      </button>
    );
  }

  // Variant: Card or Compact (On Batch grid cards)
  if (enrolled) {
    return (
      <button
        type="button"
        onClick={handleEnrollClick}
        title="Enrolled in this batch. Click to unenroll."
        className={`group inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-500 transition hover:bg-emerald-500/20 active:scale-95 cursor-pointer ${className}`}
      >
        <Check className="h-3 w-3 stroke-[3] flex-none" />
        <span>Enrolled</span>
        {showUnenrollOption && (
          <span className="hidden group-hover:inline text-[9px] text-muted-foreground ml-0.5">
            ✕
          </span>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleEnrollClick}
      className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-primary/10 border border-primary/20 px-2.5 py-1 text-[11px] font-bold text-primary transition hover:bg-primary hover:text-primary-foreground hover:border-primary active:scale-95 cursor-pointer ${className}`}
    >
      <GraduationCap className="h-3.5 w-3.5 flex-none" />
      <span>Enroll Free</span>
    </button>
  );
}
