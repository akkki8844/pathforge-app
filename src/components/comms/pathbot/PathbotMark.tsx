import { cn } from "@/lib/utils";

/**
 * Pathbot's mark: a P whose stem ends in a speech bubble's tail, with two dots
 * for eyes. It reads as the letter, as a chat and as a small bot at once, and
 * holds up at 16px. Drawn for Pathforge; the same shapes are saved as SVG and
 * PNG files under public/brand/pathbot. Colours come from the [data-pathbot]
 * scope in index.css.
 */
export function PathbotMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden
      className={cn("size-7 shrink-0", className)}
    >
      <rect width="32" height="32" rx="9" fill="hsl(var(--pb-brand))" />
      <path
        d="M8.6 24.75V12.25a5 5 0 0 1 5-5h4a5.75 5.75 0 0 1 0 11.5h-5z"
        fill="hsl(var(--pb-brand-foreground))"
      />
      <circle cx="13.9" cy="13" r="1.55" fill="hsl(var(--pb-brand))" />
      <circle cx="18.9" cy="13" r="1.55" fill="hsl(var(--pb-brand))" />
    </svg>
  );
}
