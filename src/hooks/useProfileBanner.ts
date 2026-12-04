import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { photoUrlOf } from "@/lib/avatars";
import { BANNER_PRESETS, DEFAULT_BANNER } from "@/components/outcomes/profile/banners";

/**
 * The cover across the top of the Outcomes profile: a preset id, or
 * `photo:<url>` for a picture the student uploaded.
 *
 * Kept in the account's user metadata (`profile_banner`), so it follows the
 * student to any device without a new table. This browser keeps a copy too,
 * which is what shows where the account cannot store it (the sandbox).
 */

const KEY = "pf-profile-banner";

function valid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (BANNER_PRESETS.some((b) => b.id === value) || photoUrlOf(value) !== null)
  );
}

function readLocal(uid: string): string | null {
  try {
    const v = localStorage.getItem(`${KEY}:${uid}`);
    return valid(v) ? v : null;
  } catch {
    return null;
  }
}

export function useProfileBanner() {
  const { user } = useAuth();
  const uid = user?.id ?? "";
  const remote = (user?.user_metadata as Record<string, unknown> | undefined)?.profile_banner;
  const [value, setValue] = useState<string>(() => (valid(remote) ? remote : readLocal(uid) ?? DEFAULT_BANNER));

  // A different account, or the account's metadata arriving after the first paint.
  useEffect(() => {
    setValue(valid(remote) ? remote : readLocal(uid) ?? DEFAULT_BANNER);
  }, [uid, remote]);

  const set = useCallback(
    async (next: string): Promise<boolean> => {
      if (!valid(next)) return false;
      setValue(next);
      try {
        localStorage.setItem(`${KEY}:${uid}`, next);
      } catch {
        // Storage full or blocked: the account copy below still saves it.
      }
      const { error } = await supabase.auth.updateUser({ data: { profile_banner: next } });
      return !error;
    },
    [uid],
  );

  return { banner: value, setBanner: set };
}
