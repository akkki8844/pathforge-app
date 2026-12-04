import { useRef } from "react";
import { Paperclip } from "lucide-react";

const ACCEPT = [
  "image/png", "image/jpeg", "image/webp", "image/gif",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "text/plain", "text/markdown", "text/csv",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "audio/mpeg", "audio/wav", "audio/mp4", "audio/x-m4a", "audio/webm",
].join(",");

export function FileUploadButton({
  onFiles,
  disabled,
}: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        multiple
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length) onFiles(files);
          if (ref.current) ref.current.value = "";
        }}
      />
      {/* The paperclip in a grey circle, as in the landing page's composer. */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => ref.current?.click()}
        aria-label="Add photos and files"
        title="Add photos and files"
        className="aq-btn aq-gloss aq-raise flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--adv-active))] text-[hsl(var(--adv-ink-2))] duration-100 hover:bg-[hsl(var(--adv-line-strong))] hover:text-[hsl(var(--adv-ink))] disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]"
      >
        <Paperclip size={17} strokeWidth={2} />
      </button>
    </>
  );
}
