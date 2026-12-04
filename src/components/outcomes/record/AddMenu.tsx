import { ChevronDown, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { specOf, type RecordKind } from "@/lib/outcomesRecord";
import { PROFILE_SECTIONS, type ProfileSection } from "@/lib/outcomesProfile";
import { KindMark } from "./KindMark";

/** One kind as a menu row: its mark, its name, and what belongs under it. */
function KindItem({ kind, onAdd }: { kind: RecordKind; onAdd: (kind: RecordKind) => void }) {
  const spec = specOf(kind);
  return (
    <DropdownMenuItem onSelect={() => onAdd(kind)} className="gap-3 rounded-md py-2">
      <KindMark kind={kind} size="sm" />
      <span className="min-w-0">
        <span className="block text-[14px] font-medium leading-tight">{spec.label}</span>
        <span className="mt-0.5 block truncate text-[13px] leading-snug text-muted-foreground">{spec.hint}</span>
      </span>
    </DropdownMenuItem>
  );
}

/** Every kind, under the section it is filed in. */
function AddMenuItems({ onAdd }: { onAdd: (kind: RecordKind) => void }) {
  return (
    <>
      {PROFILE_SECTIONS.map((section, i) => (
        <DropdownMenuGroup key={section.id}>
          {i > 0 && <DropdownMenuSeparator />}
          <DropdownMenuLabel className="pb-1 pt-2 text-[13px] font-medium text-muted-foreground">
            {section.title}
          </DropdownMenuLabel>
          {section.kinds.map((kind) => (
            <KindItem key={kind} kind={kind} onAdd={onAdd} />
          ))}
        </DropdownMenuGroup>
      ))}
    </>
  );
}

export function AddEntryButton({
  onAdd,
  className,
}: {
  onAdd: (kind: RecordKind) => void;
  className?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className={cn("group gap-2", className)}>
          <Plus />
          Add to profile
          <ChevronDown className="transition-transform duration-200 group-data-[state=open]:rotate-180" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="rec-scope max-h-[min(70vh,540px)] w-[20rem] overflow-y-auto"
      >
        <AddMenuItems onAdd={onAdd} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The add control on a section: straight to the form, or a short menu of its kinds. */
export function SectionAddButton({
  section,
  onAdd,
}: {
  section: ProfileSection;
  onAdd: (kind: RecordKind) => void;
}) {
  const button = (
    <Button
      variant="ghost"
      size="icon"
      className="h-10 w-10 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
      aria-label={`Add to ${section.title}`}
      onClick={section.kinds.length === 1 ? () => onAdd(section.kinds[0]) : undefined}
    >
      <Plus className="!size-5" />
    </Button>
  );

  if (section.kinds.length === 1) return button;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="rec-scope w-72">
        {section.kinds.map((kind) => (
          <KindItem key={kind} kind={kind} onAdd={onAdd} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
