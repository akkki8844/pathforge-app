import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** The sign-in call to action: the landing's glossy aqua pill with an arrow. */
export function FlowButton({
  text = "Modern Button",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { text?: string }) {
  return (
    <button
      className={cn(
        "aq-btn aq-gloss aq-blue group inline-flex h-9 items-center gap-1.5 px-4 text-sm font-medium",
        className,
      )}
      {...props}
    >
      <span>{text}</span>
      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
    </button>
  );
}
