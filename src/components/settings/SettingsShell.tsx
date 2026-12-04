import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import {
  UserCircle2, ShieldCheck, CreditCard, Activity, Plug, Bell, Palette, Sliders, Languages, SlidersHorizontal } from "lucide-react";
import { useSettingsForm, type SectionKey } from "./SettingsFormContext";
import { SettingsSaveBar } from "./SettingsSaveBar";
import { UnsavedChangesDialog } from "./UnsavedChangesDialog";

export type SettingsSectionId =
  | "general"
  | "preferences"
  | "advisor"
  | "language"
  | "notifications"
  | "appearance"
  | "account"
  | "privacy"
  | "billing"
  | "usage"
  | "mcp";


type NavItem = {
  id: SettingsSectionId;
  label: string;
  icon: typeof UserCircle2;
  hint: string;
};

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Profile",
    items: [
      { id: "general", label: "Profile", icon: UserCircle2, hint: "Identity & academic basics" },
      { id: "preferences", label: "Preferences", icon: Sliders, hint: "How Pathforge works for you" },
      { id: "advisor", label: "Advisor", icon: SlidersHorizontal, hint: "Customize your AI advisor" },
    ],
  },

  {
    label: "Workspace",
    items: [
      { id: "appearance", label: "Appearance", icon: Palette, hint: "Theme & density" },
      { id: "language", label: "Language", icon: Languages, hint: "Display & AI language" },
      { id: "notifications", label: "Notifications", icon: Bell, hint: "Alerts & AI updates" },
      /* Connectors are exclusive to the Pathforge desktop app. What is left
         on the web is the opposite direction of travel: Pathforge as an MCP
         server an outside AI client can read. */
      { id: "mcp", label: "MCP server", icon: Plug, hint: "Claude, ChatGPT & MCP clients" },
    ],
  },
  {
    label: "Account",
    items: [
      { id: "account", label: "Account", icon: UserCircle2, hint: "Email & security" },
      { id: "privacy", label: "Privacy", icon: ShieldCheck, hint: "Data & visibility" },
      { id: "billing", label: "Billing", icon: CreditCard, hint: "Plan & invoices" },
      { id: "usage", label: "Usage", icon: Activity, hint: "Allowance & limits" },
    ],
  },
];

const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function SettingsShell({
  sections,
}: {
  sections: Partial<Record<SettingsSectionId, ReactNode>>;
}) {
  const firstAvailable = ALL_ITEMS.find((i) => sections[i.id])?.id ?? "general";
  const [searchParams, setSearchParams] = useSearchParams();
  const initial = (searchParams.get("section") as SettingsSectionId | null) && sections[searchParams.get("section") as SettingsSectionId]
    ? (searchParams.get("section") as SettingsSectionId)
    : firstAvailable;
  const [active, setActive] = useState<SettingsSectionId>(initial);
  const { dirtyBySection } = useSettingsForm();

  // React to ?section= changes (e.g. external links jumping to a tab).
  useEffect(() => {
    const next = searchParams.get("section") as SettingsSectionId | null;
    if (next && sections[next] && next !== active) setActive(next);
  }, [searchParams, sections, active]);

  // Keep the URL in sync so deep links work.
  useEffect(() => {
    if (searchParams.get("section") !== active) {
      const next = new URLSearchParams(searchParams);
      next.set("section", active);
      setSearchParams(next, { replace: true });
    }
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeMeta = ALL_ITEMS.find((i) => i.id === active);

  return (
    <div className="min-h-[100svh] bg-gradient-to-b from-background to-muted/20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-14">
        <div className="mb-10">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground mb-2">
            Workspace
          </p>
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight text-foreground">
            Settings
          </h1>
          <p className="mt-3 text-base text-muted-foreground max-w-2xl">
            Configure your Pathforge profile, preferences, and account in one premium control center.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-10">
          {/* Sidebar */}
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <nav className="space-y-7">
              {NAV_GROUPS.map((group) => (
                <div key={group.label}>
                  <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    {group.label}
                  </p>
                  <div className="flex flex-col gap-1">
                    {group.items
                      .filter((item) => sections[item.id])
                      .map((item) => {
                        const Icon = item.icon;
                        const isActive = active === item.id;
                        // Sections that stage edits report how many fields are
                        // waiting on the single save, so unsaved work is
                        // visible even while you're looking at another tab.
                        const pending = dirtyBySection[item.id as SectionKey] ?? 0;
                        return (
                          <button
                            key={item.id}
                            onClick={() => setActive(item.id)}
                            className={cn(
                              "group relative isolate flex items-center gap-3.5 rounded-2xl px-3.5 py-3 text-left transition-colors duration-200",
                              isActive
                                ? "text-foreground"
                                : "text-muted-foreground hover:bg-foreground/[0.03] hover:text-foreground"
                            )}
                          >
                            {isActive && (
                              <motion.span
                                layoutId="settings-active-bar"
                                className="aq-pill-on absolute inset-0 -z-10 rounded-2xl"
                                transition={{ type: "spring", stiffness: 500, damping: 36 }}
                              />
                            )}
                            <span
                              className={cn(
                                "flex h-9 w-9 items-center justify-center rounded-lg transition-colors",
                                isActive
                                  ? "bg-primary/10 text-primary"
                                  : "bg-muted/60 text-muted-foreground group-hover:bg-muted"
                              )}
                            >
                              <Icon className="h-[18px] w-[18px]" />
                            </span>
                            <span className="flex flex-col min-w-0 flex-1">
                              <span className="text-[15px] font-semibold leading-tight">
                                {item.label}
                              </span>
                              <span className="mt-0.5 text-[12px] text-muted-foreground leading-tight truncate">
                                {item.hint}
                              </span>
                            </span>
                            {pending > 0 && (
                              <span
                                className="flex h-5 min-w-[20px] flex-shrink-0 items-center justify-center rounded-full bg-primary/12 px-1.5 text-[10.5px] font-semibold tabular-nums text-primary"
                                title={`${pending} unsaved change${pending === 1 ? "" : "s"}`}
                              >
                                {pending}
                              </span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                </div>
              ))}
            </nav>
          </aside>

          {/* Content */}
          <main className="min-w-0">
            <AnimatePresence mode="wait">
              <motion.div
                key={active}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeMeta && (
                  <div className="mb-6 hidden lg:block">
                    <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                      {activeMeta.label}
                    </p>
                  </div>
                )}
                {sections[active]}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      {/* Room for the docked save bar so it never covers the last control. */}
      <div className="h-24" aria-hidden />
      <SettingsSaveBar />
      {/* Holds Back / link navigation while the save bar still has work to do.
          Renders nothing at all when the page is clean. */}
      <UnsavedChangesDialog />
    </div>
  );
}

export function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-6">
      <header className="pb-2">
        <h2 className="text-2xl sm:text-[26px] font-semibold text-foreground tracking-tight">
          {title}
        </h2>
        {description && (
          <p className="mt-1.5 text-sm text-muted-foreground max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </header>
      {children}
    </section>
  );
}

export function SettingsCard({
  title,
  description,
  children,
  footer,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card/80 backdrop-blur-sm shadow-[0_1px_0_0_hsl(var(--border)/0.5)] overflow-hidden">
      {(title || description) && (
        <div className="px-6 sm:px-7 pt-6 pb-4">
          {title && (
            <h3 className="text-base font-semibold text-foreground tracking-tight">{title}</h3>
          )}
          {description && (
            <p className="mt-1 text-[13px] text-muted-foreground leading-relaxed">{description}</p>
          )}
        </div>
      )}
      <div className={cn("px-6 sm:px-7", title || description ? "pb-6" : "py-6")}>{children}</div>
      {footer && (
        <div className="px-6 sm:px-7 py-3.5 border-t border-border/60 bg-muted/30 flex items-center justify-end gap-2">
          {footer}
        </div>
      )}
    </div>
  );
}

export function SettingsRow({
  label,
  description,
  dirty,
  children,
}: {
  label: string;
  description?: string;
  /** Marks the row as edited-but-not-yet-saved. */
  dirty?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6 py-4 first:pt-0 last:pb-0 border-b border-border/40 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[14px] font-medium text-foreground">
          {label}
          {dirty && (
            <span
              className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-primary"
              title="Unsaved"
              aria-label="Unsaved change"
            />
          )}
        </p>
        {description && (
          <p className="mt-0.5 text-[12.5px] text-muted-foreground leading-relaxed">{description}</p>
        )}
      </div>
      <div className="flex-shrink-0">{children}</div>
    </div>
  );
}

/**
 * Badge for controls that deliberately bypass the page-level save because
 * they change the UI the instant you touch them (theme, language). Making
 * that explicit is the difference between "coherent" and "why did some of
 * these need Save and some didn't".
 */
export function InstantBadge() {
  return (
    <span className="inline-flex items-center rounded-md border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
      Applies instantly
    </span>
  );
}
