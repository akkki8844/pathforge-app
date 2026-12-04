/**
 * The sandbox's stand-in for src/contexts/UsageContext.tsx: a free plan with
 * some of today's AI allowance used, and no plan or coupon changes.
 */
import type { ReactNode } from "react";
import type { useUsage as RealUseUsage, RedeemCouponResult as RealRedeemCouponResult } from "@/contexts/UsageContext";

type UsageValue = ReturnType<typeof RealUseUsage>;
export type RedeemCouponResult = RealRedeemCouponResult;

export function notifyUsageConsumed() {
  window.dispatchEvent(new CustomEvent("usage-consumed"));
}

const reset = new Date();
reset.setHours(24, 0, 0, 0);

const NOT_HERE = "Not available in the sandbox.";

const value: UsageValue = {
  usageData: {
    plan: "free",
    unlimited: false,
    used: 6,
    capacity: 20,
    lastResetAt: new Date(reset.getTime() - 864e5).toISOString(),
    period: "day",
    periodResetAt: reset.toISOString(),
    isAdmin: false,
    planExpiresAt: null,
    freePlanGrant: null,
    freePlanGrantDays: null,
  },
  loading: false,
  unlimited: false,
  percentUsed: 30,
  percentRemaining: 70,
  hasAllowance: true,
  period: "day",
  periodLabel: "daily",
  checkAllowance: async () => true,
  consumeUsage: async () => true,
  getResetTime: () => reset.toISOString(),
  getResetLabel: () => "Resets at midnight",
  showUpgradeModal: false,
  setShowUpgradeModal: () => {},
  refreshUsage: async () => {},
  redeemCoupon: async () => ({
    success: false,
    error: NOT_HERE,
    allowanceIncreased: false,
    planActivated: false,
    planTier: null,
    planExpiresAt: null,
    planKept: null,
  }),
  claimFreePlan: async () => ({ success: false, error: NOT_HERE }),
  switchPlan: async () => ({ success: false, error: NOT_HERE }),
};

export function UsageProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function useUsage(): UsageValue {
  return value;
}
