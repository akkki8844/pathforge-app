import { useEffect, useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Maximize2, RotateCcw, X } from "lucide-react";
import { useCopilot } from "@/hooks/useCopilot";
import { closeCopilot, copilotExamples, copilotStore, openCopilot } from "@/lib/teacher/copilot";
import { useTeacherRoster } from "@/hooks/useTeacherRoster";
import { studentName } from "@/lib/teacher/format";
import { CopilotOrb } from "./CopilotOrb";
import { CopilotThread } from "./CopilotThread";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * The copilot on every counsellor page: a capsule at the bottom, ⌘J / Ctrl+J
 * to open, and a side panel that stays open while pages change underneath it,
 * so the counsellor can watch it work.
 */
export function CopilotDock() {
  const { open, sending, turns, show, hide, clear } = useCopilot();
  const { pathname } = useLocation();
  const { students } = useTeacherRoster();
  const examples = useMemo(() => copilotExamples(students), [students]);
  const fullPage = pathname.startsWith("/teacher/copilot");

  const viewing = useMemo(() => {
    const id = pathname.match(/^\/teacher\/students\/([^/]+)/)?.[1];
    const s = id ? students.find((x) => x.user_id === id) : undefined;
    return s ? studentName(s) : null;
  }, [pathname, students]);

  // The support and feedback buttons sit where the panel's composer is.
  const covering = open || fullPage;
  useEffect(() => {
    if (!covering) return;
    document.documentElement.setAttribute("data-copilot", "");
    return () => document.documentElement.removeAttribute("data-copilot");
  }, [covering]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const isOpen = copilotStore.get().open;
      if (e.key.toLowerCase() === "j" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (isOpen) closeCopilot();
        else openCopilot();
      } else if (e.key === "Escape" && isOpen) {
        closeCopilot();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  if (fullPage) return null;

  return (
    <>
      {/* Centred by the wrapper: motion owns the button's transform. */}
      <AnimatePresence>
        {!open && (
          <div className="pad-safe-bottom pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center">
            <motion.button
              type="button"
              onClick={show}
              initial={{ y: 16, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 16, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="aq-capsule pointer-events-auto flex items-center gap-2.5 py-1.5 pl-1.5 pr-4 text-sm font-medium text-foreground"
            >
              <CopilotOrb size={30} busy={sending} />
              {sending ? <span className="cp-shimmer">Copilot is working</span> : "Ask Copilot"}
              <kbd className="hidden rounded-md border border-border bg-muted/70 px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground sm:inline">
                {isMac ? "⌘J" : "Ctrl J"}
              </kbd>
            </motion.button>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && (
          <motion.aside
            aria-label="Copilot"
            initial={{ x: 24, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 24, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="aq-sheet fixed inset-x-3 bottom-3 top-[4.5rem] z-50 flex flex-col rounded-[1.5rem] p-3 sm:left-auto sm:right-4 sm:w-[420px]"
          >
            <header className="flex items-center gap-2.5 px-1 pb-3">
              <CopilotOrb size={32} busy={sending} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">Copilot</p>
                <p className="truncate text-[12px] text-muted-foreground">
                  {viewing ? `On ${viewing}'s file` : `Reading ${students.length} ${students.length === 1 ? "student" : "students"}`}
                </p>
              </div>
              {turns.length > 0 && (
                <button type="button" onClick={clear} aria-label="Start over" className="lg-icon rounded-full p-2 text-muted-foreground hover:text-foreground">
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              <Link to="/teacher/copilot" aria-label="Open full page" className="lg-icon rounded-full p-2 text-muted-foreground hover:text-foreground">
                <Maximize2 className="h-3.5 w-3.5" />
              </Link>
              <button type="button" onClick={hide} aria-label="Close copilot" className="lg-icon rounded-full p-2 text-muted-foreground hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            </header>
            <CopilotThread examples={examples} autoFocus className="flex-1" />
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
