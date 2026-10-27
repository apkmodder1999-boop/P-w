import { Download, Eye, FileText } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { recordDocumentStudied } from "@/lib/xp";

export interface PdfItem {
  name: string;
  url: string;
  proxyUrl?: string;
}

function isIdOrGenericName(str?: string): boolean {
  if (!str) return true;
  const s = str.trim().toLowerCase();
  const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}(\.pdf)?$/i;
  if (uuidPattern.test(s)) return true;
  if (/^[a-f0-9]{16,}(\.pdf)?$/i.test(s)) return true;
  if (/^(document|attachment|file|homework|notes|pdf)[-_0-9]*(\.pdf)?$/i.test(s)) return true;
  return false;
}

function getNotesCleanTitle(name: string): string {
  if (isIdOrGenericName(name)) {
    return "Class Notes";
  }
  return name.replace(/\.pdf$/i, "").trim() || "Class Notes";
}

function getNotesFilename(name: string): string {
  const title = getNotesCleanTitle(name);
  const sanitized = title
    .replace(/[/\\?%*:|"<>#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const clean = sanitized || "Class_Notes";
  return clean.toLowerCase().endsWith(".pdf") ? clean : `${clean}.pdf`;
}

export function PdfOptionsDialog({ pdf, onClose }: { pdf: PdfItem | null; onClose: () => void }) {
  if (!pdf) return null;

  // The title and filename strictly use the Notes title (never UUID/ID)
  const displayTitle = getNotesCleanTitle(pdf.name);
  const filename = getNotesFilename(pdf.name);

  const handleDownload = () => {
    if (!pdf.url) return;
    recordDocumentStudied(pdf.url, displayTitle);

    // Instant download via dedicated server route with Content-Disposition: attachment
    const downloadEndpoint = `/api/public/download-pdf?url=${encodeURIComponent(pdf.url)}&name=${encodeURIComponent(filename)}`;
    const a = document.createElement("a");
    a.href = downloadEndpoint;
    a.setAttribute("download", filename);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleOpenDirect = () => {
    if (!pdf.url) return;
    recordDocumentStudied(pdf.url, displayTitle);
    window.open(pdf.url, "_blank", "noopener,noreferrer");
    onClose();
  };

  return (
    <Dialog open={Boolean(pdf)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[340px] overflow-hidden rounded-2xl border border-border/80 bg-surface p-0 shadow-2xl gap-0">
        {/* Top Header Row matching reference screenshot */}
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3 pr-10">
          <div className="flex items-center gap-2 min-w-0 pr-2">
            <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-500">
              PDF
            </span>
            <span className="truncate text-xs font-semibold text-foreground">{displayTitle}</span>
          </div>
        </div>

        {/* Modal Body matching reference screenshot */}
        <div className="flex flex-col items-center px-4 py-6 text-center">
          {/* Centered Golden Document Icon */}
          <div className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-600/30 bg-amber-950/40 text-amber-500 shadow-inner">
            <FileText className="h-7 w-7" />
          </div>

          {/* Centered Title (Name of Notes) */}
          <h2 className="px-1 text-sm sm:text-base font-bold text-foreground leading-snug line-clamp-2">
            {displayTitle}
          </h2>

          {/* Filename pill (Exact Notes Name + .pdf, NOT the ID/UUID) */}
          <div className="mt-2 inline-flex max-w-[280px] items-center justify-center rounded-lg bg-surface-2/80 px-2.5 py-1 text-[11px] font-mono text-muted-foreground truncate">
            {filename}
          </div>

          {/* Action buttons: [ 👁️ See ] and [ 📥 Download ] */}
          <div className="mt-6 grid w-full grid-cols-2 gap-3">
            {/* See (Bright Blue) */}
            <button
              type="button"
              onClick={handleOpenDirect}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0080ff] px-4 text-xs font-bold text-white shadow-md transition hover:bg-[#0070e0] active:scale-95 cursor-pointer"
            >
              <Eye className="h-4 w-4" />
              <span>See</span>
            </button>

            {/* Download (Bright Emerald Green) */}
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#00c988] px-4 text-xs font-bold text-white shadow-md transition hover:bg-[#00b57a] active:scale-95 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>Download</span>
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
