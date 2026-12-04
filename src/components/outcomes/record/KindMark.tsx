import { cn } from "@/lib/utils";
import type { RecordKind } from "@/lib/outcomesRecord";
import { KIND_ICON } from "./kindIcons";

const MARK_SIZE = {
  sm: "h-8 w-8 rounded-md [&>svg]:h-4 [&>svg]:w-4",
  md: "h-10 w-10 rounded-md [&>svg]:h-5 [&>svg]:w-5",
  lg: "h-12 w-12 rounded-lg [&>svg]:h-6 [&>svg]:w-6",
};

/**
 * A kind's mark: its outline on a quiet grey square, the way LinkedIn marks a
 * section or an organisation without a logo. Used in the add menus, the form
 * and the empty profile; entries themselves show their organisation's logo.
 */
export function KindMark({
  kind,
  size = "md",
  className,
}: {
  kind: RecordKind;
  size?: keyof typeof MARK_SIZE;
  className?: string;
}) {
  const Icon = KIND_ICON[kind];
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center bg-[#e9e5df] text-[#5e5e5e] dark:bg-[#38434f] dark:text-[#c0c8d0]",
        MARK_SIZE[size],
        className,
      )}
    >
      <Icon strokeWidth={1.7} />
    </span>
  );
}
