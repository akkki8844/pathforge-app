import { Ban, Mail } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { APPEAL_EMAIL, clearBanNotice, type BanNotice } from "@/lib/banNotice";

/**
 * Shown over every page once a sign-in in this browser was refused because
 * the account is banned. It cannot be dismissed; the only ways on are to email
 * an appeal or to sign in with a different account.
 */
export default function BanNoticeDialog({ notice }: { notice: BanNotice }) {
  const navigate = useNavigate();
  const appealHref = `mailto:${APPEAL_EMAIL}?subject=${encodeURIComponent("Ban appeal")}`;

  return (
    <AlertDialog open>
      <AlertDialogContent
        className="sm:max-w-[28rem]"
        onEscapeKeyDown={(e) => e.preventDefault()}
        data-ban-notice=""
      >
        <AlertDialogHeader className="items-center text-center sm:items-start sm:text-left">
          <span className="mb-1 inline-flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <Ban className="h-5 w-5" aria-hidden="true" />
          </span>
          <AlertDialogTitle>Your account has been banned</AlertDialogTitle>
          <AlertDialogDescription>
            This account can no longer sign in or use Pathforge.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <dl className="space-y-3 rounded-md border border-border bg-muted/40 p-3 text-sm">
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Cause</dt>
            <dd className={notice.reason ? "mt-0.5 font-medium text-foreground" : "mt-0.5 text-muted-foreground"}>
              {notice.reason ?? "Not shown here. Email us and we will tell you."}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Appeal</dt>
            <dd className="mt-0.5 text-foreground">
              If you think this is a mistake, email{" "}
              <a href={appealHref} className="font-medium text-primary underline underline-offset-2">
                {APPEAL_EMAIL}
              </a>{" "}
              from the address on your account and tell us why the ban should be lifted.
            </dd>
          </div>
        </dl>

        <AlertDialogFooter>
          <AlertDialogCancel
            onClick={() => {
              clearBanNotice();
              navigate("/auth");
            }}
          >
            Use a different account
          </AlertDialogCancel>
          <AlertDialogAction asChild>
            <a href={appealHref}>
              <Mail className="mr-2 h-4 w-4" aria-hidden="true" /> Email to appeal
            </a>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
