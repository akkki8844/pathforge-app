import { Globe, Laptop } from "lucide-react";
import { cn } from "@/lib/utils";

/** Served as a file, not inlined: the mark appears a dozen times on the page. */
const pathforgeMark = "/assets/landing/pathforge-mark.webp";

/** The Pathforge mark on a black rounded tile, as the app icon would show it. */
export function MarkTile({ className, rounded = "rounded-[28%]" }: { className?: string; rounded?: string }) {
  return (
    <span className={cn("grid shrink-0 place-items-center bg-[#050506]", rounded, className)}>
      <img src={pathforgeMark} width={96} height={96} alt="" decoding="async" className="size-[68%] object-contain" />
    </span>
  );
}

/** The logo and wordmark, used in the header and the footer. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <MarkTile className="size-[2.05rem]" />
      <span className="lp-serif text-[1.6rem] leading-none tracking-[-0.035em] text-[#030003]">Pathforge</span>
    </span>
  );
}

/**
 * Three overlapping app tiles for the places Pathforge runs: the app itself,
 * the desktop build and the browser. `size` is the edge of one tile in rem.
 */
export function PlatformTiles({ size = 1.95, className }: { size?: number; className?: string }) {
  const tile = { width: `${size}rem`, height: `${size}rem` };
  const shadow = "shadow-[0_0.3rem_0.7rem_-0.25rem_rgba(15,23,42,0.45)] ring-[0.14rem] ring-white";
  return (
    <span aria-hidden="true" className={cn("inline-flex items-center", className)}>
      <span style={tile} className={cn("relative z-[1] -rotate-[9deg] rounded-[28%]", shadow)}>
        <MarkTile className="size-full" />
      </span>
      <span
        style={{ ...tile, marginLeft: `-${size * 0.32}rem` }}
        className={cn("relative z-[2] grid -translate-y-[0.12rem] place-items-center rounded-[28%] bg-[#0b84ff] text-white", shadow)}
      >
        <Laptop strokeWidth={2.2} className="size-[56%]" />
      </span>
      <span
        style={{ ...tile, marginLeft: `-${size * 0.32}rem` }}
        className={cn("relative z-[3] grid rotate-[8deg] place-items-center rounded-[28%] bg-white text-[#0a0a0a]", shadow)}
      >
        <Globe strokeWidth={2.2} className="size-[56%]" />
      </span>
    </span>
  );
}
