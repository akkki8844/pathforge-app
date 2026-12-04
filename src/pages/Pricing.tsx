import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
// The spring-physics CTA button, used only for the plan actions below — the
// clicks that actually cost money. Everything else on this page stays on the
// standard Button so a "Cancel" doesn't animate like a purchase.
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useUsage } from "@/contexts/UsageContext";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { submitPublicForm } from "@/lib/publicContact";
import { z } from "zod";
import { usePaddleCheckout } from "@/hooks/usePaddleCheckout";
import { useSubscription } from "@/hooks/useSubscription";
import { Seo } from "@/components/Seo";
import { CouponSuccessModal } from "@/components/CouponSuccessModal";
import { PricingSky, type PlanAction } from "@/components/landing/PricingSky";
import { PLANS, PLAN_RANK, planTierFromString, usageLabel, type PlanConfig } from "@/lib/plans";
import { resolveDisplayCurrency, formatConverted } from "@/lib/currency";

const ANNUAL_DISCOUNT = 0.35;

export default function Pricing() {
  const { usageData, claimFreePlan, switchPlan, redeemCoupon } = useUsage();
  const { user, onboardingData } = useAuth();
  const navigate = useNavigate();
  const [claiming, setClaiming] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  const [annual, setAnnual] = useState(false);
  const [showEnterprise, setShowEnterprise] = useState(false);
  const [enterpriseForm, setEnterpriseForm] = useState({ name: "", email: "", org: "", message: "" });
  const [enterpriseSubmitting, setEnterpriseSubmitting] = useState(false);
  const [enterpriseSubmitted, setEnterpriseSubmitted] = useState(false);
  const [enterpriseErrors, setEnterpriseErrors] = useState<Record<string, string>>({});

  // Coupon redemption
  const [couponCode, setCouponCode] = useState("");
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponSuccess, setCouponSuccess] = useState<{
    code: string; planName: string | null; planTier: string | null; planAllowanceLabel: string | null;
    allowanceIncreased: boolean; planActive: boolean;
  } | null>(null);

  const handleRedeemCoupon = async () => {
    if (!user) {
      toast({ title: "Sign in required", description: "Please sign in to redeem a coupon.", variant: "destructive" });
      return;
    }
    setCouponLoading(true);
    try {
      // One shared implementation with Settings > Billing — the two used to
      // hold separate copies of this logic and had already drifted apart on
      // what a successful redemption meant.
      const result = await redeemCoupon(couponCode);
      if (!result.success) {
        toast({ title: "Couldn't redeem", description: result.error || "Invalid code.", variant: "destructive" });
        return;
      }
      setCouponCode("");

      // The code granted a tier below what they already hold, so the server
      // declined to apply it. Say so — going quiet reads as a broken code.
      if (!result.planTier && result.planKept) {
        const kept = PLANS.find((p) => p.tier === result.planKept);
        toast({
          title: "Code applied",
          description: `You're already on ${kept?.name || result.planKept}, which is better than this code grants — your plan is unchanged.`,
        });
        return;
      }

      const unlockedPlan = result.planTier ? PLANS.find((p) => p.tier === result.planTier) : undefined;
      setCouponSuccess({
        code: result.code || couponCode.trim().toUpperCase(),
        planName: unlockedPlan?.name || result.planTier || null,
        planTier: result.planTier,
        planAllowanceLabel: unlockedPlan ? usageLabel(unlockedPlan) : null,
        allowanceIncreased: result.allowanceIncreased,
        planActive: result.planActivated,
      });
    } catch (e: any) {
      toast({ title: "Couldn't redeem", description: e?.message || "Try again in a moment.", variant: "destructive" });
    } finally {
      setCouponLoading(false);
    }
  };

  const handleClaimFreePlan = async (plan: PlanConfig) => {
    setClaiming(true);
    try {
      const result = await claimFreePlan();
      if (!result.success) {
        toast({ title: "Couldn't activate", description: result.error || "Try again in a moment.", variant: "destructive" });
        return;
      }
      toast({ title: `${plan.name} activated`, description: "Enjoy your new plan — no charge." });
    } finally {
      setClaiming(false);
    }
  };

  const handleSwitchPlan = async (plan: PlanConfig) => {
    setSwitching(plan.tier);
    try {
      const result = await switchPlan(plan.tier);
      if (!result.success) {
        toast({ title: "Couldn't switch plans", description: result.error || "Try again in a moment.", variant: "destructive" });
        return;
      }
      toast({ title: `Switched to ${plan.name}`, description: "Your plan changed immediately — no charge." });
    } finally {
      setSwitching(null);
    }
  };

  // Prefer the country the student gave us at onboarding over a browser-locale
  // guess — see resolveDisplayCurrency in src/lib/currency.ts.
  const displayCurrency = useMemo(
    () => resolveDisplayCurrency(onboardingData?.country),
    [onboardingData],
  );

  /**
   * What a paid plan costs on the selected billing period. Annual applies its
   * discount on top of the launch discount already baked into `priceUSD`, and
   * is quoted as an effective monthly rate so the two toggle states compare
   * like with like.
   */
  const priceFor = useMemo(
    () => (plan: PlanConfig) => {
      const monthlyUSD = plan.priceUSD;
      if (!annual || monthlyUSD === 0) {
        return {
          displayUSD: String(monthlyUSD),
          displayLocal: formatConverted(monthlyUSD, displayCurrency),
          totalUSD: monthlyUSD,
        };
      }
      const annualUSD = Math.round(monthlyUSD * 12 * (1 - ANNUAL_DISCOUNT));
      return {
        displayUSD: (annualUSD / 12).toFixed(2),
        displayLocal: formatConverted(annualUSD / 12, displayCurrency),
        totalUSD: annualUSD,
      };
    },
    [annual, displayCurrency],
  );

  const { openCheckout, loading: checkoutLoading } = usePaddleCheckout();
  const { subscription, isActive } = useSubscription();
  const [portalLoading, setPortalLoading] = useState(false);

  const handleUpgrade = (plan: PlanConfig) => {
    if (!user) {
      toast({ title: "Sign in required", description: "Please sign in to subscribe.", variant: "destructive" });
      return;
    }
    openCheckout(`${plan.tier}_${annual ? "annual" : "monthly"}`);
  };

  const handleManageSubscription = async () => {
    setPortalLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("paddle-customer-portal", {
        body: { environment: import.meta.env.VITE_PAYMENTS_CLIENT_TOKEN?.startsWith("test_") ? "sandbox" : "live" },
      });
      if (error || !data?.url) throw new Error(error?.message || "Couldn't open portal");
      window.open(data.url, "_blank");
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setPortalLoading(false);
    }
  };

  const enterpriseSchema = z.object({
    name: z.string().trim().min(1, "Name is required").max(200),
    email: z.string().trim().email("Valid email required").max(320),
    org: z.string().trim().max(200).optional().or(z.literal("")),
    message: z.string().trim().min(20, "Please share at least 20 characters about your needs").max(5000),
  });

  const handleEnterprise = async () => {
    const parsed = enterpriseSchema.safeParse(enterpriseForm);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      parsed.error.issues.forEach((i) => { errs[i.path[0] as string] = i.message; });
      setEnterpriseErrors(errs);
      return;
    }
    setEnterpriseErrors({});
    setEnterpriseSubmitting(true);
    try {
      const { name, email, org, message } = parsed.data;
      const { error: insertErr } = await supabase
        .from("enterprise_inquiries")
        .insert({ name, email, organization: org || null, message })
        .select("id")
        .single();
      if (insertErr) throw insertErr;

      // The row above is the durable record, so the enquiry itself was never at
      // risk — but the notification emails were. They went straight to
      // `send-transactional-email`, which is service-role-only and not exempt
      // from verify_jwt, so a signed-out visitor's call was rejected at the
      // gateway. Promise.allSettled then swallowed both rejections and the form
      // showed its success state regardless: nobody on the team was told.
      await submitPublicForm({
        kind: "enterprise",
        name,
        email,
        organization: org || undefined,
        message,
      });
      setEnterpriseSubmitted(true);
    } catch (e: any) {
      toast({
        title: "Couldn't submit request",
        description: e?.message || "Please try again in a moment.",
        variant: "destructive",
      });
    } finally {
      setEnterpriseSubmitting(false);
    }
  };

  const closeEnterprise = () => {
    setShowEnterprise(false);
    setTimeout(() => {
      setEnterpriseSubmitted(false);
      setEnterpriseForm({ name: "", email: "", org: "", message: "" });
      setEnterpriseErrors({});
    }, 250);
  };

  const spin = <Loader2 className="h-4 w-4 animate-spin" />;
  const actionFor = (plan: PlanConfig): PlanAction => {
    const isFreeUnlock = usageData?.freePlanGrant === plan.tier;
    // Compare tiers, not raw plan strings: the server stores whatever the
    // webhook wrote ("pro_monthly", "enterprise", "admin").
    const currentTier = planTierFromString(usageData?.plan);
    const planActive =
      currentTier === plan.tier &&
      (!usageData?.planExpiresAt || new Date(usageData.planExpiresAt) > new Date());
    const isCurrent = isFreeUnlock ? false : currentTier === plan.tier;
    const isPaid = plan.priceUSD > 0;
    const isDowngradeTarget =
      !!usageData && !isFreeUnlock && PLAN_RANK[planTierFromString(usageData.plan)] > PLAN_RANK[plan.tier];
    const name = plan.name.toLowerCase();

    if (!isPaid) {
      if (!user) return { label: "start free", onClick: () => navigate("/auth?role=student&view=signup") };
      if (isDowngradeTarget) {
        return {
          label: switching === plan.tier ? spin : "switch to free",
          onClick: () => handleSwitchPlan(plan),
          disabled: switching === plan.tier,
        };
      }
      if (isCurrent) return { label: "current plan", disabled: true };
      return { label: "free forever", disabled: true };
    }
    if (isFreeUnlock) {
      return { label: claiming ? spin : "activate for $0", onClick: () => handleClaimFreePlan(plan), disabled: claiming, primary: true };
    }
    if (planActive) return { label: "current plan", disabled: true };
    if (isDowngradeTarget) {
      return {
        label: switching === plan.tier ? spin : `switch to ${name}`,
        onClick: () => handleSwitchPlan(plan),
        disabled: switching === plan.tier,
      };
    }
    if (isActive && subscription?.product_id?.startsWith(plan.tier)) {
      return { label: portalLoading ? spin : "manage subscription", onClick: handleManageSubscription, disabled: portalLoading };
    }
    return {
      label: checkoutLoading ? spin : isActive ? "switch to this plan" : `get ${name}`,
      onClick: () => handleUpgrade(plan),
      disabled: checkoutLoading,
      primary: !!plan.highlighted,
    };
  };

  return (
    <div className="relative -mt-[4.5rem] min-h-[100svh] overflow-hidden">
      <Seo
        title='Pricing'
        description='Free forever with a daily usage allowance. Plans start at $4/mo for about 2× that allowance monthly, up to $12/mo for about 8×. Enterprise plans for schools and counselling teams.'
        path='/pricing'
        jsonLd={{
          "@context": "https://schema.org",
          "@type": "Product",
          // Carries its own @id and points `brand` at the Organization declared
          // in index.html's graph, so this is a fourth linked node rather than a
          // second, unrelated thing also called "Pathforge".
          "@id": "https://pathforge.co.in/pricing#product",
          name: "Pathforge",
          description:
            "AI-powered college application platform with activity recommendations, essay refinement, LinkedIn building, and application tracking.",
          brand: { "@id": "https://pathforge.co.in/#organization" },
          image: "https://pathforge.co.in/logo.png",
          // An AggregateOffer, not a bare list. The list previously ended with an
          // Enterprise entry that had neither `price` nor `priceCurrency` —
          // Enterprise is quote-only, so there was no number to put there — and an
          // Offer without a price fails validation. Enterprise is described in
          // `offerCount` and the page copy instead of being asserted as a priced
          // offer that does not exist.
          //
          // Built from PLANS so the structured data can't drift from the page.
          offers: {
            "@type": "AggregateOffer",
            priceCurrency: "USD",
            lowPrice: String(Math.min(...PLANS.map((p) => p.priceUSD))),
            highPrice: String(Math.max(...PLANS.map((p) => p.priceUSD))),
            offerCount: PLANS.length + 1, // + Enterprise, which is priced on request
            offers: PLANS.map((p) => ({
              "@type": "Offer",
              name: p.name,
              price: String(p.priceUSD),
              priceCurrency: "USD",
              description: `${p.advisorModel} advisor model — ${usageLabel(p)}`,
              url: "https://pathforge.co.in/pricing",
              availability: "https://schema.org/InStock",
            })),
          },
        }}
      />
      {/* The plans, on the sky (the same section the landing page used to
          carry). Every card's button runs the real flow below: checkout,
          switching plan, the coupon unlock or the billing portal. */}
      {/* The sky fades into this page's own background, not the landing grey. */}
      <div className="lp prs-fade-out" style={{ background: "transparent" }}>
        <PricingSky
          workspaceHref={user ? "/dashboard" : "/auth?role=student&view=signup"}
          billing={annual ? "yearly" : "monthly"}
          onBillingChange={(b) => setAnnual(b === "yearly")}
          actionFor={actionFor}
          onSchools={() => setShowEnterprise(true)}
          noteFor={(plan) => {
            if (usageData?.freePlanGrant === plan.tier) return "unlocked by your coupon: $0";
            if (plan.priceUSD === 0 || displayCurrency.code === "USD") return null;
            return `about ${priceFor(plan).displayLocal}/mo`;
          }}
          headingLevel={1}
          title="free for now"
          subtitle="every student gets pathforge free while we build it with you. no card needed, paid plans open later."
          locked
        />
      </div>

      <div className="relative z-10 max-w-6xl mx-auto px-4 pb-12 sm:pb-20">
        {/* Coupon redemption */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="max-w-md mx-auto mb-8 rounded-2xl border border-border/60 bg-card/60 backdrop-blur-xl p-5"
        >
          <h3 className="text-sm font-semibold text-foreground mb-3" id="coupon-heading">Have a coupon code?</h3>
          <p className="text-xs text-muted-foreground mb-3">
            Redeem a promo code to widen your usage allowance, or unlock a plan for free — no payment required.
          </p>
          <div className="flex gap-2">
            <Input
              id="coupon-code"
              aria-label="Coupon code"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
              placeholder="Enter coupon code"
              maxLength={32}
              className="h-10 uppercase tracking-wider"
              onKeyDown={(e) => { if (e.key === "Enter") handleRedeemCoupon(); }}
              disabled={couponLoading}
            />
            <Button
              onClick={handleRedeemCoupon}
              disabled={couponLoading || !couponCode.trim()}
              className="h-10 px-5 shrink-0"
            >
              {couponLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Redeem"}
            </Button>
          </div>
        </motion.div>

        {/* Reassurance row */}
        <div className="text-center text-xs text-muted-foreground">
          Cancel anytime · Free refills its allowance every 24 hours · Paid plans refill monthly at billing renewal · Unused allowance doesn't carry over
        </div>
      </div>

      {/* Test mode banner is shown app-wide via PaymentTestModeBanner */}

      {/* Enterprise Modal — premium, full-screen on mobile, large dialog on desktop */}
      <AnimatePresence>
        {showEnterprise && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-background/80 backdrop-blur-md p-0 sm:p-4 overflow-y-auto"
            onClick={closeEnterprise}
          >
            <motion.div
              initial={{ scale: 0.96, y: 16, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.96, y: 16, opacity: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 24 }}
              onClick={(e) => e.stopPropagation()}
              className="relative bg-card border border-border/60 sm:rounded-3xl shadow-2xl w-full sm:max-w-3xl my-auto min-h-[100svh] sm:min-h-0 overflow-hidden"
            >
              {/* Close */}
              <button
                onClick={closeEnterprise}
                className="absolute top-4 right-4 z-10 h-9 w-9 rounded-full bg-background/80 hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Close"
              >
                <span className="text-xl leading-none" aria-hidden="true">×</span>
              </button>

              <AnimatePresence mode="wait">
                {!enterpriseSubmitted ? (
                  <motion.div
                    key="form"
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    className="grid md:grid-cols-2 gap-0"
                  >
                    {/* Left: pitch */}
                    <div className="relative p-7 sm:p-9 bg-gradient-to-br from-primary/10 via-accent/5 to-transparent border-b md:border-b-0 md:border-r border-border/40">
                      <div className="absolute top-0 right-0 -mt-16 -mr-16 w-48 h-48 bg-primary/10 rounded-full blur-3xl pointer-events-none" />
                      <div className="relative space-y-5">
                        <div className="text-primary text-[11px] font-semibold uppercase tracking-wide">
                          Pathforge for teams
                        </div>
                        <h2 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight leading-tight">
                          Bring Pathforge to your{" "}
                          <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
                            school or counselling team
                          </span>
                        </h2>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                          Bulk seats, dedicated success manager, custom dashboards, SSO, and SLA.
                          Tell us a bit about your team and we'll get back within 24 hours.
                        </p>
                        <div className="space-y-2 pt-2">
                          {[
                            "School & counsellor dashboards",
                            "SSO, RBAC and SLA",
                            "Reply within 24 hours",
                          ].map((label) => (
                            <div key={label} className="flex items-center gap-2 text-sm text-foreground">
                              <span aria-hidden="true">–</span>
                              {label}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Right: form */}
                    <div className="p-7 sm:p-9 space-y-4">
                      <h3 className="text-lg font-bold text-foreground">Tell us about your team</h3>

                      <div className="space-y-1.5">
                        <label htmlFor="ent-name" className="text-xs font-semibold text-foreground">Name</label>
                        <Input
                          id="ent-name"
                          placeholder="Your full name"
                          value={enterpriseForm.name}
                          onChange={(e) => setEnterpriseForm((p) => ({ ...p, name: e.target.value }))}
                          className="h-11"
                        />
                        {enterpriseErrors.name && <p className="text-[11px] text-destructive">{enterpriseErrors.name}</p>}
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="ent-email" className="text-xs font-semibold text-foreground">Email <span className="text-destructive">*</span></label>
                        <Input
                          id="ent-email"
                          type="email"
                          placeholder="you@school.edu"
                          value={enterpriseForm.email}
                          onChange={(e) => setEnterpriseForm((p) => ({ ...p, email: e.target.value }))}
                          className="h-11"
                        />
                        {enterpriseErrors.email && <p className="text-[11px] text-destructive">{enterpriseErrors.email}</p>}
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="ent-org" className="text-xs font-semibold text-foreground">Organization <span className="text-muted-foreground font-normal">(optional)</span></label>
                        <Input
                          id="ent-org"
                          placeholder="School, district, or company"
                          value={enterpriseForm.org}
                          onChange={(e) => setEnterpriseForm((p) => ({ ...p, org: e.target.value }))}
                          className="h-11"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="ent-message" className="text-xs font-semibold text-foreground">What do you need?</label>
                        <Textarea
                          id="ent-message"
                          placeholder="Number of students, timeline, integrations, anything we should know…"
                          value={enterpriseForm.message}
                          onChange={(e) => setEnterpriseForm((p) => ({ ...p, message: e.target.value }))}
                          rows={4}
                          className="resize-none"
                        />
                        {enterpriseErrors.message && <p className="text-[11px] text-destructive">{enterpriseErrors.message}</p>}
                      </div>

                      <Button
                        onClick={handleEnterprise}
                        disabled={enterpriseSubmitting}
                        className="w-full h-12 gap-2 bg-gradient-to-r from-primary to-accent text-primary-foreground hover:opacity-90 font-semibold"
                      >
                        {enterpriseSubmitting ? (
                          <><Loader2 className="h-4 w-4 animate-spin" /> Sending…</>
                        ) : (
                          "Submit request"
                        )}
                      </Button>
                      <p className="text-[10px] text-muted-foreground text-center">
                        We'll never share your info. Email goes straight to our founders.
                      </p>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="success"
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="p-10 sm:p-14 text-center space-y-5"
                  >
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ type: "spring", stiffness: 220, damping: 18 }}
                      className="mx-auto h-20 w-20 rounded-full bg-gradient-to-br from-emerald-500 to-emerald-600 flex items-center justify-center shadow-xl"
                    >
                      <span className="text-3xl font-bold text-white" aria-hidden="true">✓</span>
                    </motion.div>
                    <h2 className="text-2xl sm:text-3xl font-bold text-foreground">
                      Your request has been submitted
                    </h2>
                    <p className="text-muted-foreground max-w-md mx-auto">
                      We'll get back to you shortly at{" "}
                      <span className="font-semibold text-foreground">{enterpriseForm.email}</span>.
                      Keep an eye on your inbox.
                    </p>
                    <Button onClick={closeEnterprise} variant="outline" className="h-11 px-8">
                      Close
                    </Button>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <CouponSuccessModal
        open={!!couponSuccess}
        onClose={() => setCouponSuccess(null)}
        code={couponSuccess?.code || ""}
        planName={couponSuccess?.planName}
        planAllowanceLabel={couponSuccess?.planAllowanceLabel}
        allowanceIncreased={couponSuccess?.allowanceIncreased}
        planActive={couponSuccess?.planActive}
        onActivatePlan={
          couponSuccess?.planTier && !couponSuccess.planActive
            ? () => {
                setTimeout(() => {
                  document
                    .getElementById(`plan-card-${couponSuccess.planTier}`)
                    ?.scrollIntoView({ behavior: "smooth", block: "center" });
                }, 300);
              }
            : undefined
        }
      />
    </div>
  );
}
