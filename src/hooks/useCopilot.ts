import { useEffect, useState, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  COUNSELLOR_CHANGED, ask, clearCopilot, closeCopilot, copilotStore, dismissStep, openCopilot, runStep,
  type Env,
} from "@/lib/teacher/copilot";

/** The copilot conversation, bound to the current page and router. */
export function useCopilot() {
  const state = useSyncExternalStore(copilotStore.subscribe, copilotStore.get);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const qc = useQueryClient();
  const env: Env = { page: pathname, go: navigate, refresh: () => void qc.invalidateQueries() };

  return {
    ...state,
    ask: async (text: string) => {
      const error = await ask(text, env);
      if (error) toast.error(error);
    },
    approve: (turn: number, step: number) => runStep(turn, step, env),
    dismiss: dismissStep,
    show: openCopilot,
    hide: closeCopilot,
    clear: clearCopilot,
  };
}

/** Bumps when the copilot changes counsellor data; add it to a loader's deps to reload. */
export function useCounsellorChanged() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(COUNSELLOR_CHANGED, bump);
    return () => window.removeEventListener(COUNSELLOR_CHANGED, bump);
  }, []);
  return version;
}
