import { ExternalLink, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHead, Rise } from "@/components/dashboard/deck";
import { openSandbox } from "@/lib/sandboxPass";

/**
 * Opens the sandbox: a demo student dashboard on made-up data, in its own
 * page (/sandbox/), for showing the student side of Pathforge to others. It
 * runs entirely in the browser and never touches a real student.
 */
export function SandboxCard() {
  return (
    <Rise delay={0.05}>
      <Card>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border text-foreground"
            >
              <FlaskConical className="h-[18px] w-[18px]" />
            </span>
            <CardHead
              title="Sandbox"
              sub="Open a demo student dashboard with made-up data, to show others what students see. Nothing in it touches a real student, and changes stay in this browser."
            />
          </div>
          <Button onClick={openSandbox} className="shrink-0 gap-2 self-start sm:self-center">
            Open sandbox
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </Button>
        </div>
      </Card>
    </Rise>
  );
}
