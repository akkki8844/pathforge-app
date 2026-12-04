import { cn } from "@/lib/utils";
import { PathbotMark } from "./PathbotMark";

/**
 * Pathbot as a contact: its mark in a plain round avatar on the brand blue,
 * so it reads as a member of the chat list rather than an app icon.
 */
export function PathbotAvatar({ className }: { className?: string }) {
  return (
    <span
      data-pathbot
      aria-hidden="true"
      className={cn(
        "inline-grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-primary",
        className,
      )}
    >
      <PathbotMark className="size-[78%] rounded-none" />
    </span>
  );
}
