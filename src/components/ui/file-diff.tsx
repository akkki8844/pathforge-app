import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * One file's changes, the way coding assistants show them: the path and a
 * +added / -removed count in the header, then the lines with their old and new
 * line numbers, a sign, and a green or red wash for what was added or removed.
 *
 * A new file is just a diff with nothing removed: every row is `add`, with no
 * old line number.
 */

export type DiffRowType = "ctx" | "add" | "del";

export interface DiffRow {
  /** Line number in the old file; null for an added line. */
  old: number | null;
  /** Line number in the new file; null for a removed line. */
  cur: number | null;
  type: DiffRowType;
  text: string;
}

const ROWS: DiffRow[] = [
  { old: 12, cur: 12, type: "ctx", text: "export function getToken() {" },
  { old: 13, cur: null, type: "del", text: "  return localStorage.token;" },
  { old: null, cur: 13, type: "add", text: '  const t = cookies.get("session");' },
  { old: null, cur: 14, type: "add", text: '  if (!t) throw new Error("no session");' },
  { old: null, cur: 15, type: "add", text: "  return t;" },
  { old: 14, cur: 16, type: "ctx", text: "}" },
];

export interface FileDiffProps {
  file?: string;
  rows?: DiffRow[];
  /** Controls on the right of the header, before the counts (copy, expand). */
  actions?: ReactNode;
  /** Hides the old-line column, for a file that is entirely new. */
  hideOldNumbers?: boolean;
  className?: string;
  bodyClassName?: string;
}

export default function FileDiff({
  file = "src/auth.ts",
  rows = ROWS,
  actions,
  hideOldNumbers = false,
  className,
  bodyClassName,
}: FileDiffProps) {
  const added = rows.filter((r) => r.type === "add").length;
  const removed = rows.filter((r) => r.type === "del").length;
  // Gutter width follows the longest line number, so a 900-line file and a
  // 9-line one both keep their code column aligned.
  const digits = String(rows.reduce((m, r) => Math.max(m, r.old ?? 0, r.cur ?? 0), 0)).length;
  const gutter = `${Math.max(2, digits) + 1.5}ch`;

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-[0_1px_2px_rgba(15,23,42,0.04)]",
        className,
      )}
    >
      <div className="flex min-h-[40px] items-center gap-3 border-b border-border bg-muted/50 px-3 py-1.5">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <svg
            className="shrink-0 text-muted-foreground"
            viewBox="0 0 24 24"
            width="15"
            height="15"
            aria-hidden="true"
          >
            <path
              d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="truncate font-mono text-[12.5px] font-medium text-foreground" title={file}>
            {file}
          </span>
        </span>
        {actions}
        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[12px] font-medium tabular-nums">
          <span className="text-emerald-600 dark:text-emerald-400">+{added}</span>
          <span className="text-red-600 dark:text-red-400">-{removed}</span>
        </span>
      </div>
      <div className={cn("overflow-auto py-1 font-mono text-[12.5px] leading-[1.7]", bodyClassName)}>
        <div className="min-w-max">
          {rows.map((r, i) => (
            <div
              key={i}
              className={cn(
                "flex",
                r.type === "add" && "bg-emerald-500/[0.09] dark:bg-emerald-400/[0.1]",
                r.type === "del" && "bg-red-500/[0.08] dark:bg-red-400/[0.1]",
              )}
            >
              {!hideOldNumbers && (
                <span
                  style={{ width: gutter }}
                  className="shrink-0 select-none pr-2 text-right text-muted-foreground/60"
                >
                  {r.old ?? ""}
                </span>
              )}
              <span
                style={{ width: gutter }}
                className="shrink-0 select-none pr-2 text-right text-muted-foreground/60"
              >
                {r.cur ?? ""}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "w-5 shrink-0 select-none text-center",
                  r.type === "add" && "text-emerald-600 dark:text-emerald-400",
                  r.type === "del" && "text-red-600 dark:text-red-400",
                )}
              >
                {r.type === "add" ? "+" : r.type === "del" ? "-" : ""}
              </span>
              {r.type !== "ctx" && <span className="sr-only">{r.type === "add" ? "Added: " : "Removed: "}</span>}
              <code
                className={cn(
                  "whitespace-pre pr-4 font-mono",
                  r.type === "del" ? "text-foreground/70" : "text-foreground",
                )}
              >
                {/* An empty line still needs a line box. */}
                {r.text || " "}
              </code>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
