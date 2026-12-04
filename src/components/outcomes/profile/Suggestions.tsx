import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Eye } from "lucide-react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { CardHeading, ProfileCard } from "./parts";

/**
 * "Suggested for you", as LinkedIn shows it at the top of your own profile:
 * private to the student, one next step at a time with a button that does
 * it, and how far along the profile is. Steps are about what is on the
 * profile (a project, some hours), never about how good any of it is.
 */

export interface Suggestion {
  id: string;
  title: string;
  body: string;
  action: string;
  done: boolean;
  onDo: () => void;
}

const LEVELS = ["Beginner", "Intermediate", "Advanced", "All-star"];

export function Suggestions({ steps }: { steps: Suggestion[] }) {
  const reduced = useReducedMotion();
  const open = steps.filter((s) => !s.done);
  const [at, setAt] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);

  if (!open.length) return null;
  const i = Math.min(at, open.length - 1);
  const step = open[i];
  const done = steps.length - open.length;
  const level = LEVELS[Math.min(LEVELS.length - 1, Math.floor((done / steps.length) * (LEVELS.length - 1)))];

  const go = (d: 1 | -1) => {
    setDir(d);
    setAt((n) => Math.max(0, Math.min(open.length - 1, Math.min(n, open.length - 1) + d)));
  };

  return (
    <ProfileCard className="px-4 py-5 sm:px-6" labelledBy="profile-suggested" delay={0.05}>
      <CardHeading
        id="profile-suggested"
        title="Suggested for you"
        sub={
          <span className="inline-flex items-center gap-1.5">
            <Eye className="h-4 w-4" aria-hidden />
            Private to you
          </span>
        }
      />

      <div className="mt-4 rounded-lg border border-border p-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[14px] font-semibold">{level}</p>
          <p className="text-[13px] tabular-nums text-muted-foreground">
            {done} of {steps.length} done
          </p>
        </div>
        <Progress
          value={(done / steps.length) * 100}
          aria-label="Profile progress"
          className="mt-2 h-2 bg-muted shadow-none [background-image:none] [&>div]:bg-primary [&>div]:shadow-none [&>div]:[background-image:none] [&>div]:duration-700"
        />

        <div className="relative mt-4 overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.div
              key={step.id}
              custom={dir}
              variants={{
                enter: (d: number) => (reduced ? { opacity: 0 } : { opacity: 0, x: d * 40 }),
                center: { opacity: 1, x: 0 },
                exit: (d: number) => (reduced ? { opacity: 0 } : { opacity: 0, x: d * -40 }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ type: "spring", stiffness: 380, damping: 34 }}
            >
              <p className="text-[16px] font-semibold leading-snug">{step.title}</p>
              <p className="mt-1 text-[14px] leading-snug text-muted-foreground">{step.body}</p>
              <Button
                variant="outline"
                onClick={step.onDo}
                className="mt-3 h-8 rounded-full border-foreground/40 px-4 text-[15px] font-semibold text-foreground/80 shadow-none hover:border-foreground/60 hover:bg-muted hover:text-foreground"
              >
                {step.action}
              </Button>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {open.length > 1 && (
        <div className="mt-3 flex items-center justify-end gap-1">
          <span className="mr-1 text-[13px] tabular-nums text-muted-foreground">
            {i + 1} of {open.length}
          </span>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => go(-1)}
            disabled={i === 0}
            aria-label="Previous suggestion"
            className="h-8 w-8 rounded-full text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="!size-5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => go(1)}
            disabled={i === open.length - 1}
            aria-label="Next suggestion"
            className="h-8 w-8 rounded-full text-muted-foreground hover:text-foreground"
          >
            <ChevronRight className="!size-5" />
          </Button>
        </div>
      )}
    </ProfileCard>
  );
}
