import { Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { SettingsSection, SettingsCard } from "../SettingsShell";

/**
 * Pathforge as an MCP server, so Claude, ChatGPT or any other MCP client can
 * read this student's own Pathforge data when they ask it to.
 *
 * Read-only, and every tool runs as the signed-in student under row-level
 * security, so a client can never reach another student's rows. Free on every
 * plan: it exposes only data the student already owns.
 *
 * This used to be one card inside Settings -> Connectors. Connectors are now
 * exclusive to the desktop app, and this is the opposite direction of travel
 * anyway - it hands an outside client read access to Pathforge rather than
 * reaching into a third-party account - so it kept its home on the web and
 * got a tab of its own.
 */
export function McpSection() {
  const { toast } = useToast();
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const endpoint = base ? base.replace(/\/+$/, "") + "/functions/v1/mcp" : null;

  const copy = async () => {
    if (!endpoint) return;
    try {
      await navigator.clipboard.writeText(endpoint);
      toast({ title: "MCP endpoint copied" });
    } catch {
      toast({
        variant: "destructive",
        title: "Couldn't copy",
        description: "Select the URL above and copy it manually.",
      });
    }
  };

  return (
    <SettingsSection
      title="MCP server"
      description="Give an AI client read access to your own Pathforge data."
    >
      <SettingsCard
        title="Pathforge MCP server"
        description="Point Claude, ChatGPT or any MCP client at Pathforge and it can read your profile, journey score, tasks, timetable, goals, applications, check-ins and objectives - read-only, signed in as you, and nobody else's data. Free on every plan."
      >
        <div className="flex items-start gap-4">
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-border bg-muted/60">
            <img src="/logos/mcp.svg" alt="" aria-hidden className="h-5 w-5 object-contain" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="break-all font-mono text-[12px] text-muted-foreground">
              {endpoint ?? "Endpoint unavailable in this build."}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button onClick={copy} disabled={!endpoint} size="sm" variant="outline">
                <Copy className="mr-2 h-3.5 w-3.5" />
                Copy endpoint
              </Button>
              <Button asChild size="sm" variant="ghost">
                <a
                  href="https://modelcontextprotocol.io/docs/tutorials/use-remote-mcp-server"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  How to connect
                  <ExternalLink className="ml-1.5 h-3 w-3" />
                </a>
              </Button>
            </div>
          </div>
        </div>
      </SettingsCard>
    </SettingsSection>
  );
}
