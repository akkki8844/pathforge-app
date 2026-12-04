import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { KindMark } from "@/components/outcomes/record/KindMark";
import { OrgField } from "./OrgField";
import {
  blankEntry,
  durationFrom,
  KIND_SPECS,
  num,
  specOf,
  str,
  type EntryRow,
  type FieldSpec,
  type KindSpec,
  type LoggedEntry,
  type RecordKind,
} from "@/lib/outcomesRecord";
import { sectionOf } from "@/lib/outcomesProfile";
import type { EvidenceState } from "@/hooks/useOutcomesData";

/**
 * The form that logs one thing.
 *
 * One form for both directions: a blank draft when the student logs something
 * new, the entry's own row when they edit one. It holds its draft locally and
 * writes once, on Save, so half a title never reaches the database and the
 * record never saves on every keystroke the way the inline editor did.
 *
 * It renders inside a `SheetContent`, which unmounts on close, so every open
 * starts from a fresh draft without any reset code.
 *
 * Which fields exist is the kind spec's business (`outcomesRecord`). Nothing
 * here knows which profile list an entry is stored in beyond handing the
 * finished row back with its host.
 */

const PROOF_OPTIONS: { value: EvidenceState; label: string }[] = [
  { value: "not_started", label: "No proof yet" },
  { value: "in_progress", label: "Gathering proof" },
  { value: "evidence_submitted", label: "Proof submitted" },
  { value: "verified", label: "Verified" },
];

function newId(): string {
  return Math.random().toString(36).substring(2, 9);
}

function FieldLabel({ children, htmlFor }: { children: string; htmlFor: string }) {
  return (
    <Label
      htmlFor={htmlFor}
      className="text-[14px] font-medium text-foreground"
    >
      {children}
    </Label>
  );
}

export interface ComposerResult {
  spec: KindSpec;
  id: string;
  /** The whole row for a new entry, or the changed keys for an edit. */
  row: Record<string, unknown>;
  isNew: boolean;
}

export interface LogComposerProps {
  /** The entry being edited, or null to log something new. */
  entry: LoggedEntry | null;
  /** The kind to start on when logging something new. */
  startKind: RecordKind;
  onSave: (result: ComposerResult) => void;
  onDelete?: () => void;
  onCancel: () => void;
}

export function LogComposer({ entry, startKind, onSave, onDelete, onCancel }: LogComposerProps) {
  const isNew = entry === null;
  const [kind, setKind] = useState<RecordKind>(entry?.spec.id ?? startKind);
  const spec = specOf(kind);

  // The title is held apart from the rest of the draft because its key differs
  // by kind (`title`, `name`, `role`): switching kind should not lose what was
  // already typed.
  const [titleText, setTitleText] = useState(entry ? str(entry.row, entry.spec.titleKey) : "");
  const [draft, setDraft] = useState<Record<string, unknown>>(() =>
    entry ? { ...entry.row } : { ...spec.blank() }
  );
  const [touched, setTouched] = useState(false);

  const id = useMemo(() => entry?.id ?? newId(), [entry]);

  const row = draft as EntryRow;
  const set = (patch: Record<string, unknown>) => setDraft((d) => ({ ...d, ...patch }));

  const changeKind = (next: RecordKind) => {
    if (next === kind) return;
    const nextSpec = specOf(next);
    // Carry over what every kind shares; take the rest from the new kind.
    setDraft((d) => ({
      ...nextSpec.blank(),
      startDate: d.startDate,
      endDate: d.endDate,
      ongoing: d.ongoing,
      description: d.description,
      link: d.link,
      evidenceState: d.evidenceState ?? "not_started",
    }));
    setKind(next);
  };

  const setDates = (next: { startDate?: string; endDate?: string; ongoing?: boolean }) => {
    const startDate = next.startDate ?? str(row, "startDate");
    const ongoing = next.ongoing ?? draft.ongoing === true;
    const endDate = ongoing ? "" : (next.endDate ?? str(row, "endDate"));
    // The scorer and the resume read `duration` as text, so it is kept in step.
    const duration = durationFrom(startDate, endDate, ongoing);
    set({ startDate, endDate, ongoing, ...(duration ? { duration } : {}) });
  };

  const titleMissing = titleText.trim().length === 0;

  const submit = () => {
    setTouched(true);
    if (titleMissing) return;
    const finished: Record<string, unknown> = {
      ...draft,
      [spec.titleKey]: titleText.trim(),
    };
    if (isNew) {
      onSave({
        spec,
        id,
        isNew: true,
        row: { ...blankEntry(spec, id), ...finished, id },
      });
    } else {
      onSave({ spec, id, isNew: false, row: finished });
    }
  };

  /** Fields that name an organisation: these offer organisations, with logos, as the student types. */
  const isOrgField = (field: FieldSpec) =>
    field.key === "organization" ||
    field.key === "venue" ||
    field.key === "platform" ||
    (spec.id === "certification" && field.key === "result");

  const control = (field: FieldSpec) => {
    const inputId = `log-${field.key}`;
    if (isOrgField(field)) {
      return (
        <OrgField
          id={inputId}
          kind={kind}
          value={str(row, field.key)}
          domain={draft.orgDomain}
          placeholder={field.placeholder}
          onChange={(name, domain) => set({ [field.key]: name, orgDomain: domain })}
        />
      );
    }
    if (field.type === "textarea") {
      return (
        <Textarea
          id={inputId}
          className="mt-1.5 min-h-[104px] text-[15px] leading-relaxed"
          placeholder={field.placeholder}
          value={str(row, field.key)}
          onChange={(e) => set({ [field.key]: e.target.value })}
        />
      );
    }
    if (field.type === "select") {
      return (
        <Select value={str(row, field.key)} onValueChange={(v) => set({ [field.key]: v })}>
          <SelectTrigger id={inputId} className="mt-1.5 w-full min-w-0">
            <SelectValue placeholder={field.placeholder} />
          </SelectTrigger>
          <SelectContent className="rec-scope">
            {(field.options ?? []).map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }
    if (field.type === "number") {
      return (
        <Input
          id={inputId}
          className="mt-1.5"
          type="number"
          inputMode="numeric"
          min={0}
          placeholder={field.placeholder}
          value={num(row, field.key) || ""}
          onChange={(e) => set({ [field.key]: parseInt(e.target.value, 10) || 0 })}
        />
      );
    }
    return (
      <Input
        id={inputId}
        className="mt-1.5"
        placeholder={field.placeholder}
        value={str(row, field.key)}
        onChange={(e) => set({ [field.key]: e.target.value })}
      />
    );
  };

  const proof = (str(row, "evidenceState") || "not_started") as EvidenceState;

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <SheetHeader className="space-y-1.5 px-6 pt-6 text-left">
        <SheetTitle className="text-[22px] font-semibold leading-tight tracking-[-0.02em]">
          {isNew ? "New entry" : "Edit entry"}
        </SheetTitle>
        <SheetDescription className="text-[15px] leading-snug">
          {isNew
            ? `Filed under ${sectionOf(kind).title} on your record.`
            : "Changes are saved when you press Save."}
        </SheetDescription>
      </SheetHeader>

      <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
        <div>
          <FieldLabel htmlFor="log-kind">Kind</FieldLabel>
          {isNew ? (
            <ToggleGroup
              id="log-kind"
              type="single"
              value={kind}
              onValueChange={(v) => v && changeKind(v as RecordKind)}
              className="mt-2 flex flex-wrap justify-start gap-1.5"
              aria-label="Kind"
            >
              {KIND_SPECS.map((k) => (
                <ToggleGroupItem
                  key={k.id}
                  value={k.id}
                  className={cn(
                    "h-8 gap-1.5 rounded-full border border-border px-3 text-[13px] font-medium text-foreground/75",
                    "hover:bg-muted hover:text-foreground",
                    "data-[state=on]:border-primary data-[state=on]:bg-primary/[0.08] data-[state=on]:text-primary",
                  )}
                >
                  {k.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          ) : (
            <div id="log-kind" className="mt-2 flex items-center gap-2.5">
              <KindMark kind={kind} size="sm" />
              <span className="text-[15px] font-medium">{spec.label}</span>
            </div>
          )}
          <p className="mt-2 text-[14px] leading-snug text-muted-foreground">{spec.hint}</p>
        </div>

        <div>
          <FieldLabel htmlFor="log-title">{spec.titleKey === "name" ? "Name" : "Title"}</FieldLabel>
          <Input
            id="log-title"
            autoFocus={isNew}
            className={cn("mt-1.5", touched && titleMissing && "border-destructive")}
            placeholder={spec.titlePlaceholder}
            value={titleText}
            aria-invalid={touched && titleMissing}
            onChange={(e) => setTitleText(e.target.value)}
          />
          {touched && titleMissing && (
            <p className="mt-1.5 text-[14px] text-destructive">A title is required.</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="log-start">Started</FieldLabel>
            <Input
              id="log-start"
              className="mt-1.5"
              type="month"
              value={str(row, "startDate")}
              onChange={(e) => setDates({ startDate: e.target.value })}
            />
          </div>
          <div>
            <FieldLabel htmlFor="log-end">Ended</FieldLabel>
            <Input
              id="log-end"
              className="mt-1.5"
              type="month"
              disabled={row.ongoing === true}
              value={str(row, "endDate")}
              onChange={(e) => setDates({ endDate: e.target.value })}
            />
          </div>
          <label className="flex items-center gap-2 text-[14px] text-foreground/80 sm:col-span-2">
            <Checkbox
              checked={row.ongoing === true}
              onCheckedChange={(v) => setDates({ ongoing: v === true })}
              aria-label="Still going"
            />
            Still going
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {spec.fields.map((field, i, all) => (
            <div
              key={field.key}
              // A half-width field with no partner would sit alone in a row.
              className={cn(
                field.type === "textarea" ||
                  !field.half ||
                  !(all[i - 1]?.half || all[i + 1]?.half)
                  ? "sm:col-span-2"
                  : ""
              )}
            >
              <FieldLabel htmlFor={`log-${field.key}`}>{field.label}</FieldLabel>
              {control(field)}
            </div>
          ))}
        </div>

        <div>
          <FieldLabel htmlFor="log-proof">Proof</FieldLabel>
          <Select value={proof} onValueChange={(v) => set({ evidenceState: v })}>
            <SelectTrigger id="log-proof" className="mt-1.5 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rec-scope">
              {PROOF_OPTIONS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <SheetFooter className="flex-row items-center justify-between gap-3 border-t border-border px-6 py-4 sm:justify-between sm:space-x-0">
        {onDelete ? (
          <Button
            type="button"
            variant="ghost"
            className="px-2 text-muted-foreground hover:text-destructive"
            onClick={onDelete}
          >
            Delete
          </Button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" className="hover:scale-100 active:scale-100" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" className="px-5 hover:scale-100 active:scale-100">
            {isNew ? "Add entry" : "Save"}
          </Button>
        </div>
      </SheetFooter>
    </form>
  );
}
