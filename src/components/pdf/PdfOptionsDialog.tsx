import { Download, Eye, FileText } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { recordDocumentStudied } from "@/lib/xp";

export interface PdfItem {
  name: string;
  url: string;
  proxyUrl?: string;
}

export function PdfOptionsDialog({ pdf, onClose }: { pdf: PdfItem | null; onClose: () => void }) {
  if (!pdf) return null;

  const rawFilename = pdf.url ? pdf.url.split("/").pop()?.split("?")[0] || "" : "";
  const filename =
    rawFilename && rawFilename.length > 0
      ? rawFilename.endsWith(".pdf")
        ? rawFilename
        : `${rawFilename}.pdf`
      : `${pdf.name}.pdf`;

  const handleDownload = () => {
    if (!pdf.url) return;
    recordDocumentStudied(pdf.url, pdf.name);

    // Instant download via dedicated same-origin server route with Content-Disposition: attachment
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
    recordDocumentStudied(pdf.url, pdf.name);
    window.open(pdf.url, "_blank", "noopener,noreferrer");
    onClose();
  };

  return (
    <Dialog open={Boolean(pdf)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[88vw] max-w-[340px] overflow-hidden rounded-2xl border border-border/80 bg-surface p-0 shadow-2xl gap-0 z-50">
        {/* Top Header Row matching reference screenshot */}
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3 pr-10">
          <div className="flex items-center gap-2 min-w-0 pr-2">
            <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-500">
              PDF
            </span>
            <span className="truncate text-xs font-semibold text-foreground">{pdf.name}</span>
          </div>
        </div>

        {/* Modal Body matching reference screenshot */}
        <div className="flex flex-col items-center px-4 py-6 text-center">
          {/* Centered Golden Document Icon */}
          <div className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-600/30 bg-amber-950/40 text-amber-500 shadow-inner">
            <FileText className="h-7 w-7" />
          </div>

          {/* Centered Title */}
          <h2 className="px-1 text-sm sm:text-base font-bold text-foreground leading-snug line-clamp-2">
            {pdf.name}
          </h2>

          {/* Filename pill */}
          <div className="mt-2 inline-flex max-w-[260px] items-center justify-center rounded-lg bg-surface-2/80 px-2.5 py-1 text-[11px] font-mono text-muted-foreground truncate">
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
