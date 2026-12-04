import { useRef } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Heart, Repeat2, UserPlus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { LANDING_REVIEWS, type LandingReview } from "@/data/landingReviews";
import { EASE, useCalm, useMounted } from "./motion";
import { DragSticker, EnvelopeSticker } from "./collegeStickers";
import { NotoSticker } from "./emoji";

/**
 * What students say, as a wall of small windows. A line of type slides past
 * above it, the last row fades into the page, and a bar across the foot
 * invites the next student in.
 */

const BARS = [
  "from-[#cde8cf] to-[#e9f4e9]",
  "from-[#c8def5] to-[#e6f0fb]",
  "from-[#f3cfd3] to-[#fae9eb]",
  "from-[#c3e3e6] to-[#e4f3f4]",
  "from-[#f3dccb] to-[#faeee5]",
  "from-[#efe6bd] to-[#f8f3de]",
  "from-[#ead2ea] to-[#f6ebf6]",
  "from-[#cfeadf] to-[#e8f5ef]",
  "from-[#dfe2c2] to-[#f0f1e1]",
];

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

function ReviewCard({ review, index }: { review: LandingReview; index: number }) {
  const calm = useCalm();
  const ph = !!review.placeholder;
  return (
    <motion.article
      className="overflow-hidden rounded-[0.6rem] border border-black/[0.12] bg-white shadow-[0_0.9rem_1.8rem_-1.2rem_rgba(15,23,42,0.35)]"
      initial={{ opacity: 0, y: calm ? 0 : 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -6% 0px" }}
      transition={{ duration: 0.55, delay: (index % 3) * 0.08, ease: EASE }}
    >
      <div className={cn("flex h-8 items-center justify-between bg-gradient-to-r px-3", BARS[index % BARS.length])}>
        <span aria-hidden="true" className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
        </span>
        <X aria-hidden="true" className="size-3.5 text-black/30" strokeWidth={2} />
      </div>
      <div className="px-4 pb-4 pt-4">
        <div className="flex items-start gap-3">
          {review.avatar ? (
            <img
              src={review.avatar}
              alt=""
              width={40}
              height={40}
              loading="lazy"
              decoding="async"
              className="size-10 shrink-0 rounded-[0.55rem] object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-[0.55rem] text-[0.85rem] font-semibold",
                ph ? "border border-dashed border-black/25 text-black/30" : "bg-[#e8f1ff] text-[#0b5bd3]",
              )}
            >
              {ph ? "?" : initials(review.name)}
            </span>
          )}
          <div className="min-w-0 flex-1 leading-tight">
            <p className={cn("truncate text-[0.95rem]", ph ? "italic text-black/35" : "text-[#111]")}>{review.name}</p>
            {review.handle ? (
              <p className={cn("truncate text-[0.88rem]", ph ? "italic text-black/30" : "text-[#8a8a8e]")}>
                {review.handle}
              </p>
            ) : null}
          </div>
          <span
            aria-hidden="true"
            className="grid h-7 w-11 shrink-0 place-items-center rounded-[0.35rem] border border-[#9cc3f5] bg-gradient-to-b from-white to-[#eef5ff] text-[#3d86e6]"
          >
            <UserPlus className="size-3.5" strokeWidth={2.2} />
          </span>
        </div>
        <p className={cn("mt-4 text-[0.98rem] leading-[1.5]", ph ? "italic text-black/35" : "text-[#222]")}>
          {review.text}
        </p>
        {review.date ? <p className="mt-3 text-[0.78rem] text-[#a1a1a6]">{review.date}</p> : null}
        {review.reposts != null || review.likes != null ? (
          <p className="mt-2 flex items-center gap-3 text-[0.78rem] text-[#a1a1a6]">
            {review.reposts != null ? (
              <span className="inline-flex items-center gap-1">
                <Repeat2 aria-hidden="true" className="size-3.5" /> {review.reposts}
              </span>
            ) : null}
            {review.likes != null ? (
              <span className="inline-flex items-center gap-1">
                <Heart aria-hidden="true" className="size-3.5 fill-current" /> {review.likes}
              </span>
            ) : null}
          </p>
        ) : null}
      </div>
    </motion.article>
  );
}

/** True once src/data/landingReviews.ts holds at least one real review. */
export const HAS_REAL_REVIEWS = LANDING_REVIEWS.some((r) => !r.placeholder);

export function ReviewWall({ workspaceHref }: { workspaceHref: string }) {
  const ref = useRef<HTMLElement>(null);
  const mounted = useMounted();
  const cols = [0, 1, 2].map((c) => LANDING_REVIEWS.map((r, i) => ({ r, i })).filter(({ i }) => i % 3 === c));
  const line = "what students say";

  return (
    <section ref={ref} aria-labelledby="lp-reviews-title" className="relative mt-[6rem] pb-[2rem] lg:mt-[8rem]">
      <div className="flex justify-center">
        <span className="rounded-full border border-black/25 px-3 py-1 text-[0.75rem] font-medium uppercase tracking-[0.04em] text-[#3a3a3c]">
          feedback
        </span>
      </div>

      {/* The headline, repeated and sliding past, sharp in the middle. */}
      <h2 id="lp-reviews-title" className="sr-only">
        {line}
      </h2>
      <div aria-hidden="true" className="lp-marquee relative mt-4">
        <div className="lp-marquee-track">
          {Array.from({ length: 8 }).map((_, i) => (
            <span key={i} className="px-[0.35em] text-[2.6rem] font-medium tracking-[-0.03em] text-[#111] sm:text-[3.6rem]">
              {line}
            </span>
          ))}
        </div>
      </div>

      {mounted && (
        <div className="pointer-events-none absolute inset-0 hidden lg:block [&>*]:pointer-events-auto">
          <DragSticker bounds={ref} label="sticker" className="right-[22%] top-[2.5rem]" rotate={-14} delay={0.3}>
            <span className="lp-holo block rounded-[50%] px-7 py-4 text-[1.5rem] leading-none text-[#1d1d1f]">
              worth it!
            </span>
          </DragSticker>
          <DragSticker bounds={ref} label="fire" className="left-[20%] top-[3rem]" rotate={8} delay={0.4}>
            <NotoSticker code="1f525" size={60} />
          </DragSticker>
          <DragSticker bounds={ref} label="hundred" className="right-[6%] top-[22rem]" rotate={-10} delay={0.5}>
            <NotoSticker code="1f4af" size={56} />
          </DragSticker>
        </div>
      )}

      <div className="relative mx-auto mt-10 max-w-[68rem] px-5 sm:px-6">
        <div className="lp-wall-fade grid max-h-[46rem] grid-cols-1 gap-4 overflow-hidden md:grid-cols-3">
          {cols.map((col, c) => (
            <div key={c} className={cn("flex flex-col gap-4", c === 1 && "md:pt-10", c > 0 && "hidden md:flex")}>
              {col.map(({ r, i }) => (
                <ReviewCard key={i} review={r} index={i} />
              ))}
            </div>
          ))}
        </div>

        <div className="relative z-[2] -mt-10 flex items-center justify-center rounded-[0.6rem] border border-black/[0.1] bg-gradient-to-b from-white to-[#f2f2f4] px-5 py-5 text-center shadow-[0_1rem_2rem_-1.2rem_rgba(15,23,42,0.35)]">
          {mounted && (
            <DragSticker bounds={ref} label="envelope" className="-top-8 left-[10%] hidden sm:block" rotate={-8} delay={0.4}>
              <EnvelopeSticker />
            </DragSticker>
          )}
          <p className="text-[1.05rem] text-[#111] sm:text-[1.25rem]">
            your story could be next.{" "}
            <Link to={workspaceHref} className="text-[#0b84ff] underline underline-offset-4 hover:text-[#0a6ad0]">
              start free
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
