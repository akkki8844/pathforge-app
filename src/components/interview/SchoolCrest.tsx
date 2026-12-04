/**
 * A school's mark.
 *
 * University logos are not distributable assets — we can't ship 45 trademarked
 * crests in `public/` — so this fetches them from public logo endpoints and
 * degrades through them. The last stop is a monogram built from the school's
 * own brand colour, which always renders, never 404s, and looks deliberate
 * rather than broken. That last property is the point: a grey box where a crest
 * should be reads as a bug, and this page is the first thing a student sees.
 */
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useSiteLogo } from "@/lib/siteLogo";
import type { SchoolInterviewProfile } from "@/lib/interview/types";

/*
 * The crest comes from the shared resolver in src/lib/siteLogo.ts. It judges
 * each source by the size of what loaded, which is the one runtime check
 * available: none of the services send CORS headers, so a placeholder that
 * loads (Google's grey globe, DuckDuckGo's grey square) can't be read back and
 * recognised, but it can be recognised by being tiny.
 */

function initials(name: string): string {
  const words = name
    .replace(/\b(the|of|at|university|college|institute|school)\b/gi, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return name.slice(0, 2).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function SchoolCrest({
  school,
  size = 44,
  className,
  rounded = "rounded-xl",
}: {
  school: Pick<SchoolInterviewProfile, "name" | "shortName" | "domain" | "color">;
  size?: number;
  className?: string;
  rounded?: string;
}) {
  const logo = useSiteLogo(school.domain);
  const [failed, setFailed] = useState(false);

  // A different school in the same slot must not inherit the old one's failure.
  useEffect(() => { setFailed(false); }, [school.domain]);

  const src = failed ? null : logo.src;

  if (logo.status === "loading" && !failed) {
    return (
      <span
        aria-hidden
        style={{ width: size, height: size }}
        className={cn("inline-flex shrink-0 bg-muted shadow-sm ring-1 ring-black/10", rounded, className)}
      />
    );
  }

  if (!src) {
    return (
      <span
        aria-hidden
        style={{ width: size, height: size, backgroundColor: school.color }}
        className={cn(
          "inline-flex shrink-0 items-center justify-center font-display font-bold tracking-tight text-white shadow-sm ring-1 ring-black/10",
          rounded,
          className,
        )}
      >
        <span style={{ fontSize: Math.max(11, size * 0.38) }}>{initials(school.name)}</span>
      </span>
    );
  }

  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden bg-white shadow-sm ring-1 ring-black/10",
        rounded,
        className,
      )}
    >
      <img
        src={src}
        alt=""
        aria-hidden
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-contain p-1"
      />
    </span>
  );
}
