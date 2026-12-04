import { memo, useEffect, useState } from "react";
import { useSiteLogo } from "@/lib/siteLogo";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { commonsSrcSet, commonsThumb, formatRate, initials, placeLine, type University } from "@/lib/universityAtlas";

/*
 * The two pictures every university gets: its crest, and its campus with the
 * name set on it.
 *
 * The campus treatment is the landing hero's: the photograph fills the frame,
 * a flat scrim holds it down far enough for white type to read on any part of
 * it, and the type sits directly on the picture. No gradient, no frosted box.
 */

/* --------------------------------------------------------------------- crest */

/** Wider than this, a logo file is a lockup with the name set beside the crest. */
const WORDMARK_RATIO = 2.2;
/** Smallest tile, in px, where a wordmark is still worth showing over initials. */
const WORDMARK_MIN_TILE = 64;
/** Photographs and scans that Wikidata lists as a logo. */
const NOT_A_MARK = /\.(jpe?g|tiff?)$/i;

type CommonsShape = "mark" | "wordmark" | "failed";
/** What each Commons logo turned out to be, so a card that remounts never re-measures. */
const commonsShape = new Map<string, CommonsShape>();

/**
 * The university's logo on a white tile, so a dark mark still reads on a dark
 * photograph. Tries the Commons logo first (a real vector file), then the
 * site's own icon through the shared resolver, and ends on the initials rather
 * than a broken image.
 *
 * Wikidata's "logo" is often the full lockup: a small crest beside the name
 * set in a line of type (Harvard, Oxford, Cambridge and Stanford are all 3:1
 * or wider). Fitted into a square tile that line shrinks to unreadable
 * hairlines, which looks like a logo that failed to load. So the Commons file
 * is measured when it arrives, kept hidden until then, and a wide one gives
 * way to the site's square icon, which for a university is nearly always its
 * crest. The wordmark comes back only when there is no icon and the tile is
 * big enough to read it. A logo stored as a JPEG or TIFF is a photograph of a
 * sign or a gate, not a mark, and is skipped.
 *
 * The site icon used to be its own unavatar-then-Google chain. unavatar gives
 * a visitor 25 lookups a day, which one scroll of this grid spent, and every
 * card after that waited on a dead request first. `useSiteLogo` asks the free
 * sources first, judges each by size (Google's unknown-site answer is a 16px
 * globe) and remembers the answer, so the grid looks the same on every visit.
 */
export function UniLogo({ uni, size = 40, className }: { uni: University; size?: number; className?: string }) {
  const commons =
    uni.logo && !NOT_A_MARK.test(uni.logo) ? commonsThumb(uni.logo, size > 60 ? 250 : 120) : null;
  const [, rerender] = useState(0);
  const [failedSite, setFailedSite] = useState<string | null>(null);

  const shape = commons ? commonsShape.get(commons) : undefined;
  const judge = (next: CommonsShape) => {
    if (!commons) return;
    commonsShape.set(commons, next);
    // Compared with what this tile drew, not with the map: another tile may
    // have measured the same file first, and this one still has to show it.
    if (shape !== next) rerender((n) => n + 1);
  };

  const usable = shape === "failed" ? null : commons;
  // The site icon is only looked up once the Commons file is missing, broken
  // or measured as a wordmark, so a good crest never costs a lookup.
  const wantSite = !usable || shape === "wordmark";
  const site = useSiteLogo(wantSite ? uni.domain || null : null);
  const siteSrc = wantSite && site.status === "ready" && site.src !== failedSite ? site.src : null;
  const siteSettled = !uni.domain || site.status === "none" || (site.status === "ready" && site.src === failedSite);

  let src: string | null = null;
  let probing = false;
  let wordmark = false;
  if (usable && shape === undefined) {
    src = usable;
    probing = true;
  } else if (usable && shape === "mark") {
    src = usable;
  } else if (siteSrc) {
    src = siteSrc;
  } else if (usable && shape === "wordmark" && siteSettled && size >= WORDMARK_MIN_TILE) {
    src = usable;
    wordmark = true;
  }
  const waiting = probing || (wantSite && !siteSrc && !siteSettled);

  const pad = Math.round(size * (wordmark ? 0.06 : 0.12));
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white", className)}
      style={{ width: size, height: size, padding: src ? pad : 0 }}
      aria-hidden
    >
      {src ? (
        <img
          key={src}
          src={src}
          alt=""
          className={cn("h-full w-full object-contain", probing && "opacity-0")}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            if (src !== usable) return;
            const img = e.currentTarget;
            if (!img.naturalWidth || !img.naturalHeight) return judge("failed");
            judge(img.naturalWidth / img.naturalHeight > WORDMARK_RATIO ? "wordmark" : "mark");
          }}
          onError={() => (src === usable ? judge("failed") : setFailedSite(src))}
        />
      ) : waiting ? null : (
        <span className="font-display font-semibold text-[#14203d]" style={{ fontSize: Math.max(11, size * 0.36) }}>
          {initials(uni.name) || "U"}
        </span>
      )}
    </span>
  );
}

/* -------------------------------------------------------------------- campus */

/**
 * The photograph, or a quiet navy plate with the initials when Wikidata has
 * none. Either way the frame is filled, so a grid with gaps in its data still
 * reads as one surface.
 */
export function CampusPhoto({
  uni,
  sizes,
  widths = [330, 500, 960],
  eager = false,
  className,
}: {
  uni: University;
  sizes: string;
  widths?: (330 | 500 | 960 | 1280 | 1920)[];
  eager?: boolean;
  className?: string;
}) {
  // 0: the srcset; 1: one retry at a single other standard width (a separate
  // file on Wikimedia's cache, so a dropped connection or a rate-limited
  // render of one size does not cost the photograph); 2: the plate.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => setAttempt(0), [uni.image]);
  if (uni.image && attempt < 2) {
    const retryWidth = widths.includes(330) ? 330 : widths[0];
    return (
      <img
        key={attempt}
        src={commonsThumb(uni.image, attempt === 0 ? widths[Math.min(1, widths.length - 1)] : retryWidth)}
        srcSet={attempt === 0 ? commonsSrcSet(uni.image, widths) : undefined}
        sizes={attempt === 0 ? sizes : undefined}
        alt=""
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setAttempt((n) => n + 1)}
        className={cn("absolute inset-0 h-full w-full object-cover", className)}
      />
    );
  }
  return (
    <div className={cn("absolute inset-0 overflow-hidden bg-[#14203d]", className)} aria-hidden>
      <span className="absolute -right-3 -top-6 select-none font-display text-[9rem] font-semibold leading-none tracking-tighter text-white/[0.06]">
        {initials(uni.name)}
      </span>
    </div>
  );
}

/* ---------------------------------------------------------------------- card */

export const UniCard = memo(function UniCard({ uni }: { uni: University }) {
  return (
    <Link
      to={`/universities/${encodeURIComponent(uni.key)}`}
      className="uni-card group relative isolate block aspect-[5/4] overflow-hidden rounded-xl bg-[#14203d] outline-none ring-offset-2 ring-offset-background transition-transform duration-200 focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.985]"
    >
      <CampusPhoto
        uni={uni}
        sizes="(min-width: 1800px) 18vw, (min-width: 1280px) 24vw, (min-width: 768px) 33vw, 100vw"
        className="transition-transform duration-700 ease-entrance group-hover:scale-[1.045]"
      />
      <span className="absolute inset-0 bg-[rgba(5,11,26,0.36)] transition-colors duration-300 group-hover:bg-[rgba(5,11,26,0.26)]" aria-hidden />

      <span className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3.5 text-[11px] font-medium uppercase tracking-[0.08em] text-white/90 [text-shadow:0_1px_3px_rgba(3,9,23,0.6)]">
        <span>{uni.founded ? `Est. ${uni.founded}` : ""}</span>
        <span className="tabular-nums">
          {[uni.qs !== undefined ? `QS ${uni.qs > 500 ? `${uni.qs}+` : `#${uni.qs}`}` : "", uni.admitRate !== undefined ? `${formatRate(uni.admitRate)} admitted` : ""].filter(Boolean).join(" \u00b7 ")}
        </span>
      </span>

      <span className="absolute inset-x-0 bottom-0 flex items-end gap-3 p-3.5 sm:p-4">
        <UniLogo uni={uni} size={42} className="shadow-[0_4px_14px_rgba(3,9,23,0.35)]" />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-3 font-display text-[16px] font-semibold leading-[1.18] tracking-[-0.01em] text-white [text-shadow:0_1px_3px_rgba(3,9,23,0.55),0_2px_14px_rgba(3,9,23,0.35)]">
            {uni.name}
          </span>
          <span className="mt-1 block truncate text-[12.5px] text-white/85 [text-shadow:0_1px_3px_rgba(3,9,23,0.6)]">{placeLine(uni)}</span>
        </span>
      </span>
    </Link>
  );
});

export function UniCardSkeleton() {
  return <div className="aspect-[5/4] animate-pulse rounded-xl bg-muted" aria-hidden />;
}
