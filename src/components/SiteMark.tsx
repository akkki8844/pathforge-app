import { useState } from "react";
import { useSiteLogo } from "@/lib/siteLogo";

/**
 * A small site icon beside a name that is already written out, as in the
 * landing-page marquees. When no real icon exists it renders nothing, because
 * the name next to it already says what the icon would have.
 */
export function SiteMark({
  domain,
  size,
  alt = "",
  className,
}: {
  domain: string;
  size: number;
  alt?: string;
  className?: string;
}) {
  const logo = useSiteLogo(domain);
  const [failed, setFailed] = useState(false);
  if (!logo.src || failed) {
    // Holds the slot while the lookup runs, so names don't shuffle sideways
    // when their icons arrive.
    return logo.status === "loading" ? <span aria-hidden style={{ width: size, height: size }} className={className} /> : null;
  }
  return (
    <img
      src={logo.src}
      alt={alt}
      width={size}
      height={size}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
