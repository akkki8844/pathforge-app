import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The copilot's input. The rotating placeholder is adapted from Placeholders
 * And Vanish Input on 21st.dev (Aceternity): it shows what the copilot can do
 * without a help page.
 */
export function CopilotComposer({
  onSubmit,
  busy,
  examples,
  autoFocus,
  large,
}: {
  onSubmit: (text: string) => void;
  busy: boolean;
  examples: string[];
  autoFocus?: boolean;
  large?: boolean;
}) {
  const [value, setValue] = useState("");
  const [hint, setHint] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (value || examples.length < 2) return;
    const t = setInterval(() => setHint((h) => (h + 1) % examples.length), 3200);
    return () => clearInterval(t);
  }, [value, examples.length]);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  const submit = () => {
    if (!value.trim() || busy) return;
    onSubmit(value);
    setValue("");
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className={cn(
        "aq-field relative flex items-end gap-2 rounded-[1.25rem] border border-border bg-card p-1.5 pl-4 focus-within:border-[hsl(var(--ring))] focus-within:shadow-[0_0_0_3.5px_hsl(var(--ring)/0.28)]",
        large && "p-2 pl-5",
      )}
    >
      <div className="relative min-w-0 flex-1 self-center">
        <textarea
          ref={ref}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={1}
          aria-label="Ask or tell the copilot"
          className={cn(
            "block max-h-40 w-full resize-none bg-transparent py-2 text-sm text-foreground outline-none focus-visible:ring-0 focus-visible:ring-offset-0 [field-sizing:content]",
            large && "text-[15px]",
          )}
        />
        {!value && (
          <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center overflow-hidden">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={hint}
                initial={reduce ? false : { y: 8, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={reduce ? undefined : { y: -8, opacity: 0 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className={cn("truncate text-sm text-muted-foreground", large && "text-[15px]")}
              >
                {examples[hint % examples.length]}
              </motion.span>
            </AnimatePresence>
          </div>
        )}
      </div>
      <Button
        type="submit"
        size="icon"
        disabled={!value.trim() || busy}
        aria-label="Send to copilot"
        className={cn("h-9 w-9 shrink-0 rounded-full", large && "h-10 w-10")}
      >
        <ArrowUp className="h-4 w-4" />
      </Button>
    </form>
  );
}
