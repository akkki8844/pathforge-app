import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUp,
  Copy,
  MessageCircle,
  Mic,
  MoreHorizontal,
  PanelLeft,
  Paperclip,
  RotateCcw,
  Search,
  Share,
  SquarePen,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { EASE, SPRING_POP, useCalm, useMounted, useStill } from "./motion";
import { MarkTile } from "./brand";
import { Caret, LiveDot, TypingDot, WordIn } from "./motionKit";
import "./features.css";

/**
 * Things you can do with Pathforge, as three rows. Each row is the question a
 * student would say out loud (a glossy speech bubble under a voice meter),
 * Pathforge's quick reply, and a window of the Pathforge app answering it in
 * full. The row nearest the middle of the screen is the one that plays: the
 * meter moves, the question types itself in, Pathforge answers "on it", and
 * then the conversation runs in the window. The other rows sit back, faded.
 * Coming back to a row plays it again.
 */

type Band = "reach" | "target" | "likely";

type Card =
  | {
      kind: "quest";
      step: string;
      title: string;
      meta: string;
      progress: number;
    }
  | { kind: "draft"; label: string; lines: string[]; mark: number }
  | { kind: "programme"; img: string; name: string; meta: string }
  | { kind: "odds"; rows: { school: string; band: Band }[] }
  | { kind: "email"; to: string; subject: string; body: string }
  | { kind: "due"; rows: { what: string; when: string }[] }
  | { kind: "question"; tag: string; q: string; options: string[] };

type Msg = { from: "me" | "pf"; text?: string; card?: Card };

const ALL_TABS: { id: string; label: string; chips: string[]; msgs: Msg[] }[] = [
  {
    id: "plan",
    label: "plan my year",
    chips: ["what's quest 15?", "show my journey"],
    msgs: [
      { from: "me", text: "i'm in grade 10. where do i even start?" },
      {
        from: "pf",
        text: "with what you already do. you said robotics and debate.",
      },
      {
        from: "pf",
        card: {
          kind: "quest",
          step: "journey \u00b7 quest 14 of 300",
          title: "log your robotics season",
          meta: "about 20 min \u00b7 2 of 5 steps done",
          progress: 40,
        },
      },
      { from: "me", text: "ok and after that?" },
      {
        from: "pf",
        text: "one quest at a time. the next one is ready when you finish.",
      },
    ],
  },
  {
    id: "essays",
    label: "essay feedback",
    chips: ["check my ending", "is line three too long?"],
    msgs: [
      {
        from: "me",
        card: {
          kind: "draft",
          label: "personal essay \u00b7 draft 3",
          lines: [
            "I have always loved solving problems.",
            "At 2am the servo snapped, and so did my patience.",
          ],
          mark: 1,
        },
      },
      { from: "me", text: "is my opening too generic?" },
      {
        from: "pf",
        text: "line one could be anyone's. line two is only yours.",
      },
      {
        from: "pf",
        text: "lead with the servo. i won't rewrite it, but i'll show you where it drags.",
      },
      { from: "me", text: "that makes sense. thanks." },
    ],
  },
  {
    id: "activities",
    label: "find activities",
    chips: ["more like this", "when do applications open?"],
    msgs: [
      {
        from: "me",
        text: "are there any free summer research programmes?",
      },
      { from: "pf", text: "a few. this one fits your bio and coding mix:" },
      {
        from: "pf",
        card: {
          kind: "programme",
          img: "/assets/landing/stickers/library.webp",
          name: "Research Science Institute",
          meta: "six weeks \u00b7 free to attend \u00b7 very selective",
        },
      },
      { from: "me", text: "add it to my list" },
      {
        from: "pf",
        text: "added. it's on your calendar for when applications open.",
      },
    ],
  },
  {
    id: "odds",
    label: "admission odds",
    chips: ["show me the five", "why is Michigan a target?"],
    msgs: [
      { from: "me", text: "be honest. is my list balanced?" },
      {
        from: "pf",
        card: {
          kind: "odds",
          rows: [
            { school: "Stanford", band: "reach" },
            { school: "Columbia", band: "reach" },
            { school: "Michigan", band: "target" },
            { school: "UC Davis", band: "likely" },
          ],
        },
      },
      { from: "pf", text: "close. two reaches and only one target." },
      { from: "me", text: "so add a target?" },
      {
        from: "pf",
        text: "add two. i've shortlisted five that fit your major.",
      },
    ],
  },
  {
    id: "letters",
    label: "recommenders",
    chips: ["who else should i ask?", "make it shorter"],
    msgs: [
      {
        from: "me",
        text: "how should i ask ms. alvarez for a recommendation?",
      },
      {
        from: "pf",
        text: "in person first, then a short email with everything she needs:",
      },
      {
        from: "pf",
        card: {
          kind: "email",
          to: "ms. alvarez",
          subject: "recommendation letter request",
          body: "Thank you for considering writing a recommendation for me. I've attached my resume and the deadlines, and I'm happy to meet if that would help.",
        },
      },
      { from: "me", text: "thanks. i'll ask her after class tomorrow." },
    ],
  },
  {
    id: "deadlines",
    label: "deadlines",
    chips: ["what about next week?", "add the CSS Profile"],
    msgs: [
      { from: "me", text: "what's due this week?" },
      {
        from: "pf",
        card: {
          kind: "due",
          rows: [
            { what: "personal essay, final read", when: "thu" },
            { what: "scholarship form", when: "fri" },
            { what: "SAT registration", when: "sun" },
          ],
        },
      },
      {
        from: "pf",
        text: "start with the essay. it's the one that can't slip.",
      },
      { from: "me", text: "remind me thursday at 7" },
      { from: "pf", text: "done. thursday, 7 pm." },
    ],
  },
  {
    id: "tests",
    label: "test prep",
    chips: ["next question", "show the quick method"],
    msgs: [
      { from: "me", text: "one SAT math question. timed." },
      {
        from: "pf",
        card: {
          kind: "question",
          tag: "SAT math \u00b7 1:10",
          q: "If 3x + 7 = 25, what is the value of 6x\u00a0\u2212\u00a04?",
          options: ["32", "36", "40", "44"],
        },
      },
      { from: "me", text: "32" },
      { from: "pf", text: "correct, in 41 seconds. the next one is harder." },
    ],
  },
];

/** The three conversations the section walks through, in scroll order. */
const TABS = ["plan", "essays", "odds"].map((id) => ALL_TABS.find((t) => t.id === id)!);

/** What the left column says for each conversation. */
const STEPS: Record<string, { ask: string; title: string; body: string }> = {
  plan: {
    ask: "pathforge, where do i even start?",
    title: "know your next step",
    body: "tell it what you already do. it turns that into one quest at a time on a 300-quest journey, so you always know what's next.",
  },
  essays: {
    ask: "pathforge, is my opening too generic?",
    title: "get honest essay feedback",
    body: "it points at the line that drags and tells you why. it never writes the essay for you, so the voice stays yours.",
  },
  odds: {
    ask: "pathforge, be honest. is my list balanced?",
    title: "see where your list stands",
    body: "reach, target or likely for every school on your list, and a shortlist that fits your major when the balance is off.",
  },
};

/** The Pathforge tool each conversation draws on, shown in the composer. */
const TOOL: Record<string, string> = {
  plan: "journey",
  essays: "essay review",
  activities: "activities",
  odds: "admission odds",
  letters: "recommenders",
  deadlines: "calendar",
  tests: "test prep",
};

/** Pathforge's first, short answer under each question, and its colour. */
const REPLY: Record<string, { text: string; tone: "orange" | "teal" }> = {
  plan: { text: "on it!", tone: "orange" },
  essays: { text: "reading it now", tone: "teal" },
  odds: { text: "checking your list", tone: "orange" },
};

/** Milliseconds between characters while a question is typed into the composer. */
const TYPE_MS = 26;
/** Milliseconds between characters while the spoken question types into its bubble. */
const ASK_MS = 34;

/**
 * Where a row is in its little performance. "idle" is how a row looks before
 * it has played (and on the server): the question in full, no reply yet, the
 * conversation complete in the window. "final" is the same with the reply
 * shown, for visitors who asked for less motion.
 */
type Phase = "idle" | "ask" | "reply" | "chat" | "final";

export function ChatDemo() {
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [active, setActive] = useState(-1);
  const mounted = useMounted();
  const calm = useCalm();

  // The playing row is the one whose middle is nearest the middle of the
  // screen, as long as its middle is on screen at all.
  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const vh = window.innerHeight;
      let best = -1;
      let bestD = Infinity;
      rowRefs.current.forEach((el, i) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const c = (r.top + r.bottom) / 2;
        if (c < 0 || c > vh) return;
        const d = Math.abs(c - vh / 2);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      setActive(best);
    };
    const queue = () => {
      if (!raf) raf = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  /** The app's own chat list scrolls the page to that conversation's row. */
  const go = useCallback(
    (i: number) => {
      const el = rowRefs.current[i];
      if (!el) return;
      const r = el.getBoundingClientRect();
      window.scrollTo({
        top: r.top + window.scrollY + r.height / 2 - window.innerHeight / 2,
        behavior: calm ? "auto" : "smooth",
      });
    },
    [calm],
  );

  return (
    <section
      id="departments"
      aria-labelledby="lp-features-h"
      className="relative scroll-mt-4 py-20 lg:py-28"
    >
      <h2 id="lp-features-h" className="sr-only">
        Things you can do with Pathforge
      </h2>
      <div className="pf-f-rows">
        {TABS.map((t, i) => (
          <FeatureRow
            key={t.id}
            index={i}
            active={active === i}
            dim={mounted && active !== i}
            onGo={go}
            rowRef={(el) => {
              rowRefs.current[i] = el;
            }}
          />
        ))}
      </div>
    </section>
  );
}

function FeatureRow({
  index,
  active,
  dim,
  onGo,
  rowRef,
}: {
  index: number;
  active: boolean;
  dim: boolean;
  onGo: (i: number) => void;
  rowRef: (el: HTMLDivElement | null) => void;
}) {
  const calm = useCalm();
  const still = useStill();
  const listRef = useRef<HTMLDivElement>(null);

  const tab = TABS[index];
  const step = STEPS[tab.id];
  const reply = REPLY[tab.id];
  const msgs = tab.msgs;
  const askLen = step.ask.length;

  // The server renders every row complete, so the prerendered page carries
  // all three conversations as text. A row clears and plays when it becomes
  // the active one.
  const [phase, setPhase] = useState<Phase>("idle");
  const [typed, setTyped] = useState(askLen);
  const [shown, setShown] = useState(msgs.length);
  const [typing, setTyping] = useState(false);
  // True while the student's next question is being typed into the composer.
  // The Composer does the typing itself and reports back when it sends, so
  // the rest of the window does not re-render for every character.
  const [composing, setComposing] = useState(false);

  const restart = useCallback(() => {
    setPhase("ask");
    setTyped(0);
    setShown(0);
    setTyping(false);
    setComposing(false);
  }, []);

  // Play from the top each time the row becomes the active one. With less
  // motion asked for, show everything at once instead.
  useEffect(() => {
    if (still) {
      setPhase("final");
      setTyped(askLen);
      setShown(msgs.length);
      setTyping(false);
      setComposing(false);
      return;
    }
    if (active) restart();
  }, [active, still, askLen, msgs.length, restart]);

  // The spoken question types into its bubble, then Pathforge says "on it",
  // then the window takes over.
  useEffect(() => {
    if (!active || still) return;
    let id: number;
    if (phase === "ask") {
      id =
        typed < askLen
          ? window.setTimeout(() => setTyped((n) => n + 1), typed === 0 ? 380 : ASK_MS)
          : window.setTimeout(() => setPhase("reply"), 360);
    } else if (phase === "reply") {
      id = window.setTimeout(() => setPhase("chat"), 950);
    } else {
      return;
    }
    return () => window.clearTimeout(id);
  }, [phase, typed, askLen, active, still]);

  const done = shown >= msgs.length;
  const upcoming = done ? undefined : msgs[shown];
  const pending =
    composing && upcoming?.from === "me" && upcoming.text ? upcoming.text : "";
  const playing = active && phase === "chat" && !still;

  const sent = useCallback(() => {
    setComposing(false);
    setShown((s) => s + 1);
  }, []);

  // Playback in the window. A question from the student is typed into the
  // composer a character at a time and sent; an attachment simply arrives.
  // Pathforge thinks for a moment before each answer.
  useEffect(() => {
    if (!playing || done) return;
    let id: number;
    const next = msgs[shown];
    if (next.from === "pf") {
      if (!typing) id = window.setTimeout(() => setTyping(true), 420);
      else
        id = window.setTimeout(
          () => {
            setTyping(false);
            setShown((s) => s + 1);
          },
          next.card ? 1350 : 1050,
        );
    } else if (next.text) {
      // The Composer takes over once typing starts and calls `sent`.
      if (composing) return;
      id = window.setTimeout(() => setComposing(true), shown === 0 ? 300 : 750);
    } else {
      id = window.setTimeout(() => setShown((s) => s + 1), shown === 0 ? 300 : 1150);
    }
    return () => window.clearTimeout(id);
  }, [playing, done, msgs, shown, typing, composing]);

  // Keep the newest message in view inside the window.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({
      top: shown === 0 ? 0 : el.scrollHeight,
      behavior: calm || shown === 0 ? "auto" : "smooth",
    });
  }, [shown, typing, done, calm]);

  const pick = useCallback(
    (i: number) => {
      if (i !== index) onGo(i);
      else if (!still) restart();
    },
    [index, onGo, restart, still],
  );

  const visible = msgs.slice(0, shown);
  const last = visible[visible.length - 1];
  const lastMe = !!last && last.from === "me" && !typing;
  const lastPf = !!last && last.from === "pf";
  // The thinking row starts a new run of Pathforge messages unless the
  // message above it is already one of them.
  const thinkFirst = !lastPf;

  const right = index % 2 === 1;
  const replyOn = phase === "reply" || phase === "chat" || phase === "final";
  const waveLive = active && !still && (phase !== "chat" || !done);

  return (
    <div
      ref={rowRef}
      className={cn(
        "pf-f-row",
        right && "is-right",
        dim && "is-dim",
        (calm || still) && "is-calm",
      )}
    >
      {/* The question as the student says it, Pathforge's first word back,
          and what the row is about. */}
      <div className="pf-f-col">
        <div className="pf-f-wavebox">
          <Wave on={active} live={waveLive} />
        </div>
        <div className="pf-f-mid">
          <div className="pf-f-convo">
            <Pill
              tone="blue"
              tail="right"
              typing={active && phase === "ask"}
            >
              {phase === "ask" ? step.ask.slice(0, typed) : step.ask}
            </Pill>
            <div aria-hidden="true" className={cn("pf-f-reply", replyOn && "is-on")}>
              <span className="pf-f-reply-mark">
                <MarkTile className="size-[1.6rem]" rounded="rounded-full" />
              </span>
              <span className="pf-f-reply-pill">
                <Pill tone={reply.tone} tail="left">
                  {reply.text}
                </Pill>
              </span>
            </div>
          </div>
        </div>
        <div className="pf-f-copy">
          <h3 className="pf-f-h">{step.title}</h3>
          <p className="pf-f-d">{step.body}</p>
        </div>
      </div>

      {/* The Pathforge window playing the whole conversation. */}
      <div
        role="region"
        aria-label={`Example conversation: ${tab.label}`}
        className="pf-f-win"
      >
        <p className="sr-only">An example conversation with Pathforge.</p>
        <div className="pf-f-desk">
          <div className="pf-f-fig">
            <div aria-hidden="true" className="pf-f-bar">
              <span className="pf-f-dots">
                <span className="bg-[#ff5f57]" />
                <span className="bg-[#febc2e]" />
                <span className="bg-[#28c840]" />
              </span>
              <span className="pf-f-title">
                {`Pathforge \u2014 ${TOOL[tab.id]}`}
              </span>
            </div>
            <div className="pf-f-canvas">
              <Sidebar tab={index} live={playing && !done} onPick={pick} />

              <div className="flex min-w-0 flex-1 flex-col bg-white">
                {/* Title bar: who you are talking to, reading from the
                    left as a desktop chat app does. */}
                <div
                  aria-hidden="true"
                  className="flex h-[3.1em] shrink-0 items-center gap-[0.65em] border-b border-black/[0.07] px-[1em]"
                >
                  <span className="relative shrink-0">
                    <MarkTile className="size-[1.85em]" rounded="rounded-full" />
                    <span className="absolute -bottom-[0.04em] -right-[0.04em] size-[0.62em] rounded-full bg-[#34c759] ring-[0.14em] ring-white" />
                  </span>
                  <span className="min-w-0 leading-[1.2]">
                    <span className="block text-[0.9em] font-semibold">Pathforge</span>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={typing ? "thinking" : "online"}
                        className={cn(
                          "block truncate text-[0.72em]",
                          typing ? "text-[#0b84ff]" : "text-[#8e8e93]",
                        )}
                        initial={{ opacity: 0, y: calm ? "0em" : "0.35em" }}
                        animate={{ opacity: 1, y: "0em" }}
                        exit={{ opacity: 0, y: calm ? "0em" : "-0.35em" }}
                        transition={{ duration: 0.18, ease: EASE }}
                      >
                        {typing ? "thinking" : "AI college guide \u00b7 online"}
                      </motion.span>
                    </AnimatePresence>
                  </span>
                  <span className="ml-auto flex shrink-0 items-center gap-[0.85em] text-[#6e6e73]">
                    <Share className="size-[1.05em]" strokeWidth={1.9} />
                    <MoreHorizontal className="size-[1.15em]" strokeWidth={1.9} />
                  </span>
                </div>

                {/* Messages */}
                <div
                  ref={listRef}
                  className="relative min-h-0 flex-1 overflow-hidden px-[1.1em] pb-[0.6em] pt-[0.8em]"
                >
                  <ol className="mx-auto flex max-w-[33em] flex-col" aria-live="off">
                    <li
                      aria-hidden="true"
                      className="mb-[0.85em] self-center rounded-full bg-[#f2f3f6] px-[0.75em] py-[0.18em] text-[0.64em] font-medium text-[#8e8e93]"
                    >
                      today 9:41
                    </li>
                    {visible.map((m, i) => {
                      const prev = visible[i - 1];
                      const next = visible[i + 1];
                      const gap = !prev
                        ? ""
                        : prev.from === m.from
                          ? "mt-[0.3em]"
                          : "mt-[0.85em]";
                      return (
                        <Bubble
                          key={i}
                          msg={m}
                          first={!prev || prev.from !== m.from}
                          tail={!next || next.from !== m.from}
                          calm={calm}
                          className={gap}
                        />
                      );
                    })}
                    {typing && (
                      <motion.li
                        key="thinking"
                        aria-hidden="true"
                        className={cn(
                          "flex items-start gap-[0.55em]",
                          visible.length ? (thinkFirst ? "mt-[0.85em]" : "mt-[0.3em]") : "",
                        )}
                        initial={{ opacity: 0, y: calm ? 0 : 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3, ease: EASE }}
                      >
                        <Avatar show={thinkFirst} />
                        <span
                          className={cn(
                            "lp-b lp-b-ai flex items-center gap-[0.5em] !py-[0.55em]",
                            thinkFirst && "lp-b-ai-first",
                          )}
                        >
                          <span className="flex items-center gap-[0.22em]">
                            {[0, 1, 2].map((d) => (
                              <TypingDot
                                key={d}
                                index={d}
                                className="size-[0.45em] rounded-full bg-[#0b84ff]"
                              />
                            ))}
                          </span>
                          <span className="text-[0.78em] text-[#8e8e93]">thinking</span>
                        </span>
                      </motion.li>
                    )}
                    {done && lastPf ? (
                      <motion.li
                        aria-hidden="true"
                        className="mt-[0.3em] flex items-center gap-[0.15em] pl-[2.3em] text-[#8e8e93]"
                        initial={{ opacity: 0, y: calm ? 0 : -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4, delay: 0.55, ease: EASE }}
                      >
                        {[Copy, ThumbsUp, ThumbsDown, RotateCcw].map((Icon, k) => (
                          <span
                            key={k}
                            className="grid size-[1.6em] place-items-center rounded-[0.45em]"
                          >
                            <Icon className="size-[0.92em]" strokeWidth={2} />
                          </span>
                        ))}
                      </motion.li>
                    ) : null}
                    {lastMe && done ? (
                      <li
                        aria-hidden="true"
                        className="mr-[0.3em] mt-[0.3em] self-end text-[0.66em] font-medium text-[#8e8e93]"
                      >
                        Delivered
                      </li>
                    ) : null}
                  </ol>
                </div>

                {/* Suggested follow-ups, once a conversation has played. */}
                <div
                  aria-hidden="true"
                  className="hidden h-[2.3em] shrink-0 items-end justify-center gap-[0.4em] px-[1.1em] @[40rem]/mac:flex"
                >
                  <AnimatePresence>
                    {done &&
                      tab.chips.map((c, k) => (
                        <motion.span
                          key={c}
                          className="inline-flex items-center gap-[0.35em] whitespace-nowrap rounded-full border border-black/[0.08] bg-white px-[0.75em] py-[0.3em] text-[0.74em] font-medium text-[#3a3a3c] shadow-[0_0.2em_0.6em_-0.35em_rgba(15,30,60,0.35)]"
                          initial={{ opacity: 0, y: calm ? 0 : 8, scale: calm ? 1 : 0.94 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, transition: { duration: 0.15 } }}
                          transition={{
                            ...SPRING_POP,
                            delay: 0.75 + k * 0.08,
                            opacity: { duration: 0.3, delay: 0.75 + k * 0.08 },
                          }}
                        >
                          {c}
                        </motion.span>
                      ))}
                  </AnimatePresence>
                </div>

                <Composer
                  text={pending}
                  run={playing}
                  onSent={sent}
                  tool={TOOL[tab.id]}
                  calm={calm}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The outline of a speech bubble `w` by `h` pixels with a hooked tail off
 * the bottom corner, drawn half a pixel in so the 1px stroke stays crisp.
 * The left-hand tail is the same shape mirrored.
 */
function bubblePath(w: number, h: number, tail: "left" | "right"): string {
  const r = Math.min(26, h / 2);
  const i = 0.5;
  const R = w - i;
  const B = h - i;
  const x = (v: number) => (tail === "right" ? v : w - v).toFixed(2);
  const sweep = tail === "right" ? 1 : 0;
  const pts = [
    `M${x(i + r)},${i}`,
    `H${x(R - r)}`,
    `A${r},${r} 0 0 ${sweep} ${x(R)},${i + r}`,
    `V${B - 14}`,
    `C${x(R)},${B - 4} ${x(R + 1.5)},${B + 3} ${x(R + 6)},${B + 7}`,
    `C${x(R + 1)},${B + 7.6} ${x(R - 7)},${B + 5.5} ${x(R - 14)},${B}`,
    `H${x(i + r)}`,
    `A${r},${r} 0 0 ${sweep} ${x(i)},${B - r}`,
    `V${i + r}`,
    `A${r},${r} 0 0 ${sweep} ${x(i + r)},${i}`,
    "Z",
  ];
  return pts.join(" ");
}

/**
 * A glossy speech bubble. Once it has been measured in the browser it is
 * drawn as one SVG outline, body and tail together; before that (and on the
 * server) it is a plain rounded box with the same colours.
 */
function Pill({
  tone,
  tail,
  typing,
  children,
}: {
  tone: "blue" | "orange" | "teal";
  tail: "left" | "right";
  typing?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const gid = useId().replace(/:/g, "");
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const read = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <span
      ref={ref}
      className={cn(
        "pf-f-pill",
        tone !== "blue" && `is-${tone}`,
        size && "is-drawn",
        typing && "is-typing",
      )}
    >
      {size ? (
        <svg
          aria-hidden="true"
          className="pf-f-shape"
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
        >
          <defs>
            <linearGradient id={`${gid}f`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="pf-f-s1" />
              <stop offset="0.42" className="pf-f-s2" />
              <stop offset="1" className="pf-f-s3" />
            </linearGradient>
          </defs>
          <path
            d={bubblePath(size.w, size.h, tail)}
            fill={`url(#${gid}f)`}
            className="pf-f-line"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}
      <span aria-hidden="true" className="pf-f-pill-gl" />
      <span className="pf-f-pill-t">{children}</span>
    </span>
  );
}

/** Per-bar resting height, swing period and delay of the voice meter. */
const BARS = [
  [12, 0.62, 0],
  [20, 0.5, 0.12],
  [16, 0.7, 0.05],
  [26, 0.46, 0.2],
  [10, 0.58, 0.08],
  [22, 0.66, 0.16],
  [28, 0.52, 0.02],
  [14, 0.6, 0.22],
  [24, 0.48, 0.1],
  [9, 0.64, 0.18],
  [18, 0.56, 0.04],
  [12, 0.7, 0.14],
] as const;

/**
 * The voice meter above the question: black and moving while the row plays,
 * grey and still otherwise.
 */
function Wave({ on, live }: { on: boolean; live: boolean }) {
  return (
    <span aria-hidden="true" className={cn("pf-f-wave", on && "is-on", live && "is-live")}>
      {BARS.map(([h, d, dl], i) => (
        <i
          key={i}
          style={
            {
              "--h": `${h}px`,
              "--d": `${d}s`,
              "--dl": `${-dl}s`,
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}

/**
 * The app's chat list, wide windows only. It lists the three conversations;
 * clicking another one scrolls the page to its row, clicking this one plays
 * it again. Keyboards and screen readers read the rows themselves.
 */
function Sidebar({
  tab,
  live,
  onPick,
}: {
  tab: number;
  live: boolean;
  onPick: (i: number) => void;
}) {
  return (
    <div
      aria-hidden="true"
      className="hidden w-[13.5em] shrink-0 flex-col border-r border-black/[0.06] bg-[#f6f7f9] @[40rem]/mac:flex"
    >
      <div className="flex h-[3.1em] shrink-0 items-center justify-end px-[1em]">
        <PanelLeft className="size-[1.05em] text-[#8e8e93]" strokeWidth={1.8} />
      </div>
      <div className="space-y-[0.2em] px-[0.6em]">
        <span className="flex items-center gap-[0.55em] rounded-[0.65em] bg-white px-[0.65em] py-[0.45em] text-[0.8em] font-semibold text-[#1c1c1e] shadow-[0_0_0_1px_rgba(0,0,0,0.05),0_0.2em_0.5em_-0.3em_rgba(15,30,60,0.3)]">
          <SquarePen className="size-[1.1em]" strokeWidth={2} />
          new chat
        </span>
        <span className="flex items-center gap-[0.55em] px-[0.65em] py-[0.4em] text-[0.8em] text-[#8e8e93]">
          <Search className="size-[1.05em]" strokeWidth={2} />
          search chats
        </span>
      </div>
      <p className="mt-[0.7em] px-[1.3em] text-[0.62em] font-semibold uppercase tracking-[0.08em] text-[#a1a1a6]">
        today
      </p>
      <ul className="mt-[0.3em] space-y-[0.08em] px-[0.6em]">
        {TABS.map((t, i) => {
          const on = i === tab;
          return (
            <li
              key={t.id}
              onClick={() => onPick(i)}
              className={cn(
                "relative flex cursor-pointer items-center gap-[0.55em] rounded-[0.6em] px-[0.65em] py-[0.38em] text-[0.8em] transition-colors duration-200",
                on
                  ? "bg-white font-semibold text-[#1c1c1e] shadow-[0_0_0_1px_rgba(0,0,0,0.05),0_0.2em_0.5em_-0.3em_rgba(15,30,60,0.3)]"
                  : "text-[#5a5a5f] hover:bg-black/[0.035]",
              )}
            >
              <MessageCircle
                className={cn(
                  "relative size-[1.05em] shrink-0",
                  on ? "text-[#0b84ff]" : "text-[#a1a1a6]",
                )}
                strokeWidth={2}
              />
              <span className="relative min-w-0 flex-1 truncate">{t.label}</span>
              {on && live && (
                <LiveDot className="relative size-[0.42em] shrink-0 rounded-full bg-[#0b84ff]" />
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-auto p-[0.6em]">
        <div className="flex items-center gap-[0.6em] rounded-[0.8em] bg-white px-[0.6em] py-[0.5em] shadow-[0_0_0_1px_rgba(0,0,0,0.05)]">
          <span
            aria-hidden="true"
            className="grid size-[1.9em] shrink-0 place-items-center rounded-full bg-[#030003] text-[0.8em] font-semibold text-white"
          >
            Y
          </span>
          <span className="min-w-0 flex-1 leading-[1.25]">
            <span className="block truncate text-[0.76em] font-semibold text-[#1c1c1e]">
              you {"\u00b7"} grade 10
            </span>
            <span className="mt-[0.2em] flex items-center gap-[0.2em]">
              {[0, 1, 2].map((k) => (
                <span key={k} className="h-[0.28em] w-[0.85em] rounded-full bg-[#34c759]" />
              ))}
              <span className="ml-[0.3em] truncate text-[0.64em] text-[#8e8e93]">
                3 credits today
              </span>
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}

/** Pathforge's round avatar beside the first of its messages in a run. */
function Avatar({ show }: { show: boolean }) {
  if (!show) return <span className="w-[1.75em] shrink-0" />;
  return (
    <MarkTile className="mt-[0.05em] size-[1.75em]" rounded="rounded-full" />
  );
}

/** An answer arriving word by word, the way a model streams it. */
function Stream({ text, calm }: { text: string; calm: boolean }) {
  if (calm) return <>{text}</>;
  const words = text.split(" ");
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={i}>
          <WordIn delay={0.06 + i * 0.035}>{w}</WordIn>
          {i < words.length - 1 ? " " : null}
        </Fragment>
      ))}
    </>
  );
}

const Bubble = memo(function Bubble({
  msg,
  first,
  tail,
  calm,
  className,
}: {
  msg: Msg;
  first: boolean;
  tail: boolean;
  calm: boolean;
  className?: string;
}) {
  const me = msg.from === "me";
  const arrive = {
    initial: { opacity: 0, y: calm ? 0 : 12, scale: calm ? 1 : 0.92 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { ...SPRING_POP, opacity: { duration: 0.25 } },
  };
  const who = (
    <span className="sr-only">{me ? "Student: " : "Pathforge: "}</span>
  );

  if (me) {
    return (
      <motion.li
        className={cn(
          msg.card
            ? "w-[min(80%,23em)] self-end"
            : cn("lp-b lp-b-me", tail && "lp-tail"),
          className,
        )}
        style={{ transformOrigin: "100% 100%" }}
        {...arrive}
      >
        {who}
        {msg.card ? <CardView card={msg.card} calm={calm} /> : msg.text}
      </motion.li>
    );
  }
  return (
    <motion.li
      className={cn("flex items-start gap-[0.55em]", className)}
      style={{ transformOrigin: "0% 0%" }}
      {...arrive}
    >
      {who}
      <Avatar show={first} />
      {msg.card ? (
        <div className="w-[min(80%,23em)] min-w-0">
          <CardView card={msg.card} calm={calm} />
        </div>
      ) : (
        <div className={cn("lp-b lp-b-ai", first && "lp-b-ai-first")}>
          <Stream text={msg.text ?? ""} calm={calm} />
        </div>
      )}
    </motion.li>
  );
});

/**
 * The message box. Given a question (`text`) it types it in a character at a
 * time while `run` holds, lights up and presses the send button, then calls
 * `onSent`. The count lives here, so only the box re-renders as it types.
 * On wide windows it is a two-row box with its tools underneath.
 */
function Composer({
  text,
  run,
  onSent,
  tool,
  calm,
}: {
  text: string;
  run: boolean;
  onSent: () => void;
  tool: string;
  calm: boolean;
}) {
  const lineRef = useRef<HTMLSpanElement>(null);
  // How much of `text` has been typed. Kept with the text it belongs to, so
  // a new question starts from nothing in the same render.
  const [progress, setProgress] = useState({ text: "", n: 0 });
  const typed = progress.text === text ? progress.n : 0;
  const active = text !== "" && typed > 0;
  const sending = active && typed >= text.length;

  // Forget the last question once it has been sent, so replaying the same
  // conversation types it again from the start.
  useEffect(() => {
    if (!text) setProgress({ text: "", n: 0 });
  }, [text]);

  useEffect(() => {
    if (!text || !run) return;
    const id =
      typed < text.length
        ? window.setTimeout(
            () => setProgress({ text, n: typed + 1 }),
            typed === 0 ? 0 : TYPE_MS,
          )
        : window.setTimeout(onSent, 420);
    return () => window.clearTimeout(id);
  }, [text, run, typed, onSent]);

  // A long question scrolls the line so the newest characters stay in view.
  useEffect(() => {
    const el = lineRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [typed]);

  const send = (
    <motion.span
      className={cn(
        "grid size-[1.9em] shrink-0 place-items-center rounded-full text-white transition-colors duration-200",
        active ? "bg-[#030003]" : "bg-[#d1d1d6]",
      )}
      animate={sending && !calm ? { scale: [1, 0.84, 1.08, 1] } : { scale: 1 }}
      transition={{ duration: 0.42, ease: EASE }}
    >
      <ArrowUp className="size-[1.05em]" strokeWidth={2.6} />
    </motion.span>
  );

  return (
    <div aria-hidden="true" className="shrink-0 px-[1.1em] pb-[0.8em] pt-[0.45em]">
      <div className="mx-auto max-w-[33em]">
        <div
          className={cn(
            "flex items-center gap-[0.5em] rounded-[1.1em] border bg-white py-[0.4em] pl-[0.85em] pr-[0.4em] transition-[border-color,box-shadow] duration-300 @[40rem]/mac:block @[40rem]/mac:px-[0.8em] @[40rem]/mac:pb-[0.5em] @[40rem]/mac:pt-[0.6em]",
            active
              ? "border-[#0b84ff]/40 shadow-[0_0_0_0.22em_rgba(11,132,255,0.12),0_0.4em_1.2em_-0.7em_rgba(15,30,60,0.35)]"
              : "border-black/[0.1] shadow-[0_0.4em_1.2em_-0.8em_rgba(15,30,60,0.3)]",
          )}
        >
          <span
            ref={lineRef}
            className="flex min-h-[1.4em] min-w-0 flex-1 items-center overflow-hidden whitespace-nowrap"
          >
            {active ? (
              <>
                <span className="text-[#1c1c1e]">{text.slice(0, typed)}</span>
                <Caret className="ml-[0.06em] inline-block h-[1.15em] w-[0.09em] shrink-0 rounded-full bg-[#0b84ff]" />
              </>
            ) : (
              <span className="text-[#a1a1a6]">ask Pathforge anything</span>
            )}
          </span>
          <span className="hidden items-center gap-[0.4em] @[40rem]/mac:mt-[0.5em] @[40rem]/mac:flex">
            <span className="grid size-[1.9em] place-items-center rounded-full bg-[#f2f2f4] text-[#3a3a3c]">
              <Paperclip className="size-[1em]" strokeWidth={2} />
            </span>
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={tool}
                className="inline-flex items-center gap-[0.35em] rounded-full bg-[#eaf3ff] px-[0.7em] py-[0.3em] text-[0.74em] font-semibold text-[#0b6fd6]"
                initial={{ opacity: 0, y: calm ? "0em" : "0.4em" }}
                animate={{ opacity: 1, y: "0em" }}
                exit={{ opacity: 0, y: calm ? "0em" : "-0.4em" }}
                transition={{ duration: 0.2, ease: EASE }}
              >
                {tool}
              </motion.span>
            </AnimatePresence>
            <span className="ml-auto grid size-[1.9em] place-items-center text-[#6e6e73]">
              <Mic className="size-[1em]" strokeWidth={2} />
            </span>
            {send}
          </span>
          <span className="@[40rem]/mac:hidden">{send}</span>
        </div>
        <p className="mt-[0.45em] hidden text-center text-[0.6em] text-[#a1a1a6] @[40rem]/mac:block">
          Pathforge can make mistakes. check important dates.
        </p>
      </div>
    </div>
  );
}

const BAND: Record<Band, string> = {
  reach: "bg-[#ffe5e2] text-[#b4321f]",
  target: "bg-[#fff0d4] text-[#965400]",
  likely: "bg-[#dcf5e3] text-[#1b6f37]",
};

function CardView({ card, calm }: { card: Card; calm: boolean }) {
  const shell =
    "overflow-hidden rounded-[1.05em] border border-black/[0.06] bg-[#f4f5f7]";
  const kicker =
    "text-[0.7em] font-semibold uppercase tracking-[0.06em] text-[#8e8e93]";
  // Rows inside a card slide in one after another once the card has landed.
  const row = (k: number) => ({
    initial: { opacity: 0, x: calm ? 0 : -8 },
    animate: { opacity: 1, x: 0 },
    transition: { duration: 0.45, delay: 0.22 + k * 0.09, ease: EASE },
  });

  switch (card.kind) {
    case "quest":
      return (
        <div className={cn(shell, "p-[0.8em]")}>
          <p className={kicker}>{card.step}</p>
          <p className="mt-[0.3em] font-semibold leading-[1.25]">
            {card.title}
          </p>
          <p className="mt-[0.15em] text-[0.82em] text-[#6e6e73]">
            {card.meta}
          </p>
          <div className="mt-[0.65em] h-[0.34em] overflow-hidden rounded-full bg-black/[0.08]">
            <motion.div
              className="h-full origin-left rounded-full bg-[#0b84ff]"
              style={{ width: `${card.progress}%` }}
              initial={{ scaleX: calm ? 1 : 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.9, delay: 0.3, ease: EASE }}
            />
          </div>
          <motion.span
            className="mt-[0.7em] inline-flex rounded-full bg-[#030003] px-[0.8em] py-[0.28em] text-[0.74em] font-semibold text-white"
            {...row(3)}
          >
            continue quest
          </motion.span>
        </div>
      );
    case "draft":
      return (
        <div className="rounded-[1.05em] border border-black/[0.08] bg-white p-[0.8em] shadow-[0_2px_8px_-4px_rgba(0,0,0,0.18)]">
          <p className={kicker}>{card.label}</p>
          <div className="mt-[0.45em] space-y-[0.3em] font-[Georgia,serif] text-[0.86em] leading-[1.4] text-[#1c1c1e]">
            {card.lines.map((l, i) => (
              <p key={l} className="relative">
                {i === card.mark && (
                  <motion.span
                    aria-hidden="true"
                    className="absolute inset-y-0 -inset-x-[0.15em] origin-left rounded-[0.2em] bg-[#fff1a8]"
                    initial={{ scaleX: calm ? 1 : 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.6, delay: 0.35, ease: EASE }}
                  />
                )}
                <span className="relative">{l}</span>
              </p>
            ))}
          </div>
        </div>
      );
    case "programme":
      return (
        <div className={shell}>
          <div className="relative h-[6.4em] overflow-hidden">
            <motion.img
              src={card.img}
              alt=""
              width={240}
              height={240}
              loading="lazy"
              decoding="async"
              className="size-full object-cover"
              initial={{ scale: calm ? 1 : 1.14 }}
              animate={{ scale: 1 }}
              transition={{ duration: 1.1, ease: EASE }}
            />
            <motion.span
              className="absolute left-[0.6em] top-[0.6em] rounded-full bg-white/90 px-[0.6em] py-[0.15em] text-[0.68em] font-semibold text-[#1b6f37]"
              {...row(1)}
            >
              free
            </motion.span>
          </div>
          <div className="bg-[#e9e9eb] px-[0.8em] py-[0.6em] text-center">
            <p className="text-[0.9em] font-semibold leading-[1.25]">
              {card.name}
            </p>
            <p className="mt-[0.15em] text-[0.74em] text-[#6e6e73]">
              {card.meta}
            </p>
          </div>
        </div>
      );
    case "odds":
      return (
        <div className={cn(shell, "px-[0.8em] py-[0.55em]")}>
          <p className={cn(kicker, "pb-[0.25em]")}>your list</p>
          <ul>
            {card.rows.map((r, k) => (
              <motion.li
                key={r.school}
                className="flex items-center justify-between border-t border-black/[0.06] py-[0.42em] first:border-t-0"
                {...row(k)}
              >
                <span className="text-[0.9em] font-medium">{r.school}</span>
                <span
                  className={cn(
                    "rounded-full px-[0.6em] py-[0.1em] text-[0.72em] font-semibold",
                    BAND[r.band],
                  )}
                >
                  {r.band}
                </span>
              </motion.li>
            ))}
          </ul>
        </div>
      );
    case "email":
      return (
        <div className={cn(shell, "bg-white p-[0.8em]")}>
          <p className="text-[0.74em] text-[#8e8e93]">
            to <span className="text-[#1c1c1e]">{card.to}</span>
          </p>
          <p className="mt-[0.1em] text-[0.86em] font-semibold leading-[1.25]">
            {card.subject}
          </p>
          <p className="mt-[0.35em] text-[0.8em] leading-[1.4] text-[#3a3a3c]">
            {card.body}
          </p>
          <motion.span
            className="mt-[0.6em] inline-flex items-center gap-[0.3em] rounded-full bg-[#f0f0f2] px-[0.7em] py-[0.25em] text-[0.74em] font-semibold text-[#0b84ff]"
            {...row(2)}
          >
            <Copy className="size-[1em]" strokeWidth={2.2} />
            copy
          </motion.span>
        </div>
      );
    case "due":
      return (
        <div className={cn(shell, "px-[0.8em] py-[0.55em]")}>
          <p className={cn(kicker, "pb-[0.25em]")}>due this week</p>
          <ul>
            {card.rows.map((r, k) => (
              <motion.li
                key={r.what}
                className="flex items-center gap-[0.55em] border-t border-black/[0.06] py-[0.42em] first:border-t-0"
                {...row(k)}
              >
                <span className="size-[0.5em] shrink-0 rounded-full bg-[#ff3b30]" />
                <span className="flex-1 text-[0.86em] font-medium leading-[1.25]">
                  {r.what}
                </span>
                <span className="text-[0.76em] font-semibold text-[#8e8e93]">
                  {r.when}
                </span>
              </motion.li>
            ))}
          </ul>
        </div>
      );
    case "question":
      return (
        <div className={cn(shell, "p-[0.8em]")}>
          <p className={kicker}>{card.tag}</p>
          <p className="mt-[0.35em] text-[0.9em] font-medium leading-[1.35]">
            {card.q}
          </p>
          <div className="mt-[0.6em] grid grid-cols-2 gap-[0.35em]">
            {card.options.map((o, i) => (
              <motion.span
                key={o}
                className="rounded-[0.6em] bg-white px-[0.6em] py-[0.3em] text-[0.82em] font-medium"
                initial={{ opacity: 0, scale: calm ? 1 : 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{
                  ...SPRING_POP,
                  delay: 0.22 + i * 0.07,
                  opacity: { duration: 0.25, delay: 0.22 + i * 0.07 },
                }}
              >
                <span className="mr-[0.35em] text-[#8e8e93]">{"ABCD"[i]}</span>
                {o}
              </motion.span>
            ))}
          </div>
        </div>
      );
  }
}
