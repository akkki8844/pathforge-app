import { X, FileText, Image as ImageIcon, FileAudio, FileSpreadsheet, File, Loader2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type Attachment = {
  id: string;
  name: string;
  size: number;
  mime: string;
  kind: "image" | "pdf" | "doc" | "sheet" | "audio" | "text" | "other";
  status: "uploading" | "processing" | "ready" | "error";
  storagePath?: string;
  summary?: string;
  extractedText?: string;
  dataUrl?: string; // for image preview / multimodal
  error?: string;
  pasted?: boolean; // large text pasted directly into the composer, not a file
};

const ICON: Record<Attachment["kind"], LucideIcon> = {
  image: ImageIcon,
  pdf: FileText,
  doc: FileText,
  sheet: FileSpreadsheet,
  audio: FileAudio,
  text: FileText,
  other: File,
};

export function AttachmentChips({
  items,
  onRemove,
}: {
  items: Attachment[];
  onRemove: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2 px-2 pt-2">
      {items.map((a) => {
        const Icon = ICON[a.kind];
        const busy = a.status === "uploading" || a.status === "processing";
        return (
          <div
            key={a.id}
            className={cn(
              "group relative flex max-w-[240px] items-center gap-2.5 rounded-xl border border-[hsl(var(--adv-line))] bg-[hsl(var(--adv-bubble))] py-1.5 pl-1.5 pr-1.5 text-[12.5px]",
              a.status === "error" && "border-destructive/40 bg-destructive/5"
            )}
          >
            {a.kind === "image" && a.dataUrl ? (
              <img src={a.dataUrl} alt={a.name} className="h-8 w-8 shrink-0 rounded-lg object-cover" />
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[hsl(var(--adv-field))] text-[hsl(var(--adv-ink-3))]">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" strokeWidth={1.75} />}
              </span>
            )}
            <span className="flex min-w-0 flex-col leading-tight">
              {a.pasted && (
                <span className="text-[11px] text-[hsl(var(--adv-ink-3))]">Pasted</span>
              )}
              <span className="truncate font-medium text-[hsl(var(--adv-ink))]" title={a.name}>
                {a.name}
              </span>
              {a.status === "error" && (
                <span className="truncate text-[11px] text-destructive" title={a.error}>
                  Could not read this file
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => onRemove(a.id)}
              className="aq-btn ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[hsl(var(--adv-ink-3))] transition-colors hover:bg-[hsl(var(--adv-active))] hover:text-[hsl(var(--adv-ink))]"
              aria-label={`Remove ${a.name}`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
