import type { ReactNode } from "react";
import {
  ArrowRight,
  Brain,
  CalendarDays,
  GraduationCap,
  ListPlus,
  Mail,
  Search,
  SquareCheck,
  SquareTerminal,
  Users,
  type LucideIcon,
} from "lucide-react";

/** "send_email" or "sendEmail" becomes "Send email". */
export function formatToolName(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : name;
}

/**
 * Icons for the categories the section knows. Pathforge's own advisor
 * categories come first; the rest cover the generic names the component's
 * examples use.
 */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  navigate: ArrowRight,
  tasks: SquareCheck,
  calendar: CalendarDays,
  colleges: GraduationCap,
  outcomes: ListPlus,
  gmail: Mail,
  email: Mail,
  google_calendar: CalendarDays,
  search: Search,
  web_search: Search,
  memory: Brain,
  executor: SquareTerminal,
  handoff: Users,
};

/**
 * The icon tile for a category, or null when there is none, so the section
 * draws its generic tool icon instead.
 */
export function getToolCategoryIcon(
  category: string,
  size: { width: number; height: number },
  iconUrl?: string,
): ReactNode | null {
  if (iconUrl) {
    return (
      <img
        src={iconUrl}
        alt=""
        width={size.width}
        height={size.height}
        className="min-h-8 min-w-8 rounded-lg object-contain p-1"
      />
    );
  }
  const Icon = CATEGORY_ICONS[category.toLowerCase()];
  if (!Icon) return null;
  return (
    <div className="min-h-8 min-w-8 rounded-lg bg-zinc-200 p-1 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
      <Icon aria-hidden="true" width={size.width} height={size.height} strokeWidth={2} />
    </div>
  );
}
