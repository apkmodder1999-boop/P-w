import { useState } from "react";
import { Download, Eye, FileText } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { recordDocumentStudied } from "@/lib/xp";

export interface PdfItem {
  name: string;
  url: string;
  proxyUrl?: string;
}

export function PdfOptionsDialog({ pdf, onClose }: { pdf: PdfItem | null; onClose: () => void }) {
  const [downloading, setDownloading] = useState(false);

  if (!pdf) return null;

  const rawFilename = pdf.url ? pdf.url.split("/").pop()?.split("?")[0] || "" : "";
  const filename =
    rawFilename && rawFilename.length > 0
      ? rawFilename.endsWith(".pdf")
        ? rawFilename
        : `${rawFilename}.pdf`
      : `${pdf.name}.pdf`;

  const handleSave = async () => {
    if (!pdf.url) return;
    recordDocumentStudied(pdf.url, pdf.name);
    setDownloading(true);

    try {
      // 1. Fetch blob for direct download
      const res = await fetch(pdf.url);
      if (res.ok) {
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(blobUrl);
        setDownloading(false);
        return;
      }
    } catch {
      /* fallback */
    }

    // 2. Try proxyUrl for cross-origin download
    if (pdf.proxyUrl) {
      try {
        const res = await fetch(pdf.proxyUrl);
        if (res.ok) {
          const blob = await res.blob();
          const blobUrl = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = blobUrl;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(blobUrl);
          setDownloading(false);
          return;
        }
      } catch {
        /* fallback */
      }
    }

    // 3. Anchor download fallback
    const a = document.createElement("a");
    a.href = pdf.url;
    a.download = filename;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setDownloading(false);
  };

  const handleOpenDirect = () => {
    if (!pdf.url) return;
    recordDocumentStudied(pdf.url, pdf.name);
    window.open(pdf.url, "_blank", "noopener,noreferrer");
    onClose();
  };

  return (
    <Dialog open={Boolean(pdf)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[90vw] max-w-xs sm:max-w-sm overflow-hidden rounded-2xl border border-border/80 bg-surface p-0 shadow-2xl gap-0">
        {/* Top Header Row matching 2nd screenshot */}
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3 pr-10">
          <div className="flex items-center gap-2 min-w-0">
            <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-500">
              PDF
            </span>
            <span className="truncate text-xs font-semibold text-foreground">{pdf.name}</span>
          </div>
        </div>

        {/* Modal Body matching 2nd screenshot */}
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
              onClick={handleSave}
              disabled={downloading}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#00c988] px-4 text-xs font-bold text-white shadow-md transition hover:bg-[#00b57a] active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>{downloading ? "Saving..." : "Download"}</span>
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
