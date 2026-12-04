import "./copilot.css";
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** The copilot's presence: a small living orb that speeds up while it works. */
export function CopilotOrb({ size = 28, busy = false, className }: { size?: number; busy?: boolean; className?: string }) {
  const style = { width: size, height: size, "--cp-blur": `${Math.max(1, size * 0.06)}px` } as CSSProperties;
  return <span aria-hidden className={cn("cp-orb", className)} data-busy={busy} style={style} />;
}
