import type { ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Building2, School, type LucideIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useSiteLogo } from "@/lib/siteLogo";
import { isSchoolish, orgNameOf, useOrgDomain } from "@/lib/orgLogo";
import { cn } from "@/lib/utils";
import { str, type LoggedEntry, type RecordKind } from "@/lib/outcomesRecord";
import { KIND_ICON } from "@/components/outcomes/record/kindIcons";

/**
 * Pieces every card on the Outcomes profile shares.
 *
 * The page is laid out the way a LinkedIn profile is: white cards with a
 * hairline edge and small corners on a grey page, a 20px section title with
 * its controls on the right, a square logo beside each entry, thin dividers
 * between entries, and a full-width "Show all" footer.
 */

/** A profile card: square-ish corners, a hairline edge, no hover lift. */
export const PROFILE_CARD =
  "rounded-lg border-0 shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_2px_3px_rgb(0_0_0/0.04)] hover:shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_2px_3px_rgb(0_0_0/0.04)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.09)] dark:hover:shadow-[0_0_0_1px_rgb(255_255_255/0.09)]";

/** A profile card that rises into place once, when it first scrolls into view. */
export function ProfileCard({
  children,
  className,
  delay = 0,
  id,
  labelledBy,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  id?: string;
  labelledBy?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.section
      id={id}
      aria-labelledby={labelledBy}
      className="scroll-mt-24"
      initial={reduced ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -6% 0px" }}
      transition={{ type: "spring", stiffness: 260, damping: 32, mass: 0.9, delay }}
    >
      <Card className={cn(PROFILE_CARD, className)}>{children}</Card>
    </motion.section>
  );
}

/** A card's title row, with its controls on the right. */
export function CardHeading({
  id,
  title,
  sub,
  children,
}: {
  id: string;
  title: string;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="text-[20px] font-semibold leading-[1.25] tracking-[-0.01em]">
          {title}
        </h2>
        {sub && <div className="mt-0.5 text-[14px] leading-snug text-muted-foreground">{sub}</div>}
      </div>
      {children && <div className="-mr-2 -mt-1 flex shrink-0 items-center gap-1">{children}</div>}
    </div>
  );
}

// --- Logos ------------------------------------------------------------------------

/** The placeholder drawn where an organisation has no logo: a school, a building, or what the entry is. */
function placeholderIcon(kind: RecordKind, name: string): LucideIcon {
  if (name && isSchoolish(name)) return School;
  if (kind === "work" || kind === "leadership" || kind === "activity") return Building2;
  return KIND_ICON[kind];
}

const LOGO_BOX = { xs: 24, sm: 32, md: 40, lg: 48, xl: 56 } as const;

/**
 * An organisation's square, where LinkedIn puts a company logo.
 *
 * The logo is found from the name alone (see `lib/orgLogo`); until it loads,
 * and when there is none, a quiet grey square with an outline of what the
 * entry is (a building, a school, a trophy) stands in, as LinkedIn's grey
 * building does. The logo fades in over it.
 */
export function OrgLogo({
  name,
  kind,
  explicit,
  link,
  size = "lg",
  className,
}: {
  name: string;
  kind: RecordKind;
  explicit?: unknown;
  link?: string;
  size?: keyof typeof LOGO_BOX;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const { onboardingData } = useAuth();
  const { domain } = useOrgDomain({ name, explicit, link, school: onboardingData?.high_school_name });
  const logo = useSiteLogo(domain);
  const px = LOGO_BOX[size];
  const Icon = placeholderIcon(kind, name);

  return (
    <Avatar
      aria-hidden
      className={cn("shrink-0 self-start rounded-[4px]", className)}
      style={{ width: px, height: px }}
    >
      <AnimatePresence initial={false}>
        {logo.src && (
          <motion.span
            key={logo.src}
            className="absolute inset-0 z-10"
            initial={reduced ? false : { opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          >
            <AvatarImage src={logo.src} alt="" referrerPolicy="no-referrer" className="bg-white object-contain" />
          </motion.span>
        )}
      </AnimatePresence>
      <AvatarFallback delayMs={0} className="rounded-[4px] bg-[#e9e5df] text-[#8c8c8c] dark:bg-[#38434f] dark:text-[#a3acb5]">
        <Icon style={{ width: px * 0.5, height: px * 0.5 }} strokeWidth={1.6} />
      </AvatarFallback>
    </Avatar>
  );
}

/** The logo square for one entry. */
export function EntryLogo({
  entry,
  size = "lg",
  className,
}: {
  entry: LoggedEntry;
  size?: keyof typeof LOGO_BOX;
  className?: string;
}) {
  return (
    <OrgLogo
      name={orgNameOf(entry)}
      kind={entry.spec.id}
      explicit={entry.row.orgDomain}
      link={str(entry.row, "link").trim()}
      size={size}
      className={className}
    />
  );
}
