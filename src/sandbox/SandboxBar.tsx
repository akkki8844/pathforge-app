import { FlaskConical, LogOut, RotateCcw } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { resetSandbox } from "./isolation";

/**
 * Always on screen in the sandbox: says this is a demo on made-up data, and
 * offers a reset (back to the starting demo) and a way out.
 */
export function SandboxBar() {
  const reset = () => resetSandbox();
  return (
    <div
      role="region"
      aria-label="Sandbox"
      // Bottom-left, above the line of the app's message dock (centre) and
      // clear of the support and feedback buttons (right), so it covers none.
      className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] left-3 z-[90] max-w-[calc(100vw-1.5rem)] sm:left-4"
    >
      <div className="flex items-center gap-1.5 rounded-full border border-border bg-background/95 py-1.5 pl-2 pr-1.5 shadow-lg backdrop-blur">
        <Badge className="gap-1 rounded-full">
          <FlaskConical className="size-3.5" aria-hidden="true" />
          Sandbox
        </Badge>
        <span className="hidden px-1 text-xs text-muted-foreground xl:inline">
          Demo student with made-up data. Nothing here is real or sent anywhere.
        </span>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button size="sm" variant="ghost" className="h-8 gap-1.5 rounded-full px-2.5 sm:px-3" title="Reset the demo">
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Reset</span>
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Reset the demo?</AlertDialogTitle>
              <AlertDialogDescription>
                Everything changed in the sandbox goes back to the starting demo student. Real accounts are not
                affected.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep changes</AlertDialogCancel>
              <AlertDialogAction onClick={reset}>Reset demo</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <Button size="sm" variant="outline" className="h-8 gap-1.5 rounded-full px-2.5 sm:px-3" title="Leave the sandbox" asChild>
          <a href="/teacher">
            <LogOut className="size-3.5" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Exit</span>
          </a>
        </Button>
      </div>
    </div>
  );
}

/** Shown when the sandbox was not opened from the counsellor dashboard. */
export function SandboxGate() {
  return (
    <main className="flex min-h-[100svh] items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
        <Badge className="mx-auto mb-3 gap-1 rounded-full">
          <FlaskConical className="size-3.5" aria-hidden="true" />
          Sandbox
        </Badge>
        <h1 className="text-lg font-semibold text-foreground">Open the sandbox from your dashboard</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The demo student dashboard opens from the counsellor dashboard, with the Sandbox button.
        </p>
        <Button className="mt-5 w-full" asChild>
          <a href="/teacher">Go to the counsellor dashboard</a>
        </Button>
      </div>
    </main>
  );
}
