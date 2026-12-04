import { useState, type CSSProperties, type ReactNode } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * Liquid glass card (the pasted "liquid-weather-glass" component).
 *
 * Four layers: a backdrop blur bent by an SVG displacement filter, a face
 * that carries the glow, an edge of inset highlights, and the content on top.
 *
 * Imported from `framer-motion` rather than `motion/react`: they are the same
 * library under two names, and this app already ships framer-motion on every
 * route, so the `motion` package would be a second copy in the bundle.
 *
 * The SVG filter is a document-wide id. A page that shows many cards renders
 * <LiquidGlassFilter /> once and passes `renderFilter={false}` to each card,
 * so the id is not repeated in the DOM.
 */

export type GlassBlur = "sm" | "md" | "lg" | "xl";
export type GlassShadow = "none" | "xs" | "sm" | "md" | "lg" | "xl" | "2xl";

export interface LiquidGlassCardProps {
  children: ReactNode;
  className?: string;
  /** Drag the card around (with a spring back). Off where a parent owns dragging. */
  draggable?: boolean;
  /** Click to grow to expandedWidth x expandedHeight. */
  expandable?: boolean;
  width?: string;
  height?: string;
  expandedWidth?: string;
  expandedHeight?: string;
  blurIntensity?: GlassBlur;
  shadowIntensity?: GlassShadow;
  borderRadius?: string;
  glowIntensity?: GlassShadow;
  /** Render the #glass-blur SVG filter with this card. */
  renderFilter?: boolean;
  style?: CSSProperties;
}

const BLUR: Record<GlassBlur, string> = {
  sm: "backdrop-blur-sm",
  md: "backdrop-blur-md",
  lg: "backdrop-blur-lg",
  xl: "backdrop-blur-xl",
};

const SHADOW: Record<GlassShadow, string> = {
  none: "inset 0 0 0 0 rgba(255, 255, 255, 0)",
  xs: "inset 1px 1px 1px 0 rgba(255, 255, 255, 0.3), inset -1px -1px 1px 0 rgba(255, 255, 255, 0.3)",
  sm: "inset 2px 2px 2px 0 rgba(255, 255, 255, 0.35), inset -2px -2px 2px 0 rgba(255, 255, 255, 0.35)",
  md: "inset 3px 3px 3px 0 rgba(255, 255, 255, 0.45), inset -3px -3px 3px 0 rgba(255, 255, 255, 0.45)",
  lg: "inset 4px 4px 4px 0 rgba(255, 255, 255, 0.5), inset -4px -4px 4px 0 rgba(255, 255, 255, 0.5)",
  xl: "inset 6px 6px 6px 0 rgba(255, 255, 255, 0.55), inset -6px -6px 6px 0 rgba(255, 255, 255, 0.55)",
  "2xl": "inset 8px 8px 8px 0 rgba(255, 255, 255, 0.6), inset -8px -8px 8px 0 rgba(255, 255, 255, 0.6)",
};

const GLOW: Record<GlassShadow, string> = {
  none: "0 4px 4px rgba(0, 0, 0, 0.05), 0 0 12px rgba(0, 0, 0, 0.05)",
  xs: "0 4px 4px rgba(0, 0, 0, 0.15), 0 0 12px rgba(0, 0, 0, 0.08), 0 0 16px rgba(255, 255, 255, 0.05)",
  sm: "0 4px 4px rgba(0, 0, 0, 0.15), 0 0 12px rgba(0, 0, 0, 0.08), 0 0 24px rgba(255, 255, 255, 0.1)",
  md: "0 4px 4px rgba(0, 0, 0, 0.15), 0 0 12px rgba(0, 0, 0, 0.08), 0 0 32px rgba(255, 255, 255, 0.15)",
  lg: "0 4px 4px rgba(0, 0, 0, 0.15), 0 0 12px rgba(0, 0, 0, 0.08), 0 0 40px rgba(255, 255, 255, 0.2)",
  xl: "0 4px 4px rgba(0, 0, 0, 0.15), 0 0 12px rgba(0, 0, 0, 0.08), 0 0 48px rgba(255, 255, 255, 0.25)",
  "2xl": "0 4px 4px rgba(0, 0, 0, 0.15), 0 0 12px rgba(0, 0, 0, 0.08), 0 0 60px rgba(255, 255, 255, 0.3)",
};

/** The displacement that bends whatever is behind the glass. Render once per page. */
export function LiquidGlassFilter() {
  return (
    <svg className="pointer-events-none absolute h-0 w-0 overflow-hidden" aria-hidden="true" focusable="false">
      <defs>
        <filter id="glass-blur" x="0" y="0" width="100%" height="100%" filterUnits="objectBoundingBox">
          <feTurbulence type="fractalNoise" baseFrequency="0.003 0.007" numOctaves="1" result="turbulence" />
          <feDisplacementMap in="SourceGraphic" in2="turbulence" scale="200" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}

export function LiquidGlassCard({
  children,
  className = "",
  draggable = true,
  expandable = false,
  width,
  height,
  expandedWidth,
  expandedHeight,
  blurIntensity = "xl",
  borderRadius = "32px",
  glowIntensity = "sm",
  shadowIntensity = "md",
  renderFilter = true,
  style,
}: LiquidGlassCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const handleToggleExpansion = () => {
    if (!expandable) return;
    setIsExpanded((v) => !v);
  };

  const interactive = draggable || expandable;

  const layers = (
    <>
      {/* Bend layer: the backdrop, blurred and displaced. */}
      <div
        className={cn("absolute inset-0 z-0", BLUR[blurIntensity])}
        style={{ borderRadius, filter: "url(#glass-blur)" }}
      />
      {/* Face layer: the glow. */}
      <div className="absolute inset-0 z-10" style={{ borderRadius, boxShadow: GLOW[glowIntensity] }} />
      {/* Edge layer: the inset highlights. */}
      <div className="absolute inset-0 z-20" style={{ borderRadius, boxShadow: SHADOW[shadowIntensity] }} />
      {/* Content. */}
      <div className={cn("relative z-30", interactive ? "" : "h-full")}>{children}</div>
    </>
  );

  if (!interactive) {
    return (
      <>
        {renderFilter && <LiquidGlassFilter />}
        <div
          className={cn("relative", className)}
          style={{ borderRadius, width, height, ...style }}
        >
          {layers}
        </div>
      </>
    );
  }

  return (
    <>
      {renderFilter && <LiquidGlassFilter />}
      <motion.div
        className={cn("relative", draggable ? "cursor-grab active:cursor-grabbing" : "", expandable ? "cursor-pointer" : "", className)}
        style={{ borderRadius, ...(expandable ? {} : { width, height }), ...style }}
        variants={
          expandable
            ? {
                collapsed: { width: width || "auto", height: height || "auto" },
                expanded: { width: expandedWidth || "auto", height: expandedHeight || "auto" },
              }
            : undefined
        }
        initial={expandable ? "collapsed" : undefined}
        animate={expandable ? (isExpanded ? "expanded" : "collapsed") : undefined}
        transition={{ duration: 0.4, ease: [0.5, 1.5, 0.5, 1] }}
        onClick={handleToggleExpansion}
        drag={draggable}
        dragConstraints={draggable ? { left: 0, right: 0, top: 0, bottom: 0 } : undefined}
        dragElastic={draggable ? 0.3 : undefined}
        dragTransition={{ bounceStiffness: 300, bounceDamping: 10, power: 0.3 }}
        whileDrag={draggable ? { scale: 1.02 } : undefined}
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.98 }}
      >
        {layers}
      </motion.div>
    </>
  );
}

export default LiquidGlassCard;
