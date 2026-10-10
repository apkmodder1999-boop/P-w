import { Link } from "@tanstack/react-router";
import { Send, X, Moon, Sun, GraduationCap } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useTheme } from "@/lib/theme";
import { XPHeaderButton, XPModal } from "@/components/xp/XPModal";
import { XPFloatingToast } from "@/components/xp/XPToast";
import { useEnrolledBatches } from "@/lib/enrollment";

const LOGO_SRC = "https://upload.wikimedia.org/wikipedia/commons/7/76/Physics_wallah_logo.jpg";
const TELEGRAM_URL = "https://t.me/learn_topper";

export function Shell({ children }: { children: ReactNode }) {
  const [xpModalOpen, setXpModalOpen] = useState(false);

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2">
            <img
              src={LOGO_SRC}
              alt="Learn Topper logo"
              className="h-8 w-8 rounded-lg object-cover"
              loading="lazy"
            />
            <span className="text-sm font-bold uppercase tracking-wide">Learn Topper</span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* My Enrolled Batches Header Shortcut */}
            <MyBatchesHeaderButton />

            {/* PW Student XP & Study Streak Button */}
            <XPHeaderButton onOpenModal={() => setXpModalOpen(true)} />

            {/* UI Color Theme Selector: Dark (black + dark blue) & Light (white + ultra sky blue) */}
            <ThemeSwitch />

            <a
              href={TELEGRAM_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary/20"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Join Telegram</span>
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-20 pt-6">{children}</main>

      {/* PW XP Profile Modal */}
      <XPModal open={xpModalOpen} onOpenChange={setXpModalOpen} />

      {/* Floating PW XP Earned Toast */}
      <XPFloatingToast />

      {/* Telegram popup */}
      <TelegramPopup />
    </div>
  );
}

function MyBatchesHeaderButton() {
  const { count, isMounted } = useEnrolledBatches();

  const handleClick = (e: React.MouseEvent) => {
    if (typeof window !== "undefined") {
      if (window.location.pathname === "/") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("pw:navigate_tab", { detail: { tab: "enrolled" } }));
        const url = new URL(window.location.href);
        url.searchParams.set("tab", "enrolled");
        window.history.pushState({}, "", url.toString());
      }
    }
  };

  return (
    <Link
      to="/"
      onClick={handleClick}
      className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground shadow-xs transition hover:border-primary/50 hover:bg-surface-2"
      title="View My Enrolled Batches"
    >
      <GraduationCap className="h-3.5 w-3.5 text-primary" />
      <span className="hidden md:inline">My Batches</span>
      {isMounted && count > 0 && (
        <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white shadow-xs">
          {count}
        </span>
      )}
    </Link>
  );
}

function ThemeSwitch() {
  const { theme, setTheme } = useTheme();

  return (
    <div
      role="group"
      aria-label="Theme options"
      className="flex items-center rounded-xl border border-border bg-surface p-1 text-xs font-medium shadow-xs"
    >
      <button
        type="button"
        onClick={() => setTheme("dark")}
        title="Dark (Black + Dark Blue)"
        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 transition-all ${
          theme === "dark"
            ? "bg-primary text-primary-foreground shadow-xs font-semibold"
            : "text-muted-foreground hover:text-foreground hover:bg-surface-2"
        }`}
      >
        <span className="h-2 w-2 rounded-full bg-[#020617] ring-1 ring-[#2563eb]" />
        <Moon className="h-3.5 w-3.5" />
        <span className="text-[11px] font-semibold">Dark</span>
      </button>

      <button
        type="button"
        onClick={() => setTheme("light")}
        title="Light (White + Ultra Sky Blue)"
        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 transition-all ${
          theme === "light"
            ? "bg-primary text-primary-foreground shadow-xs font-semibold"
            : "text-muted-foreground hover:text-foreground hover:bg-surface-2"
        }`}
      >
        <span className="h-2 w-2 rounded-full bg-[#ffffff] ring-1 ring-[#0284c7]" />
        <Sun className="h-3.5 w-3.5" />
        <span className="text-[11px] font-semibold">Light</span>
      </button>
    </div>
  );
}

function TelegramPopup() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem("learntopper:tg") === "1") return;
    const t = window.setTimeout(() => setOpen(true), 1200);
    return () => window.clearTimeout(t);
  }, []);

  const close = () => {
    sessionStorage.setItem("learntopper:tg", "1");
    setOpen(false);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-background/70 p-4 backdrop-blur-sm sm:items-center">
      <div className="card-surface relative w-full max-w-sm p-7 pt-9 text-center">
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Send className="h-7 w-7" />
        </div>
        <h3 className="text-base font-bold">Join our Telegram channel</h3>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          Get latest batch updates, lecture releases, handwritten notes and DPP test keys instantly.
        </p>
        <a
          href={TELEGRAM_URL}
          target="_blank"
          rel="noreferrer"
          onClick={close}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-xs font-semibold text-primary-foreground shadow transition hover:opacity-90"
        >
          <span>Join Now</span>
          <Send className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
}

export function PageTitle({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-6 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl truncate">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </div>
  );
}

export function Crumbs({ items }: { items: { label: string; to?: ReactNode }[] }) {
  return (
    <nav className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
      {items.map((item, index) => (
        <span key={index} className="inline-flex items-center gap-1.5">
          {item.to ? item.to : <span>{item.label}</span>}
          {index < items.length - 1 && <span className="opacity-40">/</span>}
        </span>
      ))}
    </nav>
  );
}

export function Loading({ text = "Loading content…" }: { text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      <p className="mt-3 text-xs text-muted-foreground">{text}</p>
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-5 text-center text-xs text-destructive">
      <p className="font-semibold">Something went wrong</p>
      <p className="mt-1 opacity-90">{message}</p>
    </div>
  );
}

export function EmptyBox({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-surface p-12 text-center text-xs text-muted-foreground">
      <p className="font-medium text-foreground">{message}</p>
    </div>
  );
}
