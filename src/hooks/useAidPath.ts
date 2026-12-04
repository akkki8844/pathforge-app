import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useRoutineTasks } from "@/hooks/routine/useRoutineData";
import { loadAid, type School } from "@/lib/discovery/catalogue";
import {
  buildPath,
  cssTitle,
  cycleFor,
  cycleLabel,
  defaultResidency,
  describe,
  dueInstant,
  enteringYear,
  fafsaTitle,
  loadAidPath,
  matchList,
  refSchool,
  schoolIdsIn,
  schoolTitle,
  tasksByRef,
  type AidPathData,
  type FormStep,
  type ListMatch,
  type Path,
  type Residency,
  type SchoolStep,
} from "@/lib/aidPath";
import type { RoutineTask } from "@/lib/routine/types";

/**
 * The student's Aid Path, live: the data, their list, their planner tasks,
 * and the writes that tick a form off or give it a date.
 *
 * Every write is a planner write, through the same hook the Routine pages
 * use, so the path, the calendar and the Chrome extension cannot disagree.
 * Two preferences that are not facts about any one form, whether the student
 * files as a U.S. or an international applicant and which state they live
 * in, are kept per student in this browser; they only change what is shown.
 */

export const FAFSA_URL = "https://studentaid.gov/h/apply-for-aid/fafsa";
export const CSS_URL = "https://cssprofile.collegeboard.org";

interface Prefs {
  residency?: Residency;
  state?: string;
}

const prefsKey = (userId: string | undefined) => `pf_aid_path_${userId ?? "anon"}`;

function readPrefs(userId: string | undefined): Prefs {
  try {
    const raw = localStorage.getItem(prefsKey(userId));
    const p = raw ? (JSON.parse(raw) as Prefs) : {};
    return {
      residency: p.residency === "us" || p.residency === "intl" ? p.residency : undefined,
      state: typeof p.state === "string" && /^[A-Z]{2}$/.test(p.state) ? p.state : undefined,
    };
  } catch {
    return {};
  }
}

function writePrefs(userId: string | undefined, p: Prefs) {
  try {
    localStorage.setItem(prefsKey(userId), JSON.stringify(p));
  } catch {
    // Storage blocked: the choice holds for this visit.
  }
}

export type AidPathState =
  | { status: "loading" }
  | { status: "error"; retry: () => void }
  | {
      status: "ready";
      data: AidPathData;
      rows: School[];
      path: Path;
      list: ListMatch;
      state: string | null;
      entering: number | null;
    };

export function useAidPath() {
  const { user, onboardingData } = useAuth();
  const userId = user?.id;
  const { tasks, loading: tasksLoading, error: tasksError, refetch, createTask, updateTask, deleteTask, setTaskStatus } =
    useRoutineTasks();

  /* ---- data */
  const [data, setData] = useState<{ aid: School[]; path: AidPathData } | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    Promise.all([loadAid(), loadAidPath()])
      .then(([aid, path]) => setData({ aid: aid.rows, path }))
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  /* ---- preferences */
  const [prefs, setPrefs] = useState<Prefs>(() => readPrefs(userId));
  useEffect(() => setPrefs(readPrefs(userId)), [userId]);
  const residency: Residency = prefs.residency ?? defaultResidency(onboardingData?.country);
  const state = residency === "us" ? prefs.state ?? null : null;
  const setResidency = useCallback(
    (r: Residency) =>
      setPrefs((p) => {
        const next = { ...p, residency: r };
        writePrefs(userId, next);
        return next;
      }),
    [userId],
  );
  const setState = useCallback(
    (s: string | null) =>
      setPrefs((p) => {
        const next = { ...p, state: s ?? undefined };
        writePrefs(userId, next);
        return next;
      }),
    [userId],
  );

  /* ---- the path */
  const targets = onboardingData?.target_universities;
  const entering = enteringYear(onboardingData?.application_year);

  const view = useMemo((): AidPathState => {
    if (failed || (tasksError && !tasks.length)) {
      return {
        status: "error",
        retry: () => {
          load();
          void refetch();
        },
      };
    }
    if (!data || tasksLoading) return { status: "loading" };

    const { cycle, future } = cycleFor(data.path, entering);
    const byRef = tasksByRef(tasks);
    const list = matchList(targets ?? [], data.aid);
    const byId = new Map(data.aid.map((s) => [s.id, s]));
    const listed = new Set(list.schools.map((m) => m.school.id));
    const added = schoolIdsIn(byRef, cycle)
      .filter((id) => !listed.has(id))
      .map((id) => byId.get(id))
      .filter((s): s is School => !!s)
      .sort((a, b) => a.name.localeCompare(b.name));

    const path = buildPath({
      data: data.path,
      cycle,
      future,
      residency,
      state,
      schools: [...list.schools.map((m) => ({ school: m.school, listed: true })), ...added.map((school) => ({ school, listed: false }))],
      byRef,
    });
    return { status: "ready", data: data.path, rows: data.aid, path, list, state, entering };
  }, [failed, tasksError, tasks, data, tasksLoading, entering, targets, residency, state, load, refetch]);

  /* ---- writes */

  // One write per form at a time: a double click must not make two tasks.
  const busyRef = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const run = useCallback(async (ref: string, write: () => Promise<unknown>, failure: string) => {
    if (busyRef.current.has(ref)) return false;
    busyRef.current.add(ref);
    setBusy(new Set(busyRef.current));
    try {
      await write();
      return true;
    } catch (err) {
      toast.error(failure, { description: err instanceof Error ? err.message : undefined });
      return false;
    } finally {
      busyRef.current.delete(ref);
      setBusy(new Set(busyRef.current));
    }
  }, []);

  const ready = view.status === "ready" ? view : null;

  /** What a new task for a step is written with. */
  const draftFor = useCallback(
    (step: FormStep | SchoolStep) => {
      if (!ready) return null;
      const { path } = ready;
      const cycle = path.cycle;
      if (step.kind === "school") {
        const forms = [
          path.residency === "us" ? "FAFSA" : "",
          step.needsCss ? "CSS Profile" : "",
          step.needsCss && step.rule?.noncustodial ? "a CSS Profile from a noncustodial parent, if your parents live apart" : "",
          step.needsCss && step.rule?.idoc ? "tax documents through IDOC" : "",
        ].filter(Boolean);
        return {
          title: schoolTitle(step.school),
          lines: [
            forms.length ? `Forms: ${forms.join("; ")}.` : "",
            `Set this task's date to ${step.school.name}'s own financial aid deadline for ${cycleLabel(cycle)}.`,
          ],
          priority: "medium" as const,
        };
      }
      // The date is the task's own field, which the student can move, so the
      // description says what the form is and where to file it, not when.
      if (step.kind === "fafsa") {
        return {
          title: fafsaTitle(cycle),
          lines: [`File it at ${FAFSA_URL}. Your colleges and your state's aid programs all read it.`],
          priority: "high" as const,
        };
      }
      return {
        title: cssTitle(cycle),
        lines: [`File it at ${CSS_URL}. You fill it in once and choose the colleges it goes to.`],
        priority: "high" as const,
      };
    },
    [ready],
  );

  /** Puts a step in the planner, or moves its date. `date` is YYYY-MM-DD or null. */
  const plan = useCallback(
    (step: FormStep | SchoolStep, date: string | null) => {
      const draft = draftFor(step);
      if (!draft) return Promise.resolve(false);
      if (step.task) {
        return run(
          step.ref,
          () => updateTask({ id: step.task!.id, patch: { due_at: date ? dueInstant(date) : null } }),
          "Couldn't change that date.",
        );
      }
      return run(
        step.ref,
        () =>
          createTask({
            title: draft.title,
            description: describe(draft.lines, step.ref),
            due_at: date ? dueInstant(date) : null,
            priority: draft.priority,
            category: "applications",
            status: "todo",
            estimated_minutes: null,
            recurrence: "none",
            goal_id: null,
            completed_at: null,
          }),
        "Couldn't add that to your planner.",
      );
    },
    [draftFor, run, createTask, updateTask],
  );

  /** Ticks a step done, or open again. A step with no task gets one, already done. */
  const toggle = useCallback(
    (step: FormStep | SchoolStep) => {
      const draft = draftFor(step);
      if (!draft) return Promise.resolve(false);
      if (step.task) {
        const next = step.task.status === "done" ? "todo" : "done";
        return run(step.ref, () => setTaskStatus({ id: step.task!.id, status: next }), "Couldn't update that form.");
      }
      const date = step.kind === "school" ? null : step.due?.date ?? null;
      return run(
        step.ref,
        () =>
          createTask({
            title: draft.title,
            description: describe(draft.lines, step.ref),
            due_at: date ? dueInstant(date) : null,
            priority: draft.priority,
            category: "applications",
            status: "done",
            estimated_minutes: null,
            recurrence: "none",
            goal_id: null,
            completed_at: new Date().toISOString(),
          }),
        "Couldn't update that form.",
      );
    },
    [draftFor, run, createTask, setTaskStatus],
  );

  /** Adds a college that is not on the student's list. */
  const addSchool = useCallback(
    (school: School) => {
      if (!ready) return Promise.resolve(false);
      const ref = refSchool(ready.path.cycle, school.id);
      if (ready.path.schools.some((s) => s.ref === ref)) return Promise.resolve(true);
      const rule = ready.data.css.get(`${school.name}|${school.state}`) ?? null;
      const step: SchoolStep = {
        kind: "school",
        ref,
        school,
        rule,
        listed: false,
        needsCss: !!rule && (ready.path.residency === "us" ? rule.domestic : rule.international),
        task: null,
      };
      return plan(step, null);
    },
    [ready, plan],
  );

  /** Takes an added college off the path. Its task goes, with Undo. */
  const removeSchool = useCallback(
    (step: SchoolStep) => {
      const task = step.task as RoutineTask | null;
      if (!task || step.listed) return Promise.resolve(false);
      return run(step.ref, () => deleteTask(task.id), "Couldn't remove that college.").then((ok) => {
        if (ok) {
          toast(`${step.school.name} is off your aid path.`, {
            action: {
              label: "Undo",
              onClick: () => {
                const { id, user_id, created_at, updated_at, ...rest } = task;
                void run(step.ref, () => createTask(rest), "Couldn't put it back.");
              },
            },
          });
        }
        return ok;
      });
    },
    [run, deleteTask, createTask],
  );

  return {
    view,
    residency,
    setResidency,
    setState,
    busy,
    plan,
    toggle,
    addSchool,
    removeSchool,
    signedIn: !!userId,
  };
}
