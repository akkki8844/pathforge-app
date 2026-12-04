import { useEffect, useMemo, useRef, useState } from "react";
import { Shuffle } from "lucide-react";
import { useLive } from "./live";
import { Bar, Go, Label, Panel, Quiet, Stat } from "./panels";
import { loadMap, paintPins, paintUS, PAPER_PALETTE, pinsFor } from "./atlas";
import { findCampus } from "./campuses";

/*
 * The upstairs stations: the mirror (interview practice), the globe (the
 * atlas of the student's own list) and the telescope (funding).
 */

/* ----------------------------------------------------------------- mirror */

const QUESTIONS = [
  "Tell me about yourself in a minute.",
  "Why this college, and why now?",
  "What would your teachers say about you?",
  "Tell me about a time you failed, and what changed afterwards.",
  "What do you do when nobody is asking you to do anything?",
  "If you could keep only one of your activities, which would it be?",
  "What do you believe that most people your age don't?",
  "How would a close friend describe you?",
  "Describe a problem you tried to solve that nobody asked you to.",
  "What will you add to our campus in your first year?",
  "What is the most interesting thing you have read lately?",
  "What do you want to study, and what doubt do you have about it?",
  "Tell me about someone who changed how you think.",
  "What is a small thing you are proud of?",
  "What would you do with a free year?",
  "How do you handle disagreement in a team?",
  "What question do you wish I would ask you?",
  "What does your community look like, and what is your part in it?",
  "Which class challenged you most, and why?",
  "What do you hope to be doing in ten years?",
];

const TIPS = [
  "Answer first, then tell the story that proves it.",
  "Keep it under two minutes. Stop when you have made the point.",
  "Name one specific thing: a person, a place, a number.",
];

const ANSWER_SECONDS = 60;

export function MirrorPanel() {
  const [i, setI] = useState(() => Math.floor(Date.now() / 86_400_000) % QUESTIONS.length);
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (left === null) return;
    if (left <= 0) {
      const id = window.setTimeout(() => setLeft(null), 1800);
      return () => window.clearTimeout(id);
    }
    const id = window.setTimeout(() => setLeft(left - 1), 1000);
    return () => window.clearTimeout(id);
  }, [left]);
  const next = () => {
    setI((n) => (n + 1 + Math.floor(Math.random() * (QUESTIONS.length - 2))) % QUESTIONS.length);
    setLeft(null);
  };
  return (
    <Panel id="mirror" meta="Practise out loud">
      <div>
        <Label right={`${(i % QUESTIONS.length) + 1} of ${QUESTIONS.length}`}>A question to answer</Label>
        <p className="zen-display text-[22px] font-semibold leading-[1.25] tracking-[-0.02em] text-[color:var(--zen-ink)]" aria-live="polite">
          {QUESTIONS[i]}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="zen-btn zen-btn-primary"
          onClick={() => setLeft(left === null ? ANSWER_SECONDS : null)}
        >
          {left === null ? "Answer for a minute" : left <= 0 ? "Time" : `${left}s, stop`}
        </button>
        <button type="button" className="zen-btn" onClick={next}>
          <Shuffle aria-hidden />
          Another
        </button>
      </div>
      {left !== null && (
        <div>
          <Bar value={((ANSWER_SECONDS - Math.max(0, left)) / ANSWER_SECONDS) * 100} tall />
        </div>
      )}
      <div>
        <Label>Three habits</Label>
        <ul className="space-y-2 text-[13.5px] leading-[1.5] text-[color:var(--zen-ink)]">
          {TIPS.map((t) => (
            <li key={t} className="flex gap-2.5">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--zen-blue)]" aria-hidden />
              {t}
            </li>
          ))}
        </ul>
      </div>
      <Quiet>Say it to the mirror. When you want a real listener, the simulator asks follow-ups and scores the answer.</Quiet>
    </Panel>
  );
}

/* ------------------------------------------------------------------ atlas */

function AtlasMap({ names }: { names: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const W = 420;
  const H = 250;
  useEffect(() => {
    let live = true;
    const cv = ref.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr;
    cv.height = H * dpr;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = PAPER_PALETTE.ocean as string;
    ctx.fillRect(0, 0, W, H);
    loadMap().then((data) => {
      if (!live) return;
      const proj = paintUS(ctx, W, H, data, PAPER_PALETTE);
      const pins = pinsFor(names).filter((c) => c.lon < -60 && c.lon > -130 && c.lat > 23 && c.lat < 50);
      paintPins(ctx, proj, pins, PAPER_PALETTE, 0.62);
    }, () => undefined);
    return () => {
      live = false;
    };
  }, [names]);
  return (
    <canvas
      ref={ref}
      style={{ width: "100%", aspectRatio: `${W} / ${H}` }}
      className="block rounded-[14px] border border-[color:var(--zen-line)]"
      role="img"
      aria-label="A map of the United States with your colleges pinned"
    />
  );
}

export function AtlasPanel() {
  const { ready, d } = useLive();
  const names = useMemo(() => (d?.colleges ?? []).map((c) => c.name), [d?.colleges]);
  const known = names.filter((n) => findCampus(n));
  const unknown = names.filter((n) => !findCampus(n));
  return (
    <Panel id="globe" meta={names.length ? `${known.length} of ${names.length} pinned` : undefined} wide>
      {!ready ? null : names.length ? (
        <>
          <AtlasMap names={names} />
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
            {known.map((n) => {
              const c = findCampus(n)!;
              return (
                <li key={n} className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-semibold">{n}</span>
                  <span className="shrink-0 text-[12px] text-[color:var(--zen-mute)]">{c.region}</span>
                </li>
              );
            })}
          </ul>
          {unknown.length > 0 && <Quiet>Not on the map yet: {unknown.join(", ")}.</Quiet>}
        </>
      ) : (
        <Quiet>Add a few schools to your list and each one is pinned here, on the table and on the globe.</Quiet>
      )}
      <Quiet>The globe turns on its own. Every pin on it, and on the table map, is one of your schools.</Quiet>
    </Panel>
  );
}

/* ---------------------------------------------------------------- funding */

export function FundingPanel() {
  const { ready, d } = useLive();
  const n = d?.colleges.length ?? 0;
  return (
    <Panel id="telescope" meta="Look ahead" wide>
      <div className="grid grid-cols-2 gap-2">
        <Stat value={ready ? n : "..."} name={n === 1 ? "School to fund" : "Schools to fund"} to="/explore/aid" />
        <Stat value="Forms" name="Each school's aid, in order" to="/explore/aid" />
      </div>
      <Quiet>
        Aid forms have their own deadlines, often earlier than the application's. The financial aid page lists each school's forms in order and
        turns the next one into a task on your planner.
      </Quiet>
      <div className="flex flex-wrap gap-2">
        <Go to="/explore/aid" primary>
          Open Financial Aid
        </Go>
        <Go to="/scholarships">Scholarships</Go>
      </div>
    </Panel>
  );
}
