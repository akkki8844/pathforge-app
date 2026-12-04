import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { COMMON_APP, PROFILE_SECTIONS, type SectionId } from "@/lib/outcomesProfile";
import { KindMark } from "@/components/outcomes/record/KindMark";
import { CardHeading, ProfileCard } from "./parts";

/**
 * The narrow column beside the profile, where LinkedIn keeps the short cards
 * about your own page: how the record fits the Common App's lists, and the
 * sections on this profile with a way to each.
 */

function Slots({ label, have, max }: { label: string; have: number; max: number }) {
  const reduced = useReducedMotion();
  const filled = Math.min(have, max);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[14px] font-semibold">{label}</span>
        <span className="text-[14px] tabular-nums text-muted-foreground">
          <span className="font-semibold text-foreground">{have}</span> of {max}
        </span>
      </div>
      <div className="mt-2 grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${max}, minmax(0, 1fr))` }} aria-hidden>
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className="relative h-1.5 overflow-hidden rounded-full bg-muted">
            {i < filled && (
              <motion.span
                className="absolute inset-0 origin-left rounded-full bg-primary"
                initial={reduced ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.3, delay: 0.15 + i * 0.035, ease: [0.22, 1, 0.36, 1] }}
              />
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

export function CommonAppCard({ activities, honors }: { activities: number; honors: number }) {
  const over = activities > COMMON_APP.activities || honors > COMMON_APP.honors;
  return (
    <ProfileCard labelledBy="rail-commonapp" className="px-4 py-4" delay={0.06}>
      <CardHeading id="rail-commonapp" title="Common App fit" sub="The application lists up to 10 activities and 5 honors." />
      <div className="mt-4 flex flex-col gap-3.5">
        <Slots label="Activities" have={activities} max={COMMON_APP.activities} />
        <Slots label="Honors" have={honors} max={COMMON_APP.honors} />
      </div>
      <p className="mt-3.5 text-[13px] leading-snug text-muted-foreground">
        {over
          ? "More than fits, which is good: you pick your strongest when you apply."
          : "Log everything as it happens. Picking comes later."}
      </p>
    </ProfileCard>
  );
}

export function SectionNav({
  counts,
  onOpen,
}: {
  counts: Record<SectionId, number>;
  onOpen: (id: SectionId) => void;
}) {
  const shown = PROFILE_SECTIONS.filter((s) => counts[s.id] > 0);
  if (!shown.length) return null;
  return (
    <ProfileCard labelledBy="rail-sections" className="px-2 py-3" delay={0.1}>
      <h2 id="rail-sections" className="px-2 pb-1 text-[16px] font-semibold">
        On this profile
      </h2>
      <ul>
        {shown.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onOpen(s.id)}
              className="group flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <KindMark kind={s.kinds[0]} size="sm" />
              <span className="min-w-0 flex-1 truncate text-[14px] font-semibold group-hover:underline">{s.title}</span>
              <span className="text-[13px] tabular-nums text-muted-foreground">{counts[s.id]}</span>
            </button>
          </li>
        ))}
      </ul>
    </ProfileCard>
  );
}
