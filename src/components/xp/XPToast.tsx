import { useEffect, useState } from "react";
import { Zap, Sparkles, Trophy } from "lucide-react";
import { useXPToast, type XPToastPayload } from "@/lib/xp";

interface ToastItem extends XPToastPayload {
  id: string;
}

export function XPFloatingToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useXPToast((payload) => {
    const id = `${Date.now()}-${Math.random()}`;
    const newToast: ToastItem = { ...payload, id };
    setToasts((prev) => [...prev.slice(-2), newToast]); // keep max 3 visible

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  });

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 z-50 flex flex-col items-center sm:items-end gap-2 pointer-events-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex w-full sm:w-auto items-center gap-3 rounded-2xl border border-amber-500/40 bg-background/95 p-3 sm:p-3.5 shadow-2xl backdrop-blur-md transition-all duration-300 animate-in fade-in slide-in-from-bottom-4"
        >
          {toast.leveledUp ? (
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 flex-none items-center justify-center rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 text-white shadow-md">
              <Trophy className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          ) : (
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 flex-none items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
              <Zap className="h-4 w-4 sm:h-5 sm:w-5 fill-current animate-pulse" />
            </div>
          )}

          <div className="min-w-0 pr-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-amber-400">+{toast.amount} XP Earned!</span>
              {toast.leveledUp && (
                <span className="inline-flex items-center gap-1 rounded bg-orange-500/20 px-1.5 py-0.2 text-[10px] font-bold text-orange-400">
                  <Sparkles className="h-3 w-3" />
                  Level {toast.newLevel}!
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground truncate max-w-[200px] sm:max-w-[220px]">
              {toast.reason}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
