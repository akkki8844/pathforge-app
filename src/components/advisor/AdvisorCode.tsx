import { useCallback, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import FileDiff from "@/components/ui/file-diff";
import { markdownCodeComponents } from "@/components/advisor/CodeBlock";
import { codeAsFile, parseUnifiedDiff, type CodeFile } from "@/lib/codeFiles";

/**
 * Code in the advisor's answers, shown as files.
 *
 * A program the advisor writes - the script that builds a PDF, a page, a
 * function - arrives as a file card: its path, a +N count, and every line
 * marked as added. A change to code the student already has arrives as a
 * unified diff and becomes the same card with removed lines in red. Short
 * snippets and shell commands stay plain code blocks; see lib/codeFiles for
 * where that line is drawn.
 *
 * The card updates as the answer streams, so a file reads as being written
 * line by line and its count climbs with it.
 */

function FileCard({ file }: { file: CodeFile }) {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(file.copyText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* Clipboard blocked (an insecure origin, a denied permission): nothing to do. */
    }
  }, [file.copyText]);

  return (
    <FileDiff
      file={file.file}
      rows={file.rows}
      hideOldNumbers={file.isNew}
      className="my-4 border-[hsl(var(--adv-line))] bg-[hsl(var(--adv-field))]"
      bodyClassName="max-h-[28rem]"
      actions={
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? "Copied" : `Copy ${file.file}`}
          title={copied ? "Copied" : "Copy"}
          className="aq-btn flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-[hsl(var(--adv-hover))] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      }
    />
  );
}

type CodeProps = {
  className?: string;
  children?: ReactNode;
  node?: { data?: { meta?: string | null } };
};

export const advisorMarkdownComponents = {
  ...markdownCodeComponents,
  code: (props: CodeProps) => {
    const { className, children, node } = props;
    const raw = String(children ?? "");
    const lang = /language-([\w+#-]+)/.exec(className ?? "")?.[1]?.toLowerCase() ?? null;

    // Inline code and anything that is not a file fall through to the
    // ordinary code block.
    if (lang) {
      if (lang === "diff" || lang === "patch") {
        const files = parseUnifiedDiff(raw);
        if (files.length) {
          return (
            <>
              {files.map((f, i) => (
                <FileCard key={`${f.file}-${i}`} file={f} />
              ))}
            </>
          );
        }
      } else {
        const file = codeAsFile(raw, lang, node?.data?.meta);
        if (file) return <FileCard file={file} />;
      }
    }
    return markdownCodeComponents.code(props);
  },
};
