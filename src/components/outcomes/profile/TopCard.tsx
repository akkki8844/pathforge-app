import { AnimatePresence, motion } from "framer-motion";
import { Camera, ImageIcon, Linkedin, Loader2, MoreHorizontal, Pencil } from "lucide-react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PathforgeAvatar } from "@/components/avatar/PathforgeAvatar";
import { photoUrlOf } from "@/lib/avatars";
import { str, type LoggedEntry, type RecordKind } from "@/lib/outcomesRecord";
import { orgNameOf } from "@/lib/orgLogo";
import { AddEntryButton } from "@/components/outcomes/record/AddMenu";
import { BannerArt, bannerPreset } from "./banners";
import { EntryLogo, OrgLogo, ProfileCard } from "./parts";

/**
 * The top of the profile, as LinkedIn sets it: the cover, the picture over
 * its lower edge, the name, a headline from what the student is doing now,
 * one grey line of details, a blue count, and the actions as pills. On wide
 * screens the current organisation and the school sit to the right, each
 * with its logo.
 *
 * The picture is not a control here: it is changed in Settings, once, for
 * the whole app.
 */

export interface TopCardProps {
  name: string;
  avatarStored: string | null | undefined;
  seed: string;
  headline: string | null;
  /** Grade, target and test, each a short phrase. */
  facts: string[];
  school: string | null;
  /** The role the headline comes from, for its organisation's logo. */
  current: LoggedEntry | null;
  entries: number;
  since: number | null;
  banner: string;
  onEditBanner: () => void;
  onEditDetails: () => void;
  onAdd: (kind: RecordKind) => void;
  onImportLinkedIn: () => void;
  linkedinLoading: boolean;
  onJump: (entry: LoggedEntry) => void;
}

export function TopCard({
  name,
  avatarStored,
  seed,
  headline,
  facts,
  school,
  current,
  entries,
  since,
  banner,
  onEditBanner,
  onEditDetails,
  onAdd,
  onImportLinkedIn,
  linkedinLoading,
  onJump,
}: TopCardProps) {
  const reduced = useReducedMotion();
  const coverPhoto = photoUrlOf(banner);
  const currentOrg = current ? orgNameOf(current) : "";

  return (
    <ProfileCard className="overflow-hidden" labelledBy="profile-name">
      {/* Cover */}
      <div className="relative aspect-[4/1] min-h-[96px] overflow-hidden bg-muted">
        <AnimatePresence initial={false}>
          <motion.div
            key={banner}
            className="absolute inset-0"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.03 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            {coverPhoto ? (
              <img src={coverPhoto} alt="" aria-hidden decoding="async" className="h-full w-full object-cover" />
            ) : (
              <BannerArt preset={bannerPreset(banner)} className="h-full w-full" />
            )}
          </motion.div>
        </AnimatePresence>
        <span aria-hidden className="absolute inset-0 hidden bg-black/20 dark:block" />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              onClick={onEditBanner}
              aria-label="Edit cover image"
              className="absolute right-3 top-3 h-9 w-9 rounded-full border-0 bg-white text-primary shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_2px_6px_rgb(0_0_0/0.12)] hover:bg-white hover:text-primary/80 sm:right-4 sm:top-4"
            >
              <Camera className="!size-[18px]" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Edit cover image</TooltipContent>
        </Tooltip>
      </div>

      <div className="relative flow-root px-4 pb-5 sm:px-6 sm:pb-6">
        {/* Picture, over the cover's lower edge. */}
        <motion.div
          className="-mt-[52px] w-fit sm:-mt-[92px]"
          initial={reduced ? false : { opacity: 0, scale: 0.9, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 26, delay: 0.08 }}
        >
          <PathforgeAvatar
            stored={avatarStored}
            seed={seed}
            name={name}
            className="h-[104px] w-[104px] rounded-full border-4 border-card bg-card sm:h-[152px] sm:w-[152px]"
          />
        </motion.div>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={onEditDetails}
              aria-label="Edit intro"
              className="absolute right-2 top-2 h-10 w-10 rounded-full text-muted-foreground hover:text-foreground sm:right-4 sm:top-3"
            >
              <Pencil className="!size-5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Edit intro</TooltipContent>
        </Tooltip>

        <div className="mt-3 grid gap-4 md:grid-cols-[minmax(0,1fr)_12.5rem] md:gap-6">
          <div className="min-w-0">
            <h1 id="profile-name" className="break-words text-[24px] font-semibold leading-[1.25] tracking-[-0.01em]">
              {name}
            </h1>
            <p className="mt-0.5 text-[16px] leading-[1.4] text-foreground">
              {headline ?? <span className="text-muted-foreground">Add a role you hold now and it shows here</span>}
            </p>
            <p className="mt-2 text-[14px] leading-snug text-muted-foreground">
              {facts.join(" \u00b7 ") || "Grade, goals and tests"}
              <span aria-hidden>{" \u00b7 "}</span>
              <button
                type="button"
                onClick={onEditDetails}
                className="rounded-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {facts.length ? "Details" : "Add details"}
              </button>
            </p>
            <p className="mt-2 text-[14px] font-semibold text-primary">
              {entries.toLocaleString()} {entries === 1 ? "entry" : "entries"} on record
              {since !== null && <span className="font-normal text-muted-foreground">{` \u00b7 since ${since}`}</span>}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <AddEntryButton
                onAdd={onAdd}
                className="h-8 rounded-full px-4 text-[15px] font-semibold shadow-none"
              />
              <Button
                variant="outline"
                onClick={onImportLinkedIn}
                disabled={linkedinLoading}
                className="h-8 gap-1.5 rounded-full border-primary px-4 text-[15px] font-semibold text-primary shadow-none hover:bg-primary/[0.08] hover:text-primary"
              >
                {linkedinLoading ? <Loader2 className="animate-spin" /> : <Linkedin />}
                <span className="hidden min-[420px]:inline">Import from LinkedIn</span>
                <span className="min-[420px]:hidden">Import</span>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    className="h-8 gap-1.5 rounded-full border-foreground/40 px-4 text-[15px] font-semibold text-foreground/75 shadow-none hover:border-foreground/60 hover:bg-muted hover:text-foreground"
                  >
                    <MoreHorizontal className="sm:hidden" />
                    <span className="hidden sm:inline">More</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="rec-scope w-56">
                  <DropdownMenuItem onSelect={onEditDetails}>
                    <Pencil className="mr-2 h-4 w-4" />
                    Edit grade and goals
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={onEditBanner}>
                    <ImageIcon className="mr-2 h-4 w-4" />
                    Change cover image
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {(current || school) && (
            <ul className="hidden min-w-0 flex-col gap-3 pt-1 md:flex">
              {current && (
                <li>
                  <button
                    type="button"
                    onClick={() => onJump(current)}
                    className="group flex w-full items-center gap-2.5 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <EntryLogo entry={current} size="sm" />
                    <span className="line-clamp-2 text-[14px] font-semibold leading-snug group-hover:text-primary group-hover:underline">
                      {currentOrg || str(current.row, current.spec.titleKey)}
                    </span>
                  </button>
                </li>
              )}
              {school && (
                <li className="flex items-center gap-2.5">
                  <OrgLogo name={school} kind="activity" size="sm" />
                  <span className="line-clamp-2 text-[14px] font-semibold leading-snug">{school}</span>
                </li>
              )}
            </ul>
          )}
        </div>
      </div>
    </ProfileCard>
  );
}
