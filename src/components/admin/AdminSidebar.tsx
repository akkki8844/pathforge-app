import { cn } from "@/lib/utils";
import { LayoutDashboard, Users2, FileText, ToggleLeft, ShieldAlert, MessagesSquare, Megaphone, ChevronLeft, ChevronRight, BadgeCheck, TicketPercent, CircleDollarSign, Building2, SlidersHorizontal, Bot, ScrollText, BarChart3, LogOut, Gauge, Settings, Mail, Bug, GraduationCap, Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useId, useState } from "react";
import { motion } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

export type AdminSection =
  | "dashboard" | "analytics" | "bugs" | "users" | "ai-usage" | "content" | "feature-flags"
  | "moderation" | "feedback" | "announcements" | "proof-review"
  | "coupons" | "credits" | "schools"
  | "ai-control" | "ai-usage-control" | "chatbot-monitor" | "system-logs"
  | "emails" | "invite-students" | "bans" | "settings";

interface AdminSidebarProps {
  activeSection: AdminSection;
  onSectionChange: (section: AdminSection) => void;
  /** Desktop: a floating liquid-glass rail. Off inside the phone sheet. */
  floating?: boolean;
}

const menuGroups: { label: string; items: { id: AdminSection; label: string; icon: React.ElementType }[] }[] = [
  {
    label: "Insights",
    items: [
      { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
      { id: "analytics", label: "Platform Analytics", icon: BarChart3 },
      { id: "bugs", label: "Bugs", icon: Bug },
      { id: "system-logs", label: "System Logs", icon: ScrollText },
    ],
  },
  {
    label: "People",
    items: [
      { id: "users", label: "User Management", icon: Users2 },
      { id: "invite-students", label: "Invite students", icon: GraduationCap },
      { id: "schools", label: "Schools", icon: Building2 },
      { id: "bans", label: "Bans", icon: Ban },
      { id: "moderation", label: "Moderation", icon: ShieldAlert },
      { id: "proof-review", label: "Proof Review", icon: BadgeCheck },
    ],
  },
  {
    label: "Monetization",
    items: [
      { id: "credits", label: "Credits Control", icon: CircleDollarSign },
      { id: "coupons", label: "Coupons", icon: TicketPercent },
    ],
  },
  {
    label: "AI",
    items: [
      { id: "ai-usage", label: "AI Usage", icon: LayoutDashboard },
      { id: "ai-usage-control", label: "Usage Control", icon: Gauge },
      { id: "ai-control", label: "AI Control", icon: SlidersHorizontal },
      { id: "chatbot-monitor", label: "Chatbot Monitor", icon: Bot },
    ],
  },
  {
    label: "Platform",
    items: [
      { id: "content", label: "Content", icon: FileText },
      { id: "feature-flags", label: "Feature Flags", icon: ToggleLeft },
      { id: "announcements", label: "Announcements", icon: Megaphone },
      { id: "emails", label: "Emails", icon: Mail },
      { id: "feedback", label: "Feedback", icon: MessagesSquare },
      { id: "settings", label: "Settings", icon: Settings },
    ],
  },
];

export function AdminSidebar({ activeSection, onSectionChange, floating = false }: AdminSidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  // One pick per sidebar instance, so the sheet copy never borrows the rail's.
  const pickId = useId();
  const { signOut, user } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await signOut();
      toast.success("Signed out");
      navigate("/", { replace: true });
    } catch {
      toast.error("Could not sign out. Try again.");
    }
  };

  return (
    <div
      className={cn(
        "flex flex-col transition-all duration-300",
        floating
          ? "lg-bar sticky top-3 m-3 h-[calc(100svh-1.5rem)] overflow-hidden rounded-[28px]"
          : "h-full bg-card border-r border-border",
        collapsed ? "w-16" : "w-64",
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-border/60">
        {!collapsed && (
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/10 text-primary">
              <ShieldAlert className="h-4 w-4" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-semibold text-foreground">Admin</div>
              <div className="text-[10px] text-muted-foreground">Pathforge Console</div>
            </div>
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setCollapsed(!collapsed)}
          className="h-8 w-8"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </Button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-2 py-3 space-y-4 overflow-y-auto">
        {menuGroups.map((group) => (
          <div key={group.label}>
            {!collapsed && (
              <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <Button
                    variant="ghost"
                    key={item.id}
                    onClick={() => onSectionChange(item.id)}
                    aria-label={item.label}
                    aria-current={isActive ? "page" : undefined}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "relative isolate w-full h-auto justify-start flex items-center gap-3 px-3 py-2 rounded-full text-sm font-medium",
                      isActive
                        ? "text-foreground hover:bg-transparent"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {isActive && (
                      <motion.span
                        aria-hidden="true"
                        layoutId={pickId}
                        className="lg-pick absolute inset-0 -z-10 rounded-full"
                        transition={{ type: "tween", duration: 0.36, ease: [0.24, 0.89, 0.26, 1] }}
                      />
                    )}
                    <Icon className="h-4 w-4 flex-shrink-0" strokeWidth={1.75} />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="p-2 border-t border-border/60 space-y-0.5">
        {!collapsed && user?.email && (
          <div className="px-3 pb-1.5 pt-1 text-[10px] text-muted-foreground truncate" title={user.email}>
            {user.email}
          </div>
        )}
        <button
          onClick={handleLogout}
          title={collapsed ? "Log out" : undefined}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-full text-sm text-destructive hover:bg-destructive/10 transition-colors"
        >
          <LogOut className="h-4 w-4 flex-shrink-0" strokeWidth={1.75} />
          {!collapsed && <span>Log out</span>}
        </button>
      </div>
    </div>
  );
}
