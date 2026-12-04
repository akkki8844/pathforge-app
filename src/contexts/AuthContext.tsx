import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { clearUserCaches, reconcileCacheOwner } from '@/lib/queryClient';
import { logActivity } from '@/lib/activityLogger';
import { syncTimezone } from '@/lib/routine/timezone';
import { clearBanNotice, fetchBanReason, isBannedError, setBanNotice } from '@/lib/banNotice';

interface OnboardingData {
  id: string;
  user_id: string;
  grade: string;
  high_school_name: string;
  country: string;
  curriculum: string;
  gpa: string | null;
  gpa_range: string | null;
  standardized_test_type: string | null;
  standardized_test_score: string | null;
  /** Board-aware subject/level pairs captured during onboarding — see 20260812140000_onboarding_subjects.sql. Grades aren't collected there, only name/level. Optional: not yet in the generated Supabase types, so the raw select('*') result may omit it on older rows. */
  subjects?: { name: string; level?: string }[] | null;
  /** e.g. "IB-MYP" — the specific programme, more precise than the legacy free-text `curriculum`. NULL/undefined on rows written before this column existed. */
  curriculum_programme?: string | null;
  intended_major: string;
  target_universities: string[];
  application_year: string;
  extracurricular_level: string;
  areas_of_interest: string[];
  career_direction: string | null;
  onboarding_completed: boolean;
  weekly_hours_available: string | null;
  preferred_work_types: string[] | null;
  biggest_constraint: string | null;
  major_confidence: number | null;
  open_to_adjacent_majors: boolean | null;
  major_reason: string | null;
  primary_motivation: string | null;
  biggest_fear: string | null;
}

interface ProfileData {
  id: string;
  user_id: string;
  email: string | null;
  full_name: string | null;
  /**
   * Either a Pathforge avatar token (`pf:face:palette`) or, for accounts that
   * uploaded a photo before the avatar picker shipped, a real image URL.
   * Use `resolveAvatar` from @/lib/avatars rather than reading this directly.
   */
  avatar_url: string | null;
  email_verified_at: string | null;
  email_verification_sent_at: string | null;
}

interface TeacherProfile {
  id: string;
  user_id: string;
  school_id: string | null;
  title: string;
  subject: string | null;
  verified: boolean;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  roleLoading: boolean;
  isGuest: boolean;
  isAdmin: boolean;
  isTeacher: boolean;
  isEmailVerified: boolean;
  teacherProfile: TeacherProfile | null;
  profile: ProfileData | null;
  onboardingData: OnboardingData | null;
  onboardingCompleted: boolean;
  signUp: (email: string, password: string, accountType?: 'student' | 'teacher') => Promise<{ error: Error | null }>;
  signIn: (email: string, password: string, stayLoggedIn?: boolean) => Promise<{ error: Error | null; isAdmin?: boolean; isTeacher?: boolean }>;
  signInAsGuest: () => Promise<{ error: Error | null }>;
  convertGuestToUser: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshOnboardingData: () => Promise<void>;
  refreshTeacherStatus: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  resendVerificationEmail: () => Promise<{ error: Error | null }>;
  checkAdminStatus: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const SESSION_PERSIST_KEY = 'pathforge_stay_logged_in';

// "Stay logged in" unticked means: signed in only until the browser closes.
// Supabase always keeps the session in localStorage, so the sign-in also
// drops a session cookie (no expiry, gone when the browser closes). On the
// next start, a 'false' flag with no cookie means the browser was closed:
// the stored session is thrown away before anything renders with it.
const BROWSER_SESSION_COOKIE = 'pf_browser_session';

function markBrowserSession() {
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${BROWSER_SESSION_COOKIE}=1; path=/; SameSite=Lax${secure}`;
  } catch { /* cookies blocked: the session simply persists */ }
}

/** True when the user chose not to stay signed in and the browser has since closed. */
function browserSessionEnded(): boolean {
  try {
    if (localStorage.getItem(SESSION_PERSIST_KEY) !== 'false') return false;
    return !document.cookie.split(';').some((c) => c.trim().startsWith(`${BROWSER_SESSION_COOKIE}=`));
  } catch {
    return false;
  }
}

// How long an anonymous ("try it without an account") session stays valid.
//
// Supabase persists every session in localStorage and refreshes it forever, so
// a guest session created on a shared or school machine otherwise outlives the
// person who created it indefinitely — and a guest is not an empty account:
// they can fill in onboarding, target colleges, and essay drafts before ever
// signing up. A real account is the user's own deliberate choice to stay
// signed in; a guest session is not, so it gets a ceiling.
const GUEST_SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** True when this is an anonymous session that has outlived its ceiling. */
function guestSessionExpired(user: User | null | undefined): boolean {
  if (!user || user.is_anonymous !== true) return false;
  const startedAt = Date.parse(user.created_at ?? '');
  if (!Number.isFinite(startedAt)) return false;
  return Date.now() - startedAt > GUEST_SESSION_MAX_AGE_MS;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [roleLoading, setRoleLoading] = useState(true);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [onboardingData, setOnboardingData] = useState<OnboardingData | null>(null);
  const [onboardingCompleted, setOnboardingCompleted] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isTeacher, setIsTeacher] = useState(false);
  const [teacherProfile, setTeacherProfile] = useState<TeacherProfile | null>(null);

  const isGuest = user?.is_anonymous === true;
  const isEmailVerified =
    isGuest ||
    user?.app_metadata?.provider !== 'email' ||
    !!user?.email_confirmed_at ||
    !!profile?.email_verified_at;

  const checkAdminStatus = async (): Promise<boolean> => {
    try {
      const { data, error } = await supabase.rpc('is_admin');
      if (error) return false;
      const adminStatus = data === true;
      setIsAdmin(adminStatus);
      return adminStatus;
    } catch {
      return false;
    }
  };

  const fetchTeacherStatus = async (userId: string) => {
    try {
      const { data: roleRow } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .eq('role', 'teacher')
        .maybeSingle();
      const teacherFlag = !!roleRow;
      setIsTeacher(teacherFlag);

      if (teacherFlag) {
        const { data: tp } = await supabase
          .from('teacher_profiles')
          .select('id,user_id,school_id,title,subject,verified')
          .eq('user_id', userId)
          .maybeSingle();
        setTeacherProfile((tp as TeacherProfile | null) ?? null);
      } else {
        setTeacherProfile(null);
      }
    } catch {
      setIsTeacher(false);
      setTeacherProfile(null);
    }
  };

  const refreshTeacherStatus = async () => {
    if (user) await fetchTeacherStatus(user.id);
  };

  // Re-reads the profiles row into context. Settings calls this after saving a
  // new avatar or name so the navbar updates without a page reload.
  const refreshProfile = async () => {
    if (user) await fetchProfile(user.id);
  };

  const fetchProfile = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('profiles').select('*').eq('user_id', userId).limit(1);
      if (error && error.code !== 'PGRST116') return;
      const row = Array.isArray(data) ? data[0] : null;
      if (row) setProfile(row as ProfileData);
    } catch {}
  };

  const fetchOnboardingData = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('onboarding_data').select('*').eq('user_id', userId).limit(1);
      if (error && error.code !== 'PGRST116') return;
      const row = Array.isArray(data) ? data[0] : null;
      if (row) {
        // `subjects` is a free-form Json column in the generated types, so the
        // narrower app-side shape needs the double cast.
        setOnboardingData(row as unknown as OnboardingData);
        setOnboardingCompleted(row.onboarding_completed);
      } else {
        setOnboardingData(null);
        setOnboardingCompleted(false);
      }
    } catch {}
  };

  const refreshOnboardingData = async () => {
    if (user) {
      await fetchOnboardingData(user.id);
      await fetchProfile(user.id);
    }
  };

  useEffect(() => {
    let lastUserId: string | null = null;
    let cancelled = false;
    // onAuthStateChange's INITIAL_SESSION event and the explicit getSession()
    // bootstrap below both fire on mount and can both observe the same user —
    // without this guard they'd each kick off a full hydrateRoles (profile +
    // onboarding + teacher + admin queries), doubling every query on cold load.
    let initialHydrationStarted: string | null = null;

    // Safety net: never let the gate spin forever, even if a fetch hangs.
    const SAFETY_MS = 6000;
    const safetyTimer = window.setTimeout(() => {
      if (cancelled) return;
      setLoading(false);
      setRoleLoading(false);
    }, SAFETY_MS);

    const hydrateRoles = async (userId: string) => {
      // Per-fetch timeout so one slow query can't wedge the UI.
      const withTimeout = <T,>(p: Promise<T>, ms = 5000): Promise<T | void> =>
        Promise.race([
          p,
          new Promise<void>((res) => window.setTimeout(() => res(), ms)),
        ]);
      await Promise.all([
        withTimeout(fetchOnboardingData(userId)),
        withTimeout(fetchProfile(userId)),
        withTimeout(fetchTeacherStatus(userId)),
        withTimeout(checkAdminStatus()),
      ]);
      // Deliberately not awaited and not inside the Promise.all above: the
      // deadline-reminder cron needs this, nothing on screen does, and it must
      // never be able to delay the auth gate.
      void syncTimezone(userId);
      if (cancelled) return;
      setRoleLoading(false);
      setLoading(false);
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        setUser(session?.user ?? null);

        // Supabase re-emits auth events (SIGNED_IN, TOKEN_REFRESHED,
        // USER_UPDATED, INITIAL_SESSION) whenever the tab regains focus or the
        // token silently refreshes. If we've ALREADY hydrated this exact user,
        // none of those are a real new sign-in — so we must not flip roleLoading
        // and re-run role fetches. Doing so makes the route guards unmount the
        // current page (throwing away in-progress work) and can bounce the user
        // to "/". Only a genuinely different user id re-hydrates.
        const sameUser = !!session?.user?.id && session.user.id === lastUserId;
        const skipRefetch = sameUser;

        if (session?.user) {
          if (skipRefetch) {
            setLoading(false);
            return;
          }
          // A different account than the one this tab was serving. Everything
          // cached in memory belongs to the previous user, and on a shared or
          // school machine the next thing rendered would be their data - their
          // connected accounts, their dashboard, their notifications - under
          // somebody else's session. Drop it before anything can read it.
          if (lastUserId && lastUserId !== session.user.id) clearUserCaches();
          reconcileCacheOwner(session.user.id);
          lastUserId = session.user.id;
          setRoleLoading(true);
          if (initialHydrationStarted !== session.user.id) {
            initialHydrationStarted = session.user.id;
            // Defer to avoid deadlocks inside the auth callback.
            setTimeout(() => { void hydrateRoles(session.user.id); }, 0);
          }
        } else {
          lastUserId = null;
          setOnboardingData(null);
          setOnboardingCompleted(false);
          setProfile(null);
          setIsAdmin(false);
          setIsTeacher(false);
          setTeacherProfile(null);
          setRoleLoading(false);
          if (event === 'SIGNED_OUT') {
            localStorage.removeItem(SESSION_PERSIST_KEY);
          }
          setLoading(false);
        }
      }
    );

    // Bootstrap from storage immediately so we don't depend solely on the
    // INITIAL_SESSION event firing in time.
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (cancelled) return;

      // An expired guest session is dropped before any of it reaches state, so
      // no page ever renders with it and no query runs under it.
      if (guestSessionExpired(session?.user) || (session && browserSessionEnded())) {
        void supabase.auth.signOut();
        setSession(null);
        setUser(null);
        setRoleLoading(false);
        setLoading(false);
        return;
      }

      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        lastUserId = session.user.id;
        if (initialHydrationStarted !== session.user.id) {
          initialHydrationStarted = session.user.id;
          void hydrateRoles(session.user.id);
        }
      } else {
        setRoleLoading(false);
        setLoading(false);
      }
    }).catch(() => {
      if (cancelled) return;
      setLoading(false);
      setRoleLoading(false);
    });

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
      subscription.unsubscribe();
    };
  }, []);

  const resendVerificationEmail = async () => {
    if (!user?.email) return { error: new Error('No email on account') };
    const redirectUrl = `${window.location.origin}/`;
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: user.email,
      options: { emailRedirectTo: redirectUrl },
    });
    return { error: error as Error | null };
  };

  const signUp = async (email: string, password: string, accountType: 'student' | 'teacher' = 'student') => {
    const redirectUrl = `${window.location.origin}/`;
    const { data, error } = await supabase.auth.signUp({
      email, password, options: { emailRedirectTo: redirectUrl },
    });
    if (!error) {
      if (data.session) {
        setSession(data.session);
        setUser(data.session.user);
      }
      void logActivity('signup', '/auth', { account_type: accountType });
    }
    return { error: error as Error | null };
  };

  const signIn = async (email: string, password: string, stayLoggedIn: boolean = false) => {
    localStorage.setItem(SESSION_PERSIST_KEY, stayLoggedIn ? 'true' : 'false');
    markBrowserSession();

    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error && isBannedError(error)) {
      // Supabase refuses a banned account outright. Show the ban popup with
      // the recorded cause (only returned for the right password).
      setBanNotice({ reason: await fetchBanReason(email, password) });
    }
    if (!error) clearBanNotice();
    let adminStatus = false;
    let teacherFlag = false;
    if (!error) {
      adminStatus = await checkAdminStatus();
      const { data: { user: u } } = await supabase.auth.getUser();
      if (u) {
        const { data: roleRow } = await supabase
          .from('user_roles').select('role').eq('user_id', u.id).eq('role', 'teacher').maybeSingle();
        teacherFlag = !!roleRow;
      }
      void logActivity('login', '/auth', { teacher: teacherFlag, admin: adminStatus });
    }
    return { error: error as Error | null, isAdmin: adminStatus, isTeacher: teacherFlag };
  };

  const signInAsGuest = async () => {
    const { error } = await supabase.auth.signInAnonymously();
    if (!error) {
      const { data: { user: guestUser } } = await supabase.auth.getUser();
      if (guestUser) {
        await supabase.from('guest_sessions').insert({ guest_user_id: guestUser.id });
      }
    }
    return { error: error as Error | null };
  };

  const convertGuestToUser = async (email: string, password: string) => {
    const { error } = await supabase.auth.updateUser({ email, password });
    if (!error && user) {
      await supabase.from('profiles').update({ email }).eq('user_id', user.id);
    }
    return { error: error as Error | null };
  };


  const signOut = async () => {
    localStorage.removeItem(SESSION_PERSIST_KEY);
    // Clear ALL user-scoped persisted data so sensitive academic content
    // (essay drafts, GPA, target colleges, bookmarks, planner, scholarships,
    // monthly focus) is not left behind on shared devices.
    try {
      // Both copies: the persisted one on disk and the live one in memory.
      // Removing only the first left every fetched row still readable by the
      // next account to sign in on this tab without a reload.
      clearUserCaches();
      // Fixed keys
      [
        'pathforge_profile',
        'pathforge_bookmarks',
        'pathforge_weekly_planner',
        'pf-scholarship-bookmarks',
        'pf-scholarship-checklist',
        'pathforge_completed_activities',
        'pf_testprep_sat_v1',
        'pathforge_monthly_focus_v1',
      ].forEach((k) => {
        try { localStorage.removeItem(k); } catch { /* ignore */ }
      });
      // Prefixed keys (drafts, monthly focus, Zen notes / plan / focus log)
      Object.keys(localStorage)
        .filter((k) => k.startsWith('pf:draft:') || k.startsWith('pf:monthly') || k.startsWith('pf-zen-'))
        .forEach((k) => {
          try { localStorage.removeItem(k); } catch { /* ignore */ }
        });
    } catch {
      /* ignore */
    }
    // Stores that keep a copy in memory (Test Prep) drop it on this event.
    try { window.dispatchEvent(new Event('pf:signed-out')); } catch { /* ignore */ }
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setOnboardingData(null);
    setOnboardingCompleted(false);
    setProfile(null);
    setIsAdmin(false);
    setIsTeacher(false);
    setTeacherProfile(null);
  };

  // Memoize the context value so consumers don't re-render on every parent
  // re-render — this context sits at the app root and is read by dozens of
  // components, so a fresh object each render was cascading through the tree.
  const value = useMemo<AuthContextType>(() => ({
    user, session, loading, roleLoading, isGuest, isAdmin, isTeacher, isEmailVerified, teacherProfile,
    profile, onboardingData, onboardingCompleted,
    signUp, signIn, signInAsGuest, convertGuestToUser, signOut,
    refreshOnboardingData, refreshTeacherStatus, refreshProfile, resendVerificationEmail, checkAdminStatus,
  }), [
    user, session, loading, roleLoading, isGuest, isAdmin, isTeacher, isEmailVerified,
    teacherProfile, profile, onboardingData, onboardingCompleted,
  ]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
