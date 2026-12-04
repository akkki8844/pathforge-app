import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Loader2, Search, Ban, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

type AdminUser = {
  id: string; email: string | null; phone: string | null; created_at: string;
  last_sign_in_at: string | null; email_confirmed_at: string | null; banned_until: string | null;
  ban_reason?: string | null;
  providers: string[]; user_metadata: Record<string, unknown>; roles: string[];
  profile: Record<string, unknown> | null; credits: Record<string, unknown> | null;
  onboarding: Record<string, unknown> | null;
};

const isBanned = (u: AdminUser) => !!u.banned_until && new Date(u.banned_until) > new Date();
const fmt = (d: string | null) => (d ? new Date(d).toLocaleString() : "—");
const show = (v: unknown) =>
  v === null || v === undefined || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);

function Details({ title, data }: { title: string; data: Record<string, unknown> | null }) {
  if (!data) return null;
  return (
    <div>
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
        {Object.entries(data).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="break-all text-foreground">{show(v)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function AdminBans() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "banned">("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<AdminUser | null>(null);
  const [busy, setBusy] = useState(false);
  // Cause shown to the banned person in the ban popup.
  const [reason, setReason] = useState("");

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase.functions.invoke("admin-ban-user", { body: { action: "list" } });
    if (error || data?.error) toast.error("Could not load users.");
    else setUsers(data.users);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return users
      .filter((u) => (filter === "banned" ? isBanned(u) : true))
      .filter((u) => !s || [u.email, u.id, u.profile?.full_name, u.profile?.username]
        .some((v) => String(v ?? "").toLowerCase().includes(s)))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [users, q, filter]);

  const current = users.find((u) => u.id === selected) ?? null;

  const toggleBan = async (u: AdminUser) => {
    setBusy(true);
    const action = isBanned(u) ? "unban" : "ban";
    const { data, error } = await supabase.functions.invoke("admin-ban-user", {
      body: { action, user_id: u.id, reason: action === "ban" ? reason.trim() : undefined },
    });
    setBusy(false);
    setConfirm(null);
    if (error || data?.error) { toast.error(data?.error ?? "Could not update this user."); return; }
    toast.success(action === "ban" ? "User banned" : "User unbanned");
    load();
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Bans</h1>
        <p className="text-sm text-muted-foreground">See everything about a user and ban them from signing in. Banned users are signed out of every device.</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search name, username, email or ID" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <Button variant={filter === "all" ? "default" : "outline"} onClick={() => setFilter("all")}>All</Button>
          <Button variant={filter === "banned" ? "default" : "outline"} onClick={() => setFilter("banned")}>
            Banned ({users.filter(isBanned).length})
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <Card className="max-h-[70vh] divide-y divide-border overflow-y-auto">
            {list.length === 0 && <p className="p-4 text-sm text-muted-foreground">No users found.</p>}
            {list.map((u) => (
              <button key={u.id} onClick={() => setSelected(u.id)}
                className={`flex w-full items-center justify-between gap-2 p-3 text-left hover:bg-muted/50 ${selected === u.id ? "bg-muted" : ""}`}>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-foreground">{show(u.profile?.full_name) === "—" ? u.email : String(u.profile?.full_name)}</div>
                  <div className="truncate text-xs text-muted-foreground">{u.email}</div>
                </div>
                <div className="flex shrink-0 gap-1">
                  {u.roles.includes("admin") && <Badge variant="secondary">Admin</Badge>}
                  {isBanned(u) && <Badge variant="destructive">Banned</Badge>}
                </div>
              </button>
            ))}
          </Card>

          <Card className="max-h-[70vh] overflow-y-auto p-4">
            {!current ? (
              <p className="text-sm text-muted-foreground">Pick a user to see their details.</p>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-lg font-semibold text-foreground">{show(current.profile?.full_name)}</h3>
                    <p className="break-all text-sm text-muted-foreground">{current.email}</p>
                  </div>
                  {isBanned(current) ? (
                    <Button variant="outline" disabled={busy} onClick={() => toggleBan(current)}>
                      <ShieldCheck className="mr-2 h-4 w-4" /> Unban
                    </Button>
                  ) : (
                    <Button variant="destructive" disabled={busy || current.roles.includes("admin")} onClick={() => { setReason(""); setConfirm(current); }}>
                      <Ban className="mr-2 h-4 w-4" /> Ban user
                    </Button>
                  )}
                </div>
                <Details title="Account" data={{
                  "User ID": current.id, Email: current.email, Phone: current.phone,
                  "Email confirmed": fmt(current.email_confirmed_at), Joined: fmt(current.created_at),
                  "Last sign-in": fmt(current.last_sign_in_at), "Sign-in methods": current.providers.join(", "),
                  Roles: current.roles.join(", ") || "user",
                  Status: isBanned(current) ? `Banned until ${fmt(current.banned_until)}` : "Active",
                  ...(isBanned(current) ? { Cause: current.ban_reason || "Not recorded" } : {}),
                }} />
                <Details title="Profile" data={current.profile} />
                <Details title="Plan & credits" data={current.credits} />
                <Details title="Onboarding" data={current.onboarding} />
                <Details title="Sign-up details" data={current.user_metadata} />
              </div>
            )}
          </Card>
        </div>
      )}

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ban {confirm?.email}?</AlertDialogTitle>
            <AlertDialogDescription>They will be signed out everywhere and won't be able to sign in again until you unban them. Their data is kept.</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="ban-reason">Cause</Label>
            <Input id="ban-reason" value={reason} maxLength={200} placeholder="For example: Disorderly conduct"
              onChange={(e) => setReason(e.target.value)} />
            <p className="text-xs text-muted-foreground">Shown to them when they try to sign in, with the appeal address.</p>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy || !reason.trim()} onClick={(e) => { e.preventDefault(); if (confirm) toggleBan(confirm); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Ban</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
