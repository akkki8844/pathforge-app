import type { DiffRow } from "@/components/ui/file-diff";

/**
 * Reading the advisor's code blocks as files.
 *
 * When the advisor writes a program (a script that builds a PDF, a page, a
 * function) the answer shows it the way coding assistants do: as a file card
 * with its path and a count of lines added. When it changes code the student
 * already has, it sends a unified diff, and that becomes the same card with
 * removed lines in red and added lines in green.
 *
 * Not every fence is a file. A one-line shell command or a three-line example
 * reads better as a plain code block, so only blocks that name a file, or are
 * long enough in a language people save to files, become cards.
 */

export interface CodeFile {
  file: string;
  rows: DiffRow[];
  /** True when every row was added: a new file, so no old-line column. */
  isNew: boolean;
  /** What the copy button copies: the new file's text, or the patch. */
  copyText: string;
}

/** Languages people save to files, and the name a file gets when none is given. */
const DEFAULT_NAMES: Record<string, string> = {
  python: "script.py",
  py: "script.py",
  javascript: "index.js",
  js: "index.js",
  jsx: "App.jsx",
  typescript: "index.ts",
  ts: "index.ts",
  tsx: "App.tsx",
  html: "index.html",
  css: "styles.css",
  scss: "styles.scss",
  java: "Main.java",
  kotlin: "Main.kt",
  swift: "main.swift",
  c: "main.c",
  cpp: "main.cpp",
  "c++": "main.cpp",
  csharp: "Program.cs",
  cs: "Program.cs",
  go: "main.go",
  rust: "main.rs",
  rs: "main.rs",
  ruby: "main.rb",
  rb: "main.rb",
  php: "index.php",
  r: "analysis.R",
  sql: "query.sql",
  latex: "document.tex",
  tex: "document.tex",
  vue: "App.vue",
  svelte: "App.svelte",
  dart: "main.dart",
};

/** A block this long in a file language is a file even when it is not named. */
const MIN_UNNAMED_LINES = 8;

const PATH = /^[\w@~.-]+(?:\/[\w@.-]+)*\.[A-Za-z0-9]{1,8}$/;

/** `title="make_pdf.py"`, `filename=src/app.ts`, or a bare `make_pdf.py` after the language. */
function nameFromMeta(meta: string | null | undefined): string | null {
  if (!meta) return null;
  const kv = /(?:title|file|filename|name|path)\s*=\s*["']?([^"'\s]+)["']?/i.exec(meta);
  if (kv && PATH.test(kv[1])) return kv[1];
  for (const token of meta.split(/\s+/)) {
    if (PATH.test(token)) return token;
  }
  return null;
}

/** `# make_pdf.py`, `// src/App.tsx`, `<!-- index.html -->`, `/* styles.css *\/`, `-- query.sql`. */
function nameFromFirstLine(line: string): string | null {
  const m = /^\s*(?:#|\/\/|--|;|%|<!--|\/\*)\s*(?:file(?:name)?:\s*)?([\w@~./-]+)\s*(?:-->|\*\/)?\s*$/i.exec(line);
  if (!m) return null;
  const name = m[1];
  // A comment that is only a word ("# Setup") is not a file name.
  return PATH.test(name) ? name : null;
}

/** A plain code block as a new file, or null when it should stay a code block. */
export function codeAsFile(code: string, lang: string | null, meta?: string | null): CodeFile | null {
  const language = (lang || "").toLowerCase();
  if (!language || language === "diff" || language === "patch") return null;
  let lines = code.replace(/\n$/, "").split("\n");

  let file = nameFromMeta(meta);
  if (!file && lines.length > 1) {
    const fromComment = nameFromFirstLine(lines[0]);
    if (fromComment) {
      file = fromComment;
      lines = lines.slice(1);
      // The comment line is the label; a blank line under it is just spacing.
      if (lines[0]?.trim() === "") lines = lines.slice(1);
    }
  }
  if (!file) {
    const fallback = DEFAULT_NAMES[language];
    if (!fallback || lines.length < MIN_UNNAMED_LINES) return null;
    file = fallback;
  }

  return {
    file,
    rows: lines.map((text, i) => ({ old: null, cur: i + 1, type: "add" as const, text })),
    isNew: true,
    copyText: lines.join("\n"),
  };
}

function stripPrefix(path: string): string {
  return path.replace(/^[ab]\//, "").replace(/\t.*$/, "").trim();
}

/**
 * A unified diff (```diff) as one card per file.
 *
 * Reads `--- a/path` / `+++ b/path` headers and `@@ -12,3 +12,5 @@` hunks for
 * line numbers. A model will sometimes send a loose diff with only `+`, `-`
 * and context lines; that is numbered from 1, which is still the right shape.
 * A hunk break between two hunks is shown as an empty context row.
 */
export function parseUnifiedDiff(text: string, fallbackName = "changes.diff"): CodeFile[] {
  const out: CodeFile[] = [];
  let oldNo = 1;
  let curNo = 1;
  let pendingOld: string | null = null;
  let sawHunk = false;

  const start = (name: string) => {
    out.push({ file: name, rows: [], isNew: false, copyText: "" });
    oldNo = 1;
    curNo = 1;
    sawHunk = false;
  };

  const lines = text.replace(/\n$/, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.startsWith("diff --git ") || raw.startsWith("index ") || raw.startsWith("new file mode") || raw.startsWith("deleted file mode") || raw.startsWith("similarity index") || raw.startsWith("rename ")) {
      continue;
    }
    // A file header is a `---` line followed by a `+++` line. Checked as a
    // pair, because a removed SQL comment (`-- note`) also starts with `---`.
    if (raw.startsWith("--- ") && lines[i + 1]?.startsWith("+++ ")) {
      pendingOld = stripPrefix(raw.slice(4));
      continue;
    }
    if (raw.startsWith("+++ ") && pendingOld !== null) {
      const next = stripPrefix(raw.slice(4));
      start(next === "/dev/null" ? pendingOld || fallbackName : next);
      pendingOld = null;
      continue;
    }
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) {
      if (!out.length) start(fallbackName);
      const c = out[out.length - 1];
      if (sawHunk && c.rows.length) c.rows.push({ old: null, cur: null, type: "ctx", text: "" });
      oldNo = Number(hunk[1]);
      curNo = Number(hunk[2]);
      sawHunk = true;
      continue;
    }
    if (raw.startsWith("\\ No newline")) continue;
    if (!out.length) start(fallbackName);
    const c = out[out.length - 1];
    if (raw.startsWith("+")) {
      c.rows.push({ old: null, cur: curNo++, type: "add", text: raw.slice(1) });
    } else if (raw.startsWith("-")) {
      c.rows.push({ old: oldNo++, cur: null, type: "del", text: raw.slice(1) });
    } else {
      c.rows.push({ old: oldNo++, cur: curNo++, type: "ctx", text: raw.startsWith(" ") ? raw.slice(1) : raw });
    }
  }

  for (const f of out) {
    f.isNew = f.rows.length > 0 && f.rows.every((r) => r.type === "add");
    f.copyText = text;
  }
  return out.filter((f) => f.rows.length > 0);
}
