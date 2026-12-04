/**
 * AuroraBackdrop
 * The shared backdrop behind every app page: the landing's light grey desk
 * with its fine dot grid (aq-desk in src/theme/aqua.css), a graphite desk in
 * dark mode. Glass pieces (navbar capsules, docks, menus) blur it, so it is
 * what gives them their texture.
 */
export function AuroraBackdrop() {
  return <div aria-hidden className="aq-desk pointer-events-none fixed inset-0 z-0" />;
}
