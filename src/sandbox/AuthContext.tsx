/**
 * The sandbox's stand-in for src/contexts/AuthContext.tsx: the demo student
 * is always signed in, onboarded and verified. Signing out (or any other
 * account action) leaves the sandbox instead of touching a real account.
 */
import { useSyncExternalStore, type ReactNode } from "react";
import type { useAuth as RealUseAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { DEMO_ONBOARDING, DEMO_EMAIL, DEMO_NAME } from "./seed";
import { DEMO_USER_ID } from "./db";

type AuthValue = ReturnType<typeof RealUseAuth>;

const NOT_HERE = new Error("Not available in the sandbox.");
const nothing = async () => {};

let user: AuthValue["user"] = null;
/** The demo profile's picture, read from the sandbox's profiles row. */
let avatarUrl: string | null = null;
const listeners = new Set<() => void>();

/** Re-read the picture after Settings or the profile dialog saves one. */
async function refreshProfile() {
  const { data } = await supabase.from("profiles").select("avatar_url").eq("user_id", DEMO_USER_ID).limit(1);
  const row = Array.isArray(data) ? (data[0] as { avatar_url?: string | null } | undefined) : undefined;
  avatarUrl = row?.avatar_url ?? null;
  cached = value();
  listeners.forEach((l) => l());
}
let session: AuthValue["session"] = null;
function leave() {
  window.location.href = "/teacher";
}

function value(): AuthValue {
  return {
    user,
    session,
    loading: false,
    roleLoading: false,
    isGuest: false,
    isAdmin: false,
    isTeacher: false,
    isEmailVerified: true,
    teacherProfile: null,
    profile: {
      id: "prof-demo",
      user_id: DEMO_USER_ID,
      email: DEMO_EMAIL,
      full_name: DEMO_NAME,
      avatar_url: avatarUrl,
      email_verified_at: new Date(Date.now() - 90 * 864e5).toISOString(),
      email_verification_sent_at: null,
    },
    onboardingData: DEMO_ONBOARDING as unknown as AuthValue["onboardingData"],
    onboardingCompleted: true,
    signUp: async () => ({ error: NOT_HERE }),
    signIn: async () => ({ error: NOT_HERE }),
    signInAsGuest: async () => ({ error: NOT_HERE }),
    convertGuestToUser: async () => ({ error: NOT_HERE }),
    signOut: async () => leave(),
    refreshOnboardingData: nothing,
    refreshTeacherStatus: nothing,
    refreshProfile,
    resendVerificationEmail: async () => ({ error: null }),
    checkAdminStatus: async () => false,
  };
}

/** The session is ready before the app renders (main.tsx awaits it). */
export async function readySandboxAuth() {
  const { data } = await supabase.auth.getSession();
  session = data.session;
  user = data.session?.user ?? null;
  cached = value();
  await refreshProfile();
}

let cached: AuthValue = value();

export function AuthProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function useAuth(): AuthValue {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => cached,
  );
}
