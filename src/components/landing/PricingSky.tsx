import { useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { PLANS, type PlanConfig } from "@/lib/plans";
import { EASE, useCalm } from "./motion";
import { NotoSticker } from "./emoji";
import { DragSticker } from "./collegeStickers";
import { MemeWindow } from "./memes";
import { clipMax, openMax } from "./maxStore";
import { MaxView } from "./maxView";
import "./pricing-sky.css";

/** Same discount as the /pricing page (src/pages/Pricing.tsx). */
const ANNUAL_DISCOUNT = 0.35;

export type Billing = "yearly" | "monthly";

/** What a plan card's button does on the /pricing page. */
export interface PlanAction {
  label: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  /** Blue glossy instead of white. */
  primary?: boolean;
}

/** What a plan costs per month on the chosen billing, as the page shows it. */
function priceFor(plan: PlanConfig, billing: Billing) {
  const monthly = plan.priceUSD;
  if (billing === "monthly" || monthly === 0) {
    return { display: String(monthly), yearTotal: monthly * 12 };
  }
  const annual = Math.round(monthly * 12 * (1 - ANNUAL_DISCOUNT));
  return { display: (annual / 12).toFixed(2), yearTotal: annual };
}

/** "Everything in Free" on a tier becomes the list's heading. */
function splitFeatures(plan: PlanConfig) {
  const first = plan.features[0] ?? "";
  const m = /^everything in (\w+)/i.exec(first);
  if (m) {
    return {
      label: `everything in ${m[1].toLowerCase()}, plus`,
      items: plan.features.slice(1).map((f) => f.toLowerCase()),
    };
  }
  return { label: "includes", items: plan.features.map((f) => f.toLowerCase()) };
}

function Dots() {
  return (
    <div className="prs-bar" aria-hidden="true">
      <span className="prs-dot prs-dot-r" />
      <span className="prs-dot prs-dot-y" />
      <span className="prs-dot prs-dot-g" />
    </div>
  );
}

function Check() {
  return (
    <svg className="prs-check" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="8" fill="#000" />
      <path d="M4.6 8.3 7 10.6l4.4-4.9" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * The price, one clipped slot per character. A digit that changes rolls out
 * and the new one rolls in (down when the price drops, up when it rises);
 * characters that stay the same do not move.
 */
function RollingPrice({ value, dir, calm }: { value: string; dir: 1 | -1; calm: boolean }) {
  const chars = ("$" + value).split("");
  return (
    <span className="prs-price" aria-hidden="true">
      {chars.map((ch, i) => (
        <motion.span key={i} layout={calm ? false : "position"} className="prs-slot" transition={{ duration: 0.45, ease: EASE }}>
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.span
              key={ch}
              className="prs-char"
              custom={dir}
              variants={{
                enter: (d: number) => (calm ? { opacity: 0 } : { y: d > 0 ? "-100%" : "100%", opacity: 0 }),
                center: { y: "0%", opacity: 1 },
                exit: (d: number) => (calm ? { opacity: 0 } : { y: d > 0 ? "100%" : "-100%", opacity: 0 }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: calm ? 0.2 : 0.5, ease: EASE, delay: calm ? 0 : i * 0.035 }}
            >
              {ch}
            </motion.span>
          </AnimatePresence>
        </motion.span>
      ))}
    </span>
  );
}

function PlanCard({
  plan,
  billing,
  dir,
  index,
  calm,
  workspaceHref,
  action,
  extraNote,
  locked = false,
}: {
  plan: PlanConfig;
  billing: Billing;
  dir: 1 | -1;
  index: number;
  calm: boolean;
  workspaceHref: string;
  action?: PlanAction;
  extraNote?: string | null;
  /** Show the button faded and unclickable (plans not on sale yet). */
  locked?: boolean;
}) {
  const price = priceFor(plan, billing);
  const paid = plan.priceUSD > 0;
  const saving = paid ? plan.priceUSD * 12 - priceFor(plan, "yearly").yearTotal : 0;
  const { label, items } = splitFeatures(plan);
  const name = plan.name.toLowerCase();
  const spoken = paid
    ? `$${price.display} per month${billing === "yearly" ? ", billed yearly" : ""}`
    : "$0, free forever";

  return (
    <motion.article
      className={cn("prs-card", plan.highlighted && "prs-card-pop", plan.tier === "max" && "prs-card-max")}
      aria-label={`${plan.name} plan`}
      initial={{ opacity: 0, y: calm ? 0 : 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.6, ease: EASE, delay: index * 0.08 }}
    >
      {plan.highlighted ? <span className="prs-badge">popular</span> : null}
      <Dots />
      <div className="prs-body">
        <h3 className="prs-name">{name}</h3>
        <p className="prs-tag">{plan.tagline.toLowerCase().replace(/\.$/, ".")}</p>
        <p className="prs-model">runs on {plan.advisorModel.toLowerCase()}</p>
        <div className="prs-rule" aria-hidden="true" />

        <div className="prs-price-block">
          <div className="prs-price-row">
            <span className="sr-only">{spoken}</span>
            <RollingPrice value={price.display} dir={dir} calm={calm} />
            <AnimatePresence initial={false}>
              {paid && billing === "yearly" ? (
                <motion.span
                  key="save"
                  className="prs-save"
                  initial={{ opacity: 0, scale: calm ? 1 : 0.8, x: calm ? 0 : -6 }}
                  animate={{ opacity: 1, scale: 1, x: 0 }}
                  exit={{ opacity: 0, scale: calm ? 1 : 0.8 }}
                  transition={{ duration: 0.3, ease: EASE }}
                >
                  save ${saving}
                  <span className="prs-save-dim">/yr</span>
                </motion.span>
              ) : null}
            </AnimatePresence>
          </div>
          <p className="prs-note">
            {!paid ? "free forever, no card needed" : billing === "yearly" ? "per month, billed yearly" : "per month"}
          </p>
          {extraNote ? <p className="prs-note prs-note-extra">{extraNote}</p> : null}
          {locked ? (
            <button type="button" disabled aria-disabled="true" className="prs-btn prs-btn-locked">
              <span>{action?.label ?? (paid ? `get ${name}` : "start free")}</span>
            </button>
          ) : action ? (
            <button
              type="button"
              onClick={action.onClick}
              disabled={action.disabled}
              className={cn("prs-btn", action.primary && "prs-btn-blue")}
            >
              <span>{action.label}</span>
            </button>
          ) : paid ? (
            <Link to="/pricing" className={cn("prs-btn", plan.highlighted && "prs-btn-blue")}>
              <span>get {name}</span>
            </Link>
          ) : (
            <Link to={workspaceHref} className="prs-btn">
              <span>start free</span>
            </Link>
          )}
        </div>

        <div className="prs-rule" aria-hidden="true" />
        <div className="prs-inc">
          <p className="prs-inc-label">{label}</p>
          <ul>
            {items.map((f) => (
              <li key={f}>
                <Check />
                <span>{f}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </motion.article>
  );
}

/**
 * Pricing on a blue sky, after the glass-window pricing on heyclicky.com:
 * a glossy yearly / monthly toggle, three mac windows read from PLANS, and a
 * dark terminal card that sends schools to the Enterprise form on /pricing.
 */
export function PricingSky({
  workspaceHref,
  billing: billingProp,
  onBillingChange,
  actionFor,
  onSchools,
  noteFor,
  headingLevel = 2,
  title = "pathforge, your way",
  subtitle = "three simple plans. cancel anytime.",
  locked = false,
}: {
  workspaceHref: string;
  /** Controlled billing period; left out, the section keeps its own. */
  billing?: Billing;
  onBillingChange?: (b: Billing) => void;
  /** The button on each card; left out, cards link to sign-up and /pricing. */
  actionFor?: (plan: PlanConfig) => PlanAction | undefined;
  /** Opens the schools / Enterprise form; left out, the button links to /pricing. */
  onSchools?: () => void;
  /** A second small line under a card's price (local currency, a coupon unlock). */
  noteFor?: (plan: PlanConfig, billing: Billing) => string | null;
  headingLevel?: 1 | 2;
  title?: string;
  subtitle?: string;
  /** Every plan button faded and unclickable. */
  locked?: boolean;
}) {
  const calm = useCalm();
  const sectionRef = useRef<HTMLElement>(null);
  const [ownBilling, setOwnBilling] = useState<Billing>("yearly");
  const billing = billingProp ?? ownBilling;
  const setBilling = (b: Billing) => {
    setOwnBilling(b);
    onBillingChange?.(b);
  };
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const [dir, setDir] = useState<1 | -1>(1);
  const groupId = useId();
  const titleId = `${groupId}-title`;

  const choose = (next: Billing) => {
    if (next === billing) return;
    // Yearly is cheaper, so the digits roll down into it and up out of it.
    setDir(next === "yearly" ? 1 : -1);
    setBilling(next);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const next = billing === "yearly" ? "monthly" : "yearly";
      choose(next);
      const el = e.currentTarget.querySelector<HTMLButtonElement>(`[data-billing="${next}"]`);
      el?.focus();
    }
  };

  const segs: { id: Billing; label: string; chip?: string }[] = [
    { id: "yearly", label: "yearly", chip: `-${Math.round(ANNUAL_DISCOUNT * 100)}%` },
    { id: "monthly", label: "monthly" },
  ];

  return (
    <section ref={sectionRef} id="pricing" aria-labelledby={titleId} className="prs">
      <div className="prs-sky" aria-hidden="true" />
      <div className="prs-inner">
        <header className="prs-head">
          <span className="prs-pill">pricing</span>
          <Heading id={titleId} className="prs-title">
            {title}
          </Heading>
          <p className="prs-sub">{subtitle}</p>

          <LayoutGroup id={groupId}>
            <div className="prs-toggle" role="radiogroup" aria-label="Billing period" onKeyDown={onKey}>
              {segs.map((s) => {
                const on = billing === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    tabIndex={on ? 0 : -1}
                    data-billing={s.id}
                    className="prs-seg"
                    onClick={() => choose(s.id)}
                  >
                    {on ? (
                      <motion.span
                        layoutId="prs-thumb"
                        className="prs-thumb"
                        transition={calm ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }}
                      />
                    ) : null}
                    <span className="prs-seg-label">{s.label}</span>
                    {s.chip ? <span className="prs-chip">{s.chip}</span> : null}
                  </button>
                );
              })}
            </div>
          </LayoutGroup>
        </header>

        <div className="prs-cards">
          {PLANS.map((plan, i) => (
            <PlanCard
              key={plan.tier}
              plan={plan}
              billing={billing}
              dir={dir}
              index={i}
              calm={calm}
              workspaceHref={workspaceHref}
              action={actionFor?.(plan)}
              extraNote={noteFor?.(plan, billing)}
              locked={locked}
            />
          ))}
        </div>

        <motion.div
          initial={{ opacity: 0, y: calm ? 0 : 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.6, ease: EASE, delay: 0.12 }}
        >
          <div className="prs-term">
            <Dots />
            <div className="prs-term-panel">
              <div className="prs-term-copy">
                <h3 className="prs-term-title">
                  {"< for schools >"}
                  <span className="prs-caret" aria-hidden="true" />
                </h3>
                <p className="prs-term-text">
                  counsellors and schools can run pathforge for a whole class. tell us about your school and
                  we&apos;ll set it up.
                </p>
              </div>
              {onSchools ? (
                <button type="button" onClick={onSchools} className="prs-btn prs-btn-mono">
                  <span>reach out to us</span>
                </button>
              ) : (
                <Link to="/pricing" className="prs-btn prs-btn-mono">
                  <span>reach out to us</span>
                </Link>
              )}
            </div>
          </div>
          <p className="prs-foot">* custom usage for schools and counselling teams. we get back to you within 24 hours.</p>
        </motion.div>

        <DragSticker
          bounds={sectionRef}
          label="mule clip"
          className="left-[3%] top-[90px] hidden lg:block"
          rotate={-6}
          delay={0.2}
          hoverScale={1.1}
          onTap={() => openMax(clipMax("mule", "me kicking procrastination"))}
        >
          <MemeWindow name="mule" caption="me kicking procrastination" file="new-semester-me.mp4" w={160} h={118} />
        </DragSticker>
        <DragSticker
          bounds={sectionRef}
          label="star-struck"
          rotate={12}
          delay={0.3}
          className="prs-stk left-[calc(66.67%-58px)] top-[300px] hidden lg:block"
        >
          <NotoSticker code="1f929" size={64} className="drop-shadow-[0_8px_12px_rgba(15,23,42,0.25)]" />
        </DragSticker>
        <DragSticker
          bounds={sectionRef}
          label="hundred points"
          rotate={-12}
          delay={0.45}
          className="prs-stk bottom-[34px] right-[-34px] hidden lg:block"
        >
          <NotoSticker code="1f4af" size={60} className="drop-shadow-[0_8px_12px_rgba(15,23,42,0.25)]" />
        </DragSticker>
      </div>
      {/* The mule clip opens here, maximized (this section lives on /pricing). */}
      <MaxView />
    </section>
  );
}
