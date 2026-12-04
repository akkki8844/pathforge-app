import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Button } from "@/components/ui/button";
import { BrandLogo, domainFromUrl } from "@/components/BrandLogo";
import { EASE_OUT_EXPO } from "@/lib/motion";
import { safeExternalUrl } from "@/lib/safeUrl";
import { cn } from "@/lib/utils";
import { str, type LoggedEntry } from "@/lib/outcomesRecord";
import { orgNameOf } from "@/lib/orgLogo";
import { CardHeading, EntryLogo, ProfileCard } from "./parts";

/**
 * The entries a student pinned, as a row of tiles under the top card, like
 * LinkedIn's Featured. Pinning is in each entry's menu; a tile goes to its
 * entry below. Three fit across a wide card; more scroll, with arrows.
 */
export function FeaturedCard({
  entries,
  onJump,
}: {
  entries: LoggedEntry[];
  onJump: (id: string) => void;
}) {
  const reduced = useReducedMotion();
  const rail = useRef<HTMLUListElement>(null);
  const [can, setCan] = useState({ back: false, next: false });

  const measure = useCallback(() => {
    const el = rail.current;
    if (!el) return;
    setCan({
      back: el.scrollLeft > 4,
      next: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure, entries.length]);

  const page = (dir: 1 | -1) => {
    const el = rail.current;
    if (!el) return;
    el.scrollBy({
      left: dir * el.clientWidth * 0.9,
      behavior: reduced ? "auto" : "smooth",
    });
  };

  return (
    <ProfileCard labelledBy="profile-featured" className="px-4 py-5 sm:px-6">
        <CardHeading id="profile-featured" title="Featured">
          {(can.back || can.next) && (
            <>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => page(-1)}
                disabled={!can.back}
                aria-label="Previous"
                className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground"
              >
                <ChevronLeft className="!size-5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => page(1)}
                disabled={!can.next}
                aria-label="Next"
                className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground"
              >
                <ChevronRight className="!size-5" />
              </Button>
            </>
          )}
        </CardHeading>
        <ul
          ref={rail}
          onScroll={measure}
          className="-mx-4 mt-3 flex snap-x snap-mandatory scroll-px-4 gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:-mx-6 sm:scroll-px-6 sm:px-6 [&::-webkit-scrollbar]:hidden"
        >
          {entries.map((entry, i) => {
            const { spec, row } = entry;
            const title = str(row, spec.titleKey).trim() || spec.label;
            const outcome = spec.outcomeKey
              ? str(row, spec.outcomeKey).trim()
              : "";
            const description = str(row, "description").trim();
            const org = orgNameOf(entry) !== title ? orgNameOf(entry) : "";
            const link = safeExternalUrl(str(row, "link").trim());
            const domain = link ? domainFromUrl(link) : null;
            return (
              <motion.li
                key={entry.id}
                className="w-[15.5rem] shrink-0 snap-start sm:w-[calc((100%-1rem)/3)]"
                initial={reduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.45,
                  delay: 0.14 + i * 0.05,
                  ease: EASE_OUT_EXPO,
                }}
              >
                <motion.button
                  type="button"
                  onClick={() => onJump(entry.id)}
                  whileHover={reduced ? undefined : { y: -2 }}
                  whileTap={reduced ? undefined : { scale: 0.985 }}
                  transition={{ type: "spring", stiffness: 420, damping: 30 }}
                  className="flex h-full min-h-[11rem] w-full flex-col rounded-lg border border-border bg-card p-3.5 text-left transition-[border-color,box-shadow] duration-200 hover:border-foreground/25 hover:shadow-[0_4px_12px_rgb(0_0_0/0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex items-center gap-2">
                    <EntryLogo entry={entry} size="sm" />
                    <span className="text-[12px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                      {spec.label}
                    </span>
                  </span>
                  <span className="mt-3 line-clamp-2 text-[15px] font-semibold leading-[1.35]">
                    {title}
                  </span>
                  {org && (
                    <span className="mt-0.5 truncate text-[14px] leading-snug text-foreground">
                      {org}
                    </span>
                  )}
                  {(outcome || description) && (
                    <span
                      className={cn(
                        "mt-1.5 text-[14px] leading-snug text-muted-foreground",
                        org ? "line-clamp-2" : "line-clamp-3",
                      )}
                    >
                      {outcome || description}
                    </span>
                  )}
                  {domain && (
                    <span className="mt-auto flex items-center gap-1.5 pt-3 text-[13px] font-medium text-foreground/75">
                      <BrandLogo
                        name={domain}
                        url={link}
                        size={14}
                        className="rounded-[3px]"
                      />
                      <span className="truncate">{domain}</span>
                    </span>
                  )}
                </motion.button>
              </motion.li>
            );
          })}
        </ul>
    </ProfileCard>
  );
}
