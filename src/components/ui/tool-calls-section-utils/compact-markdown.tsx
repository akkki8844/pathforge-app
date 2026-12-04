import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

/**
 * A tool's input or output, small. Text is read as Markdown; an object of
 * plain values becomes a short "key: value" list; anything deeper is shown
 * as formatted JSON.
 */
export function CompactMarkdown({ content, className }: { content: unknown; className?: string }) {
  if (content == null || content === "") return null;

  if (typeof content === "string" || typeof content === "number" || typeof content === "boolean") {
    return (
      <div
        className={cn(
          "max-w-[28rem] break-words leading-relaxed text-zinc-700 dark:text-zinc-300",
          "[&_a]:underline [&_code]:font-mono [&_li]:ml-4 [&_ol]:list-decimal [&_p+p]:mt-1 [&_ul]:list-disc",
          className,
        )}
      >
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{String(content)}</ReactMarkdown>
      </div>
    );
  }

  if (typeof content === "object" && !Array.isArray(content)) {
    const entries = Object.entries(content as Record<string, unknown>).filter(
      ([, v]) => v !== undefined && v !== null && v !== "",
    );
    const flat = entries.every(([, v]) => typeof v !== "object");
    if (flat) {
      return (
        <dl className={cn("grid max-w-[28rem] grid-cols-[auto_1fr] gap-x-3 gap-y-0.5", className)}>
          {entries.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-zinc-500 dark:text-zinc-500">{k}</dt>
              <dd className="break-words text-zinc-700 dark:text-zinc-300">{String(v)}</dd>
            </div>
          ))}
        </dl>
      );
    }
  }

  return (
    <pre
      className={cn(
        "max-w-[28rem] overflow-x-auto whitespace-pre-wrap break-words font-mono text-zinc-700 dark:text-zinc-300",
        className,
      )}
    >
      {JSON.stringify(content, null, 2)}
    </pre>
  );
}
