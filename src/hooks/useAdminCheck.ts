import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export function useAdminCheck() {
  const { user } = useAuth();
  // The answer is kept with the user it was computed for. A plain loading flag
  // reads "done, not an admin" for the render in which the user first arrives,
  // before the check for them has even started, and the admin panel redirects
  // a real admin away on that one render.
  const [result, setResult] = useState<{ userId: string | null; isAdmin: boolean }>({
    userId: null,
    isAdmin: false,
  });

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    async function checkAdminStatus(userId: string) {
      let isAdmin = false;
      try {
        const { data, error } = await supabase.rpc('is_admin');
        if (error) console.error('Error checking admin status:', error);
        else isAdmin = data === true;
      } catch (err) {
        console.error('Error checking admin status:', err);
      }
      if (!cancelled) setResult({ userId, isAdmin });
    }

    void checkAdminStatus(user.id);
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user) return { isAdmin: false, loading: false };
  const checked = result.userId === user.id;
  return { isAdmin: checked && result.isAdmin, loading: !checked };
}
