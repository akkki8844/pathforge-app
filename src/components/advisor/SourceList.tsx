import { useState } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import type { AdvisorSource } from "@/lib/advisorStream";
import { cn } from "@/lib/utils";

/**
 * The pages the advisor read before answering.
 *
 * WHY THIS IS NOT OPTIONAL CHROME
 *
 * The advisor can now search the live web, and a searched answer is a
 * different kind of claim from an advised one. "Cornell's deadline is 2
 * January" sounds identical whether it came from a page published this week or
 * from a model's memory of a page published three years ago, and a student
 * planning around the wrong date finds out too late to fix it. This strip is
 * what makes the difference checkable: every answer built from a search shows
 * exactly which pages it was built from, and every one of them is a link.
 *
 * It appears as soon as the search returns, before the answer written from it
 * has been generated, because at that point it is the only thing on screen
 * that says what is happening.
 *
 * Collapsed by default past the first two. A chat bubble followed by six link
 * rows buries the answer under its own footnotes, and the common case is that
 * the student wants the answer and only occasionally wants the receipts.
 */
export function SourceList({
  sources,
  className,
}: {
  sources: AdvisorSource[];
  className?: string;
}) {
  const reduced = useReducedMotion() ?? false;
  const [open, setOpen] = useState(false);

  if (!sources.length) return null;

  const visible = open ? sources : sources.slice(0, 2);
  const hidden = sources.length - visible.length;

  return (
    <div className={cn("mt-3", className)}>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[hsl(var(--adv-ink-3))]">
        {sources.length === 1 ? "1 source" : `${sources.length} sources`}
      </p>

      <ul className="grid gap-1.5 sm:grid-cols-2">
        {visible.map((source, i) => (
          <li key={source.url} className="min-w-0">
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="group flex min-w-0 items-start gap-2.5 rounded-[14px] border border-[hsl(var(--adv-line))] bg-[hsl(var(--adv-card))] px-3 py-2.5 transition-colors hover:border-[hsl(var(--adv-line-strong))] hover:bg-[hsl(var(--adv-hover))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]"
            >
              {/* The index is the citation number the answer refers to, so it
                  keeps counting across the collapse rather than restarting. */}
              <span className="mt-px flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-md bg-[hsl(var(--adv-active))] px-1 text-[11px] font-medium tabular-nums text-[hsl(var(--adv-ink-2))]">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-[13px] font-medium leading-snug text-[hsl(var(--adv-ink))]">
                  <span className="truncate">{source.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0 text-[hsl(var(--adv-ink-3))] opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
                </span>
                {/* The host, not the full URL: what a reader checks is who
                    published it. */}
                <span className="mt-0.5 block truncate text-[12px] text-[hsl(var(--adv-ink-3))]">{hostOf(source.url)}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>

      {(hidden > 0 || open) && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="mt-2 inline-flex items-center gap-1 rounded-md text-[12.5px] font-medium text-[hsl(var(--adv-ink-3))] transition-colors hover:text-[hsl(var(--adv-ink))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]"
        >
          <AnimatePresence initial={false} mode="wait">
            <motion.span
              key={open ? "less" : "more"}
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduced ? undefined : { opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              {open ? "Show fewer" : `${hidden} more`}
            </motion.span>
          </AnimatePresence>
          <ChevronDown
            className={cn("h-3.5 w-3.5 transition-transform duration-200", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
      )}
    </div>
  );
}

/** Hostname without the `www.`, or the raw string if it will not parse. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
