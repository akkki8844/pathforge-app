import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { OutcomesProfile } from "@/hooks/useOutcomesData";
import { TESTS, TIER_LABEL } from "@/lib/outcomesProfile";

const GRADES = ["9", "10", "11", "12"];

function FieldLabel({ children, htmlFor }: { children: string; htmlFor?: string }) {
  return (
    <Label htmlFor={htmlFor} className="text-[14px] font-medium text-foreground">
      {children}
    </Label>
  );
}

/**
 * Grade, target and one test score.
 *
 * The headline under the name is written from these, and the admissions
 * estimate and the Advisor read the first three, so each change saves at once;
 * the button only closes the dialog.
 */
export function DetailsDialog({
  open,
  onOpenChange,
  profile,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: OutcomesProfile;
  onChange: (patch: Partial<OutcomesProfile>) => void;
}) {
  const hasTest = profile.testType !== "none";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rec-scope sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="text-[22px] font-semibold leading-tight tracking-[-0.022em]">
            Edit details
          </DialogTitle>
          <DialogDescription className="text-[15px] leading-snug">
            Shown under your name. The admissions estimate and the Advisor read them too.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <FieldLabel htmlFor="rec-grade">Grade</FieldLabel>
              <Select value={profile.gradeLevel} onValueChange={(v) => onChange({ gradeLevel: v })}>
                <SelectTrigger id="rec-grade">
                  <SelectValue placeholder="Grade" />
                </SelectTrigger>
                <SelectContent className="rec-scope">
                  {GRADES.map((g) => (
                    <SelectItem key={g} value={g}>
                      Grade {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <FieldLabel htmlFor="rec-tier">Aiming for</FieldLabel>
              <Select value={profile.targetTier} onValueChange={(v) => onChange({ targetTier: v })}>
                <SelectTrigger id="rec-tier">
                  <SelectValue placeholder="Choose" />
                </SelectTrigger>
                <SelectContent className="rec-scope">
                  {Object.entries(TIER_LABEL).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <FieldLabel htmlFor="rec-test">Test</FieldLabel>
              <Select
                value={profile.testType}
                onValueChange={(v) => onChange({ testType: v, ...(v === "none" ? { testScore: "" } : {}) })}
              >
                <SelectTrigger id="rec-test">
                  <SelectValue placeholder="Choose" />
                </SelectTrigger>
                <SelectContent className="rec-scope">
                  {TESTS.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <FieldLabel htmlFor="rec-score">Best score</FieldLabel>
              <Input
                id="rec-score"
                inputMode="numeric"
                disabled={!hasTest}
                className="tabular-nums"
                value={profile.testScore}
                onChange={(e) => onChange({ testScore: e.target.value })}
              />
            </div>
          </div>

          <p className="text-[14px] text-muted-foreground">
            Your name and photo come from your{" "}
            <Link to="/profile" className="font-medium text-foreground underline underline-offset-4">
              account
            </Link>
            .
          </p>
        </div>

        <DialogFooter>
          <Button className="px-5" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
