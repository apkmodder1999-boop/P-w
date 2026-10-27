import { useState } from "react";
import { Download, ExternalLink, FileText, Check, Copy, Eye, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { recordDocumentStudied } from "@/lib/xp";

export interface PdfItem {
  name: string;
  url: string;
  proxyUrl?: string;
}

export function PdfOptionsDialog({ pdf, onClose }: { pdf: PdfItem | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [showInApp, setShowInApp] = useState(false);
  const [downloading, setDownloading] = useState(false);

  if (!pdf) return null;

  const handleCopyLink = () => {
    if (!pdf.url) return;
    navigator.clipboard.writeText(pdf.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = async () => {
    if (!pdf.url) return;
    recordDocumentStudied(pdf.url, pdf.name);
    setDownloading(true);

    const filename = pdf.name.toLowerCase().endsWith(".pdf") ? pdf.name : `${pdf.name}.pdf`;

    try {
      // 1. Try direct fetch blob for smooth file save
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
      /* fallback to proxy or link */
    }

    // 2. Try proxyUrl if available for cross-origin download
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

    // 3. Native anchor download fallback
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
      <DialogContent className="max-w-md w-[92vw] p-5 sm:p-6 bg-surface border-border rounded-2xl shadow-xl">
        <DialogHeader className="text-left pb-2">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary mt-0.5">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="inline-block rounded-md bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                PDF Document
              </span>
              <DialogTitle className="mt-1 text-sm sm:text-base font-bold text-foreground leading-snug line-clamp-2">
                {pdf.name}
              </DialogTitle>
              <p className="mt-1 text-[11px] text-muted-foreground truncate font-mono">{pdf.url}</p>
            </div>
          </div>
        </DialogHeader>

        {/* The Two Primary Action Options */}
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {/* Option 1: Save / Download PDF */}
          <button
            type="button"
            onClick={handleSave}
            disabled={downloading}
            className="flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-xs font-bold text-primary-foreground shadow transition hover:opacity-90 active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>{downloading ? "Saving..." : "Save PDF"}</span>
          </button>

          {/* Option 2: Open Direct */}
          <button
            type="button"
            onClick={handleOpenDirect}
            className="flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-4 py-3 text-xs font-bold text-foreground transition hover:border-primary/50 hover:bg-surface active:scale-95 cursor-pointer"
          >
            <ExternalLink className="h-4 w-4 text-primary" />
            <span>Open Direct</span>
          </button>
        </div>

        {/* Secondary options: Copy direct link & Preview */}
        <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-3 text-xs">
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground text-[11px] font-medium transition cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-400 font-semibold">Link Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Direct Link</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowInApp(!showInApp)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline cursor-pointer"
          >
            <Eye className="h-3 w-3" />
            <span>{showInApp ? "Hide In-App View" : "View in App"}</span>
          </button>
        </div>

        {/* In-app viewer accordion */}
        {showInApp && (
          <div className="mt-3 h-80 w-full rounded-xl overflow-hidden border border-border bg-surface-2">
            <iframe
              src={pdf.proxyUrl || pdf.url}
              className="w-full h-full border-0"
              title={pdf.name}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
