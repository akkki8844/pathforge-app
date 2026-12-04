import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ArrowUpRight, BadgeCheck, MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BrandLogo, domainFromUrl } from "@/components/BrandLogo";
import { EASE_OUT_EXPO } from "@/lib/motion";
import { safeExternalUrl } from "@/lib/safeUrl";
import { cn } from "@/lib/utils";
import { formatMonth, num, str, type LoggedEntry, type RecordKind } from "@/lib/outcomesRecord";
import {
  itemsOf,
  SECTION_NOUN,
  shortDuration,
  type ProfileItem,
  type ProfileSection as Section,
} from "@/lib/outcomesProfile";
import { SectionAddButton } from "@/components/outcomes/record/AddMenu";
import { CardHeading, EntryLogo, ProfileCard } from "./parts";

/**
 * One section of the profile as its own card, the way LinkedIn sets
 * Experience: the organisation's logo beside each entry, the title, the
 * organisation, the dates and how long, then what came of it and the
 * description. Roles at the same organisation sit under it with a line
 * joining them. Long sections show their first few and open the rest in place
 * from a full-width "Show all" footer.
 */

export interface EntryActions {
  onEdit: (entry: LoggedEntry) => void;
  onDelete: (entry: LoggedEntry) => void;
  onToggleFeatured: (entry: LoggedEntry) => void;
}

export interface ProfileSectionProps extends EntryActions {
  section: Section;
  entries: LoggedEntry[];
  freshId: string | null;
  onAdd: (kind: RecordKind) => void;
}

/** Items shown before "Show all". */
const FIRST = 3;

const ids = (item: ProfileItem) => (item.type === "entry" ? [item.entry.id] : item.entries.map((e) => e.id));

export function ProfileSection({ section, entries, freshId, onAdd, ...actions }: ProfileSectionProps) {
  const reduced = useReducedMotion();
  const items = useMemo(() => itemsOf(entries), [entries]);
  const [open, setOpen] = useState(false);
  // Within a one-kind section, naming the kind on every entry is noise.
  const showKind = section.kinds.length > 1;

  const head = items.slice(0, FIRST);
  const rest = items.slice(FIRST);
  // An entry the page is jumping to (or one just saved) is never left folded away.
  const holdsFresh = freshId !== null && rest.some((item) => ids(item).includes(freshId));
  useEffect(() => {
    if (holdsFresh) setOpen(true);
  }, [holdsFresh]);

  const titleId = `section-${section.id}-title`;
  const row = (item: ProfileItem) => (
    <li
      key={item.key}
      className="relative before:absolute before:left-16 before:right-0 before:top-0 before:h-px before:bg-border before:content-[''] first:before:hidden"
    >
      {item.type === "entry" ? (
        <EntryRow entry={item.entry} fresh={item.entry.id === freshId} showKind={showKind} {...actions} />
      ) : (
        <GroupRow item={item} freshId={freshId} showKind={showKind} {...actions} />
      )}
    </li>
  );

  return (
    <ProfileCard id={`section-${section.id}`} labelledBy={titleId} className="overflow-hidden">
      <div className="px-4 pt-5 sm:px-6">
        <CardHeading id={titleId} title={section.title}>
          <SectionAddButton section={section} onAdd={onAdd} />
        </CardHeading>
      </div>

      <ul className="px-4 pb-1 sm:px-6">
        {head.map(row)}
        <AnimatePresence initial={false}>
          {open && rest.length > 0 && (
            <motion.li
              key="rest"
              className="relative overflow-hidden before:absolute before:left-16 before:right-0 before:top-0 before:h-px before:bg-border before:content-['']"
              initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: 0.42, ease: EASE_OUT_EXPO }}
            >
              <ul>{rest.map(row)}</ul>
            </motion.li>
          )}
        </AnimatePresence>
      </ul>

      {rest.length > 0 && (
        <Button
          variant="ghost"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="group h-11 w-full gap-1.5 rounded-none border-t border-border text-[15px] font-semibold text-muted-foreground shadow-none hover:bg-muted/60 hover:text-foreground"
        >
          {open ? "Show less" : `Show all ${entries.length} ${SECTION_NOUN[section.id] ?? "entries"}`}
          <motion.span
            aria-hidden
            className="inline-flex"
            animate={{ rotate: open ? -90 : 0 }}
            transition={{ type: "spring", stiffness: 400, damping: 28 }}
          >
            <ArrowRight className="!size-[18px] transition-transform duration-200 group-hover:translate-x-0.5" />
          </motion.span>
        </Button>
      )}
    </ProfileCard>
  );
}

// --- Several roles at one organisation ----------------------------------------

function GroupRow({
  item,
  freshId,
  showKind,
  ...actions
}: {
  item: Extract<ProfileItem, { type: "group" }>;
  freshId: string | null;
  showKind: boolean;
} & EntryActions) {
  const n = item.entries.length;
  return (
    <div className="flex gap-4 pb-4 pt-4">
      <EntryLogo entry={item.entries[0]} />
      <div className="min-w-0 flex-1">
        <h3 className="text-[16px] font-semibold leading-[1.35]">{item.organization}</h3>
        <p className="mt-0.5 text-[14px] leading-snug text-muted-foreground">
          {n} roles{item.span ? ` \u00b7 ${item.span}` : ""}
        </p>
        <ol className="mt-1">
          {item.entries.map((entry, i) => (
            <li key={entry.id} className="relative">
              {/* The line LinkedIn draws from role to role, centred under the logo. */}
              <span aria-hidden className="absolute left-[-44px] top-[22px] h-2 w-2 rounded-full bg-muted-foreground/45" />
              {i < n - 1 && (
                <span aria-hidden className="absolute bottom-[-22px] left-[-40.5px] top-[30px] w-px bg-border" />
              )}
              <EntryRow entry={entry} fresh={entry.id === freshId} showKind={showKind} nested {...actions} />
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

// --- One entry -------------------------------------------------------------------

const MORE_AT = 220;

const LEVEL: Record<string, string> = {
  school: "School level",
  regional: "Regional",
  state: "State",
  national: "National",
  international: "International",
};

/** "Nov 2025 - Present", or the free-text duration older entries carry. */
function datesOf(entry: LoggedEntry): string {
  const { row } = entry;
  const start = formatMonth(str(row, "startDate"));
  const end = formatMonth(str(row, "endDate"));
  const ongoing = row.ongoing === true;
  if (start && ongoing) return `${start} \u2013 Present`;
  if (start && end && start !== end) return `${start} \u2013 ${end}`;
  if (start || end) return start || end;
  if (ongoing) return "Present";
  return str(row, "duration").trim();
}

const EntryRow = memo(function EntryRow({
  entry,
  fresh,
  showKind,
  nested = false,
  onEdit,
  onDelete,
  onToggleFeatured,
}: {
  entry: LoggedEntry;
  fresh: boolean;
  showKind: boolean;
  /** A role inside an organisation group: no mark, no organisation line. */
  nested?: boolean;
} & EntryActions) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const { spec, row } = entry;

  useEffect(() => {
    if (!fresh) return;
    // Wait a beat: the entry may be opening out of a folded section.
    const t = window.setTimeout(
      () => ref.current?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" }),
      120,
    );
    return () => window.clearTimeout(t);
  }, [fresh, reduced]);

  const title = str(row, spec.titleKey).trim();
  const organization = str(row, "organization").trim();
  const description = str(row, "description").trim();
  const outcome = spec.outcomeKey ? str(row, spec.outcomeKey).trim() : "";
  const link = safeExternalUrl(str(row, "link").trim());
  const verified = str(row, "evidenceState") === "verified";
  const featured = row.featured === true;
  const dates = datesOf(entry);
  const tenure = shortDuration(entry);

  const subtitle = [
    nested ? "" : organization,
    spec.id === "certification" ? str(row, "result").trim() : "",
    spec.id === "research" || spec.id === "publication" ? str(row, "venue").trim() : "",
    spec.id === "portfolio" ? str(row, "platform").trim() : "",
    showKind ? spec.label : "",
  ].filter(Boolean);

  const facts = [
    LEVEL[str(row, "level")] && spec.id !== "certification" ? LEVEL[str(row, "level")] : "",
    num(row, "hours") > 0 ? `${num(row, "hours").toLocaleString()} hours` : "",
    num(row, "teamSize") > 0 ? `Led a team of ${num(row, "teamSize")}` : "",
    spec.id === "research" || spec.id === "publication" ? str(row, "role").trim() : "",
  ].filter(Boolean);

  // One quiet line: when, for how long, and the plain facts.
  const meta = [dates, tenure, ...facts].filter(Boolean).join(" \u00b7 ");

  const long = description.length > MORE_AT;
  const shownText = long && !open ? description.slice(0, MORE_AT).replace(/\s+\S*$/, "") : description;
  const name = title || spec.label;
  const split = title.lastIndexOf(" ");
  const head = split > 0 ? title.slice(0, split + 1) : "";
  const last = split > 0 ? title.slice(split + 1) : title;

  return (
    <article
      ref={ref}
      id={`entry-${entry.id}`}
      className={cn("relative flex scroll-mt-28 gap-4", nested ? "pt-4" : "py-4")}
    >
      {fresh && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute -inset-x-3 inset-y-1.5 rounded-xl bg-primary/10"
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.2 : 2.2, delay: reduced ? 1.2 : 0.5, ease: "easeOut" }}
        />
      )}

      {!nested && <EntryLogo entry={entry} />}

      <div className="relative min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3
              className={cn(
                "text-[16px] font-semibold leading-[1.35]",
              )}
            >
              <button
                type="button"
                onClick={() => onEdit(entry)}
                className="rounded-sm text-left decoration-foreground/30 underline-offset-[3px] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {title ? (
                  <>
                    {head}
                    {/* The last word and the tick travel together, so the tick
                        never wraps onto a line of its own. */}
                    <span className="whitespace-nowrap">
                      {last}
                      {verified && (
                        <span title="Verified" className="ml-1.5 inline-flex -translate-y-px align-middle text-primary">
                          <BadgeCheck className="h-[18px] w-[18px]" aria-hidden />
                          <span className="sr-only">, verified</span>
                        </span>
                      )}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">Untitled {spec.label.toLowerCase()}</span>
                )}
              </button>
            </h3>
            {subtitle.length > 0 && (
              <p className="mt-px text-[14px] leading-snug text-foreground">{subtitle.join(" \u00b7 ")}</p>
            )}
            {meta && <p className="mt-px text-[14px] leading-snug tabular-nums text-muted-foreground">{meta}</p>}
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="-mr-2 -mt-1.5 h-9 w-9 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
                aria-label={`Options for ${name}`}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="rec-scope w-52">
              <DropdownMenuItem onSelect={() => onEdit(entry)}>
                <Pencil className="mr-2 h-4 w-4" />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onToggleFeatured(entry)}>
                {featured ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}
                {featured ? "Remove from Featured" : "Feature on profile"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onDelete(entry)} className="text-destructive focus:text-destructive">
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {outcome && (
          <p className="mt-2 text-[14px] leading-[1.5] text-foreground">
            <span className="font-semibold text-foreground">{spec.outcomeLabel}:</span>{" "}
            {outcome}
          </p>
        )}

        {description && (
          <p className="mt-2 max-w-[68ch] whitespace-pre-line text-[14px] leading-[1.5] text-foreground/90">
            {shownText}
            {long && (
              <>
                {!open && "\u2026"}
                <button
                  type="button"
                  onClick={() => setOpen((o) => !o)}
                  aria-expanded={open}
                  className="ml-1 rounded-sm font-semibold text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {open ? "less" : "more"}
                </button>
              </>
            )}
          </p>
        )}

        {link && (
          <a
            href={link}
            target="_blank"
            rel="noreferrer noopener"
            className="group/link mt-3 inline-flex h-8 max-w-full items-center gap-2 rounded-md border border-border bg-card pl-2 pr-3 text-[14px] font-semibold transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandLogo name={domainFromUrl(link) ?? "link"} url={link} size={18} className="rounded-[4px]" />
            <span className="min-w-0 truncate">{domainFromUrl(link) ?? link}</span>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover/link:-translate-y-0.5 group-hover/link:translate-x-0.5" />
          </a>
        )}
      </div>
    </article>
  );
});
