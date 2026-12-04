import type { LucideIcon } from "lucide-react";
import { ChevronDown, Wrench } from "lucide-react";

/**
 * The tool-calls section was written against Hugeicons. Pathforge already
 * ships lucide-react, so this file keeps the Hugeicons-style API
 * (`<HugeiconsIcon icon={...} size={...} />`) and draws lucide icons, rather
 * than adding a second icon package.
 */

export type IconDefinition = LucideIcon;

export const ArrowDown01Icon: IconDefinition = ChevronDown;
export const ToolsIcon: IconDefinition = Wrench;

export function HugeiconsIcon({
  icon: Icon,
  size = 24,
  strokeWidth = 2,
  className,
}: {
  icon: IconDefinition;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  return <Icon aria-hidden="true" width={size} height={size} strokeWidth={strokeWidth} className={className} />;
}
