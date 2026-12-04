import { useState, type ReactNode, type RefObject } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { useCalm } from "./motion";

/**
 * The college-application sticker kit scattered over the landing page. Every
 * piece is drawn here: an exam booklet, an answer sheet, an application form,
 * an aid form and so on, named in plain text rather than with any testing or
 * application body's own logo, so nothing reads as an endorsement. No
 * universities. The one real mark is the crest of the school that backs
 * Pathforge (BackedBySticker).
 *
 * Each sticker can be picked up and dropped anywhere inside its section. They
 * sit still otherwise: no bobbing, no scroll drift.
 */

/** A sticker that can be dragged around inside `bounds`. */
export function DragSticker({
  children,
  className,
  rotate = 0,
  delay = 0,
  bounds,
  label,
  onTap,
  hoverScale = 1.05,
}: {
  children: ReactNode;
  className?: string;
  rotate?: number;
  delay?: number;
  bounds: RefObject<HTMLElement>;
  /** What it is, for the tooltip. The sticker is decoration, so it is hidden from screen readers. */
  label: string;
  /** Runs on a click that did not move the sticker (a video window opens maximized). */
  onTap?: () => void;
  /** How much it grows under the pointer. */
  hoverScale?: number;
}) {
  const calm = useCalm();
  // 0 at rest where it was placed, 1 while held, 2 once moved (it stays on top).
  const [lift, setLift] = useState(0);
  return (
    <motion.div
      aria-hidden="true"
      title={label}
      className={cn(
        "lp-drag absolute select-none",
        lift === 1 ? "z-[30]" : lift === 2 ? "z-[20]" : "z-[2]",
        className,
      )}
      drag
      dragConstraints={bounds}
      dragElastic={0.08}
      dragMomentum={false}
      onDragStart={() => setLift(1)}
      onDragEnd={() => setLift(2)}
      onTap={onTap}
      initial={{ opacity: 0, scale: calm ? 1 : 0.7, rotate }}
      animate={{ opacity: 1, scale: 1, rotate }}
      whileHover={calm ? undefined : { scale: hoverScale }}
      whileDrag={{ scale: 1.1, rotate: rotate * 0.4 }}
      transition={{
        delay,
        type: "spring",
        stiffness: 260,
        damping: 20,
        opacity: { duration: 0.3, delay },
      }}
    >
      {children}
    </motion.div>
  );
}

const SHADOW = "drop-shadow(0 6px 10px rgba(15,23,42,0.22)) drop-shadow(0 1px 1px rgba(15,23,42,0.18))";

function Svg({ w, h, children, className }: { w: number; h: number; children: ReactNode; className?: string }) {
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className={cn("block h-auto max-w-none", className)} style={{ filter: SHADOW }}>
      {children}
    </svg>
  );
}

/** A blue exam booklet with a paper label. */
export function BluebookSticker({ className }: { className?: string }) {
  return (
    <Svg w={96} h={118} className={className}>
      <rect x="4" y="4" width="88" height="110" rx="7" fill="#1f5fd6" />
      <rect x="4" y="4" width="13" height="110" rx="6" fill="#174cb0" />
      <rect x="17" y="4" width="2" height="110" fill="#6f9cf0" opacity="0.6" />
      <rect x="28" y="30" width="54" height="34" rx="3" fill="#fff" />
      <text x="55" y="46" textAnchor="middle" fontFamily="ui-sans-serif, system-ui" fontWeight="700" fontSize="11" fill="#1f5fd6">bluebook</text>
      <rect x="35" y="52" width="40" height="2" rx="1" fill="#c9d6ee" />
      <rect x="35" y="57" width="28" height="2" rx="1" fill="#c9d6ee" />
      <rect x="28" y="88" width="54" height="3" rx="1.5" fill="#fff" opacity="0.35" />
      <rect x="28" y="95" width="38" height="3" rx="1.5" fill="#fff" opacity="0.35" />
    </Svg>
  );
}

/** A bubble answer sheet headed SAT, a few bubbles filled in. */
export function AnswerSheetSticker({ className }: { className?: string }) {
  const filled = new Set(["0-1", "1-3", "2-0", "3-2", "4-1", "5-3"]);
  return (
    <Svg w={104} h={128} className={className}>
      <rect x="4" y="4" width="96" height="120" rx="5" fill="#fffaf2" />
      <rect x="4" y="4" width="96" height="22" rx="5" fill="#f5c9b8" />
      <rect x="4" y="18" width="96" height="8" fill="#f5c9b8" />
      <text x="14" y="20" fontFamily="ui-sans-serif, system-ui" fontWeight="800" fontSize="12" fill="#7a2e17">SAT</text>
      <text x="92" y="19" textAnchor="end" fontFamily="ui-monospace, monospace" fontSize="7" fill="#7a2e17">section 2</text>
      {Array.from({ length: 6 }).map((_, r) => (
        <g key={r}>
          <text x="13" y={42 + r * 14} fontFamily="ui-monospace, monospace" fontSize="7" fill="#b07a66">{r + 1}</text>
          {Array.from({ length: 4 }).map((__, c) => (
            <circle
              key={c}
              cx={30 + c * 17}
              cy={39.5 + r * 14}
              r="4.4"
              fill={filled.has(`${r}-${c}`) ? "#2b2b2b" : "none"}
              stroke="#d59a85"
              strokeWidth="1"
            />
          ))}
        </g>
      ))}
    </Svg>
  );
}

/** An application form with ticked sections. */
export function CommonAppSticker({ className }: { className?: string }) {
  return (
    <Svg w={118} h={92} className={className}>
      <rect x="4" y="4" width="110" height="84" rx="8" fill="#fff" />
      <rect x="4" y="4" width="110" height="22" rx="8" fill="#0b84ff" />
      <rect x="4" y="18" width="110" height="8" fill="#0b84ff" />
      <text x="13" y="19.5" fontFamily="ui-sans-serif, system-ui" fontWeight="700" fontSize="10.5" fill="#fff">common app</text>
      {["profile", "activities", "writing"].map((t, i) => (
        <g key={t}>
          <rect x="13" y={34 + i * 16} width="10" height="10" rx="3" fill="#34c759" />
          <path d={`M15.5 ${39 + i * 16}l2.2 2.2 3.8-4.4`} fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          <text x="29" y={42 + i * 16} fontFamily="ui-sans-serif, system-ui" fontSize="8.5" fill="#3a3a3c">{t}</text>
          <rect x="74" y={37 + i * 16} width="30" height="4" rx="2" fill="#e5e7eb" />
        </g>
      ))}
    </Svg>
  );
}

/** A yellow number-two pencil. */
export function PencilSticker({ className }: { className?: string }) {
  return (
    <Svg w={150} h={30} className={className}>
      <rect x="22" y="6" width="104" height="18" fill="#ffc83d" />
      <rect x="22" y="6" width="104" height="6" fill="#ffd970" />
      <rect x="22" y="18" width="104" height="6" fill="#f0b21f" />
      <rect x="6" y="6" width="16" height="18" rx="3" fill="#ff8fa3" />
      <rect x="18" y="5" width="8" height="20" fill="#c0c4cc" />
      <path d="M126 6l20 9-20 9z" fill="#f3d3a6" />
      <path d="M139 12l7 3-7 3z" fill="#2b2b2b" />
      <text x="40" y="18.5" fontFamily="ui-sans-serif, system-ui" fontWeight="700" fontSize="8" fill="#8a5a00">No. 2 HB</text>
    </Svg>
  );
}

/** A score report: AP, a big 5. */
export function ScoreSticker({ className }: { className?: string }) {
  return (
    <Svg w={86} h={96} className={className}>
      <rect x="4" y="4" width="78" height="88" rx="9" fill="#fff" />
      <text x="14" y="22" fontFamily="ui-sans-serif, system-ui" fontWeight="800" fontSize="10" fill="#6e6e73">AP score</text>
      <text x="43" y="70" textAnchor="middle" fontFamily="ui-sans-serif, system-ui" fontWeight="800" fontSize="44" fill="#0b84ff">5</text>
      <rect x="14" y="80" width="58" height="4" rx="2" fill="#e8f1ff" />
      <rect x="14" y="80" width="58" height="4" rx="2" fill="#0b84ff" opacity="0.85" />
    </Svg>
  );
}

/** An aid form with a dollar field. */
export function AidFormSticker({ className }: { className?: string }) {
  return (
    <Svg w={100} h={112} className={className}>
      <rect x="4" y="4" width="92" height="104" rx="5" fill="#f4fbf5" />
      <rect x="4" y="4" width="92" height="20" rx="5" fill="#2f9e5b" />
      <rect x="4" y="16" width="92" height="8" fill="#2f9e5b" />
      <text x="13" y="18.5" fontFamily="ui-sans-serif, system-ui" fontWeight="800" fontSize="10" fill="#fff">FAFSA</text>
      <rect x="13" y="34" width="60" height="4" rx="2" fill="#cfe7d6" />
      <rect x="13" y="43" width="44" height="4" rx="2" fill="#cfe7d6" />
      <rect x="13" y="56" width="74" height="22" rx="4" fill="#fff" stroke="#9fd3b0" />
      <text x="20" y="71" fontFamily="ui-monospace, monospace" fontWeight="700" fontSize="10" fill="#2f9e5b">$ 12,400</text>
      <rect x="13" y="88" width="30" height="10" rx="5" fill="#2f9e5b" />
      <text x="28" y="95.5" textAnchor="middle" fontFamily="ui-sans-serif, system-ui" fontWeight="700" fontSize="6.5" fill="#fff">submit</text>
    </Svg>
  );
}

/** A diploma scroll with a ribbon, labelled IB. */
export function DiplomaSticker({ className }: { className?: string }) {
  return (
    <Svg w={128} h={64} className={className}>
      <rect x="14" y="12" width="100" height="40" rx="4" fill="#fffdf6" />
      <ellipse cx="14" cy="32" rx="8" ry="20" fill="#f1e6c8" />
      <ellipse cx="114" cy="32" rx="8" ry="20" fill="#f1e6c8" />
      <text x="64" y="30" textAnchor="middle" fontFamily="Georgia, serif" fontStyle="italic" fontSize="11" fill="#5b4a1f">IB diploma</text>
      <rect x="40" y="36" width="48" height="2" rx="1" fill="#e6d9b3" />
      <path d="M58 38h12v20l-6-4-6 4z" fill="#e0453a" />
      <circle cx="64" cy="40" r="7" fill="#e0453a" />
      <circle cx="64" cy="40" r="4" fill="#ff7a6e" />
    </Svg>
  );
}

/** A thick envelope with a heart seal: an admit letter, no school named. */
export function EnvelopeSticker({ className }: { className?: string }) {
  return (
    <Svg w={118} h={80} className={className}>
      <rect x="4" y="6" width="110" height="70" rx="6" fill="#fff" />
      <path d="M4 12l55 34 55-34" fill="none" stroke="#e2e8f0" strokeWidth="2" />
      <path d="M59 50c-6-5-10-8-10-12 0-3 2.4-5 5-5 2 0 3.6 1 5 3 1.4-2 3-3 5-3 2.6 0 5 2 5 5 0 4-4 7-10 12z" fill="#ff3b30" />
      <text x="12" y="70" fontFamily="ui-sans-serif, system-ui" fontWeight="600" fontSize="8" fill="#6e6e73">you're in!</text>
    </Svg>
  );
}

/** A round rubber stamp: early decision. */
export function StampSticker({ className }: { className?: string }) {
  return (
    <Svg w={84} h={84} className={className}>
      <circle cx="42" cy="42" r="36" fill="#fff" />
      <circle cx="42" cy="42" r="33" fill="none" stroke="#e0453a" strokeWidth="3" />
      <circle cx="42" cy="42" r="26" fill="none" stroke="#e0453a" strokeWidth="1.2" strokeDasharray="2 3" />
      <text x="42" y="39" textAnchor="middle" fontFamily="ui-sans-serif, system-ui" fontWeight="800" fontSize="11" fill="#e0453a">EARLY</text>
      <text x="42" y="52" textAnchor="middle" fontFamily="ui-sans-serif, system-ui" fontWeight="800" fontSize="9" fill="#e0453a">DECISION</text>
    </Svg>
  );
}

/** A graphing calculator. */
export function CalculatorSticker({ className }: { className?: string }) {
  return (
    <Svg w={70} h={118} className={className}>
      <rect x="4" y="4" width="62" height="110" rx="10" fill="#3a3f4a" />
      <rect x="11" y="12" width="48" height="30" rx="3" fill="#b9d4a3" />
      <path d="M14 36c6-10 10-16 16-12s10 0 13-8 8-6 13-4" fill="none" stroke="#3b5a2a" strokeWidth="1.4" />
      {Array.from({ length: 5 }).map((_, r) =>
        Array.from({ length: 4 }).map((__, c) => (
          <rect key={`${r}-${c}`} x={11 + c * 12.5} y={50 + r * 12} width="9" height="7" rx="2" fill={r === 0 ? "#0b84ff" : "#6b7280"} />
        )),
      )}
    </Svg>
  );
}

/** A blue folder with a tab label, the way a desktop shows one. */
export function FolderSticker({ label, className }: { label?: string; className?: string }) {
  return (
    <span className={cn("flex flex-col items-center gap-1", className)}>
      <Svg w={60} h={48}>
        <path d="M4 10a4 4 0 0 1 4-4h14l5 5h25a4 4 0 0 1 4 4v3H4z" fill="#5fa8f5" />
        <rect x="4" y="15" width="52" height="29" rx="4" fill="#8cc4fb" />
        <rect x="4" y="15" width="52" height="3" fill="#b7dafd" />
      </Svg>
      {label ? (
        <span className="rounded px-1 text-[0.7rem] font-medium leading-tight text-[#3a3a3c]">{label}</span>
      ) : null}
    </span>
  );
}

/** A yellow sticky note in handwriting. */
export function NoteSticker({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "block w-[8.5rem] bg-[#fff3a3] px-3 pb-4 pt-3 text-[0.95rem] leading-[1.2] text-[#3d3200] shadow-[0_0.6rem_1rem_-0.5rem_rgba(15,23,42,0.35)]",
        className,
      )}
      style={{ fontFamily: "\"Segoe Print\", \"Bradley Hand\", \"Marker Felt\", \"Comic Sans MS\", cursive" }}
    >
      {children}
    </span>
  );
}

/** A plain-text face, the way people leave them in a chat. */
export function FaceSticker({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("block whitespace-nowrap text-[1.35rem] font-medium tracking-[0.02em] text-[#1d1d1f]", className)}>
      {children}
    </span>
  );
}

/**
 * Who backs Pathforge: the school's name, then its crest, on a white card.
 * Compact between 1024px and 1279px, where it has to fit between the two
 * windows beside it.
 */
export function BackedBySticker({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 rounded-[0.75rem] bg-white py-1.5 pl-2.5 pr-2 text-left ring-1 ring-black/[0.06] shadow-[0_0.6rem_1.2rem_-0.6rem_rgba(15,23,42,0.35)] xl:gap-3 xl:rounded-[0.8rem] xl:py-2.5 xl:pl-3.5 xl:pr-3",
        className,
      )}
    >
      <span className="block whitespace-nowrap">
        <span className="block text-[0.52rem] font-semibold uppercase tracking-[0.14em] text-[#86868b] xl:text-[0.6rem]">
          Backed by
        </span>
        <span className="mt-0.5 block text-[0.68rem] font-semibold leading-[1.2] tracking-[-0.01em] text-[#1d1d1f] xl:text-[0.8rem]">
          Indus International
          <br />
          School Pune
        </span>
      </span>
      <img
        src="/assets/landing/logos/indus-crest.png"
        alt=""
        aria-hidden
        draggable={false}
        width={71}
        height={62}
        className="h-[1.85rem] w-auto shrink-0 select-none xl:h-[2.5rem]"
      />
    </span>
  );
}
