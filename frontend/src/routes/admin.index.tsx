import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  IndianRupee,
  MailCheck,
  RefreshCw,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { StatusChip, SystemLabel } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import {
  type AdminStatsResponse,
  getAdminRegistrations,
  getAdminSettings,
  getAdminStats,
  updateAdminSettings,
} from "@/lib/api";

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      { title: "Dashboard — APEX 1.0 Admin" },
      { name: "description", content: "Admin dashboard for APEX 1.0 overall registration activity and metrics." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Dashboard — APEX 1.0 Admin" },
      { property: "og:description", content: "Admin dashboard." },
    ],
  }),
  component: () => (
    <AdminShell title="Overall Activity & Registrations">
      <Overview />
    </AdminShell>
  ),
});

type Settings = {
  id: string;
  event_name: string;
  event_date: string;
  venue: string;
  registration_deadline: string;
  prize_pool: string;
  contact_email: string;
  contact_phone: string;
};

function formatTimeAgo(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const ms = new Date(dateStr).getTime();
  if (Number.isNaN(ms)) return "—";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function Overview() {
  const qc = useQueryClient();

  const statsQuery = useQuery<AdminStatsResponse>({
    queryKey: ["admin", "stats"],
    queryFn: getAdminStats,
    refetchInterval: 30000,
  });

  const teams = useQuery({
    queryKey: ["admin", "teams"],
    queryFn: async () => {
      return await getAdminRegistrations({ limit: 500 });
    },
    refetchInterval: 30000,
  });

  const settings = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: async (): Promise<Settings | null> => {
      try {
        const data = await getAdminSettings();
        return (data && Object.keys(data).length > 0 ? data : null) as Settings | null;
      } catch {
        const { data, error } = await supabase
          .from("event_settings")
          .select("*")
          .limit(1)
          .maybeSingle();
        if (error) throw error;
        return data as Settings | null;
      }
    },
  });

  const [form, setForm] = useState<Settings | null>(null);
  useEffect(() => {
    if (settings.data) {
      setForm(settings.data);
    }
  }, [settings.data]);

  const save = useMutation({
    mutationFn: async (values: Settings) => {
      try {
        await updateAdminSettings(values);
      } catch {
        const { id, ...rest } = values;
        const { error } = await supabase.from("event_settings").update(rest).eq("id", id);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("EVENT SETTINGS UPDATED");
      void qc.invalidateQueries({ queryKey: ["admin", "settings"] });
    },
    onError: (e: Error) => toast.error("UPDATE FAILED", { description: e.message }),
  });

  const handleRefresh = () => {
    void qc.invalidateQueries({ queryKey: ["admin", "stats"] });
    void qc.invalidateQueries({ queryKey: ["admin", "teams"] });
    toast.success("ACTIVITY SYNCED");
  };

  const rows = teams.data ?? [];
  const sData = statsQuery.data;

  // Derive metrics preferring backend stats, falling back to full rows list
  const totalTeams = sData?.totalTeams ?? rows.length;
  const paidTeams =
    sData?.paidTeams ?? rows.filter((r: any) => (r.payment_status || "paid") === "paid").length;
  const unpaidTeams = sData?.unpaidTeams ?? Math.max(0, totalTeams - paidTeams);
  const totalRevenueInr =
    sData?.totalRevenueInr ??
    rows
      .filter((r: any) => (r.payment_status || "paid") === "paid")
      .reduce(
        (a: number, r: any) =>
          a +
          (r.amount_paid
            ? r.amount_paid / 100
            : r.payment_amount
              ? r.payment_amount >= 100
                ? r.payment_amount / 100
                : r.payment_amount
              : 199),
        0,
      );
  const shortlistedTeams =
    sData?.shortlistedTeams ??
    sData?.approvedTeams ??
    rows.filter((r: any) => r.review_status === "shortlisted" || r.status === "approved").length;
  const rejectedTeams =
    sData?.rejectedTeams ??
    rows.filter((r: any) => r.review_status === "rejected" || r.status === "rejected").length;
  const pendingTeams =
    sData?.pendingTeams ?? Math.max(0, totalTeams - shortlistedTeams - rejectedTeams);
  const totalParticipants =
    sData?.totalParticipants ?? rows.reduce((a: number, r: any) => a + (Number(r.team_size) || 1), 0);
  const registrationsToday = sData?.registrationsToday ?? 0;
  const registrationsLast7Days = sData?.registrationsLast7Days ?? 0;
  const emailsSent = sData?.emailsSent ?? 0;
  const emailsFailed = sData?.emailsFailed ?? 0;

  const isLoading = statsQuery.isLoading && teams.isLoading;
  const isFetching = statsQuery.isFetching || teams.isFetching;

  const teamSizeChart =
    sData?.teamSizeDistribution ??
    [1, 2, 3, 4].map((size) => ({
      size,
      label: size === 1 ? "1 (Solo)" : `${size} Members`,
      teams: rows.filter((r: any) => Number(r.team_size) === size).length,
    }));

  const domainCounts: Record<string, number> = {};
  rows.forEach((r: any) => {
    const domain = r.preferred_domain?.trim() || "Open Innovation";
    domainCounts[domain] = (domainCounts[domain] || 0) + 1;
  });
  const domainChart =
    sData?.domainDistribution ??
    Object.entries(domainCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([domain, count]) => ({
        domain,
        teams: count,
      }));

  const dailyActivity = sData?.dailyActivity ?? [];
  const topColleges = sData?.topColleges ?? [];
  const recentActivity =
    sData?.recentActivity ??
    rows.slice(0, 15).map((t: any) => ({
      id: t.id,
      r_id: t.r_id || t.player_id || "APEX-PENDING",
      team_name: t.team_name,
      leader_name: t.team_leader_name || t.leader_name || "",
      email: t.email,
      phone: t.phone,
      college: t.college_organization || t.college || "",
      team_size: Number(t.team_size) || 1,
      preferred_domain: t.preferred_domain || "Open Innovation",
      payment_status: t.payment_status || "paid",
      payment_amount:
        t.payment_amount ?? (t.amount_paid ? t.amount_paid / 100 : 199),
      review_status:
        t.review_status || (t.status === "approved" ? "shortlisted" : t.status || "pending"),
      idea_drive_link: t.idea_drive_link || t.ppt_url || null,
      created_at: t.created_at,
    }));

  const lastUpdated = statsQuery.dataUpdatedAt
    ? new Date(statsQuery.dataUpdatedAt).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Live Activity Header Bar */}
      <div className="glass-panel flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl p-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 font-mono text-[0.68rem] font-bold tracking-wider text-emerald-400">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            LIVE ACTIVITY MONITOR
          </span>
          <span className="font-mono text-xs text-muted-foreground">
            Last synced: <strong className="text-foreground">{lastUpdated}</strong> (auto 30s)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isFetching}
            className="font-mono text-xs tracking-wider"
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            REFRESH
          </Button>
          <Link to="/admin/registrations">
            <Button size="sm" className="font-mono text-xs tracking-wider">
              MANAGE ALL ({totalTeams}) <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid gap-3 sm:gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        <div className="glass-panel rounded-xl p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <SystemLabel className="text-[0.6rem] sm:text-[0.68rem] truncate">TOTAL REGISTRATIONS</SystemLabel>
            <Activity className="h-3.5 w-3.5 text-primary shrink-0" />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-black text-primary truncate">
            {isLoading ? <Skeleton className="h-8 w-14" /> : totalTeams}
          </p>
          <p className="mt-1 font-mono text-[0.65rem] text-muted-foreground truncate">
            +{registrationsToday} today · +{registrationsLast7Days} (7d)
          </p>
        </div>

        <div className="glass-panel rounded-xl p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <SystemLabel className="text-[0.6rem] sm:text-[0.68rem] truncate">PAID TEAMS</SystemLabel>
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-black text-emerald-400 truncate">
            {isLoading ? <Skeleton className="h-8 w-14" /> : paidTeams}
          </p>
          <p className="mt-1 font-mono text-[0.65rem] text-muted-foreground truncate">
            {unpaidTeams} unpaid / pending
          </p>
        </div>

        <div className="glass-panel rounded-xl p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <SystemLabel className="text-[0.6rem] sm:text-[0.68rem] truncate">TOTAL REVENUE</SystemLabel>
            <IndianRupee className="h-3.5 w-3.5 text-primary shrink-0" />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-black text-foreground truncate">
            {isLoading ? <Skeleton className="h-8 w-20" /> : `₹${totalRevenueInr.toLocaleString("en-IN")}`}
          </p>
          <p className="mt-1 font-mono text-[0.65rem] text-muted-foreground truncate">
            Verified payments
          </p>
        </div>

        <div className="glass-panel rounded-xl p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <SystemLabel className="text-[0.6rem] sm:text-[0.68rem] truncate">PARTICIPANTS</SystemLabel>
            <Users className="h-3.5 w-3.5 text-accent shrink-0" />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-black text-foreground truncate">
            {isLoading ? <Skeleton className="h-8 w-14" /> : totalParticipants}
          </p>
          <p className="mt-1 font-mono text-[0.65rem] text-muted-foreground truncate">
            Total student builders
          </p>
        </div>

        <div className="glass-panel rounded-xl p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <SystemLabel className="text-[0.6rem] sm:text-[0.68rem] truncate">REVIEW STATUS</SystemLabel>
            <Clock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-black text-amber-400 truncate">
            {isLoading ? <Skeleton className="h-8 w-14" /> : pendingTeams}
          </p>
          <p className="mt-1 font-mono text-[0.65rem] text-muted-foreground truncate">
            Pending · {shortlistedTeams} shortlisted · {rejectedTeams} rej
          </p>
        </div>

        <div className="glass-panel rounded-xl p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <SystemLabel className="text-[0.6rem] sm:text-[0.68rem] truncate">EMAILS SENT</SystemLabel>
            <MailCheck className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-black text-cyan-400 truncate">
            {isLoading ? <Skeleton className="h-8 w-14" /> : emailsSent}
          </p>
          <p className="mt-1 font-mono text-[0.65rem] text-muted-foreground truncate">
            {emailsFailed} failed deliveries
          </p>
        </div>
      </div>

      {/* Activity Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="glass-panel rounded-xl p-4 sm:p-6 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between">
            <SystemLabel className="text-xs">DAILY REGISTRATION ACTIVITY</SystemLabel>
            <span className="font-mono text-[0.65rem] text-muted-foreground">TEAMS PER DAY</span>
          </div>
          <div className="mt-5 h-64 w-full min-w-0">
            {dailyActivity.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyActivity}>
                  <CartesianGrid stroke="var(--color-border)" vertical={false} />
                  <XAxis dataKey="label" stroke="var(--color-muted-foreground)" fontSize={11} />
                  <YAxis stroke="var(--color-muted-foreground)" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--color-card)",
                      border: "1px solid var(--color-border)",
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="registrations" name="Registrations" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center font-mono text-xs text-muted-foreground">
                No dated registration activity recorded yet.
              </div>
            )}
          </div>
        </div>

        <div className="glass-panel rounded-xl p-4 sm:p-6 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between">
            <SystemLabel className="text-xs">TEAM SIZE DISTRIBUTION</SystemLabel>
            <span className="font-mono text-[0.65rem] text-muted-foreground">1–4 MEMBERS</span>
          </div>
          <div className="mt-5 h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={teamSizeChart}>
                <CartesianGrid stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="label" stroke="var(--color-muted-foreground)" fontSize={11} />
                <YAxis stroke="var(--color-muted-foreground)" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    background: "var(--color-card)",
                    border: "1px solid var(--color-border)",
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="teams" name="Teams" fill="var(--color-accent)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-panel rounded-xl p-4 sm:p-6 min-w-0 overflow-hidden">
          <SystemLabel className="text-xs">PREFERRED DOMAIN DISTRIBUTION</SystemLabel>
          <div className="mt-5 h-64 w-full min-w-0">
            {domainChart.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={domainChart}>
                  <CartesianGrid stroke="var(--color-border)" vertical={false} />
                  <XAxis dataKey="domain" stroke="var(--color-muted-foreground)" fontSize={11} />
                  <YAxis stroke="var(--color-muted-foreground)" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--color-card)",
                      border: "1px solid var(--color-border)",
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="teams" name="Teams" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center font-mono text-xs text-muted-foreground">
                No domain data yet.
              </div>
            )}
          </div>
        </div>

        <div className="glass-panel rounded-xl p-4 sm:p-6 min-w-0">
          <div className="flex items-center justify-between">
            <SystemLabel className="text-xs">TOP PARTICIPATING COLLEGES</SystemLabel>
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </div>
          <div className="mt-5 space-y-3">
            {topColleges.length > 0 ? (
              topColleges.map((c) => {
                const pct = totalTeams > 0 ? Math.round((c.teams / totalTeams) * 100) : 0;
                return (
                  <div key={c.college} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-foreground" title={c.college}>
                        {c.college}
                      </span>
                      <span className="shrink-0 font-mono text-[0.7rem] text-muted-foreground">
                        {c.teams} {c.teams === 1 ? "team" : "teams"} · {c.participants} builders
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${Math.max(pct, 6)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="flex h-48 items-center justify-center font-mono text-xs text-muted-foreground">
                College stats will appear as teams register.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Registration Activity Feed */}
      <div className="glass-panel rounded-xl p-4 sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <SystemLabel className="text-xs">RECENT REGISTRATION ACTIVITY</SystemLabel>
            <p className="mt-1 text-xs text-muted-foreground">
              Latest teams registered across payment verification and submission intake.
            </p>
          </div>
          <Link
            to="/admin/registrations"
            className="inline-flex items-center gap-1.5 font-mono text-xs text-primary hover:underline"
          >
            OPEN FULL REGISTRY <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-5 overflow-x-auto">
          {isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : recentActivity.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border/60 py-10 text-center font-mono text-xs text-muted-foreground">
              No registrations recorded yet.
            </div>
          ) : (
            <table className="w-full min-w-[820px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border/70">
                  {["TIME", "R_ID", "TEAM & LEADER", "COLLEGE", "SIZE / TRACK", "PAYMENT", "REVIEW", "DECK"].map(
                    (h) => (
                      <th key={h} className="pb-3 pr-4">
                        <SystemLabel>{h}</SystemLabel>
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {recentActivity.map((item) => (
                  <tr key={item.id || item.r_id} className="border-b border-border/40 text-sm">
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <div className="font-mono text-xs font-semibold text-foreground">
                        {formatTimeAgo(item.created_at)}
                      </div>
                      <div className="font-mono text-[0.62rem] text-muted-foreground">
                        {item.created_at
                          ? new Date(item.created_at).toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                            })
                          : "—"}
                      </div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs font-bold text-primary whitespace-nowrap">
                      {item.r_id}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="font-display font-bold tracking-wider text-foreground">
                        {item.team_name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {item.leader_name} · {item.email}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs text-muted-foreground max-w-[160px] truncate" title={item.college}>
                      {item.college || "—"}
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <div className="font-mono text-xs text-foreground">{item.team_size} Member{item.team_size > 1 ? "s" : ""}</div>
                      <div className="font-mono text-[0.65rem] text-muted-foreground">
                        {item.preferred_domain || "Open Innovation"}
                      </div>
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <StatusChip status={(item.payment_status as any) || "paid"} />
                        <span className="font-mono text-xs text-muted-foreground">
                          ₹{item.payment_amount}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <StatusChip
                        status={
                          item.review_status === "shortlisted"
                            ? "approved"
                            : ((item.review_status as any) || "pending")
                        }
                      />
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      {item.idea_drive_link ? (
                        <a
                          href={item.idea_drive_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-border/60 px-2 py-1 font-mono text-[0.68rem] text-muted-foreground hover:border-primary/50 hover:text-primary"
                        >
                          <ExternalLink className="h-3 w-3" /> Deck
                        </a>
                      ) : (
                        <span className="font-mono text-xs text-muted-foreground/50">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Event Settings */}
      <div className="glass-panel rounded-xl p-4 sm:p-6">
        <SystemLabel className="text-xs">EVENT SETTINGS</SystemLabel>
        {form ? (
          <form
            className="mt-5 grid gap-4 grid-cols-1 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate(form);
            }}
          >
            {(
              [
                ["event_name", "EVENT NAME"],
                ["event_date", "DATE"],
                ["venue", "VENUE"],
                ["registration_deadline", "REGISTRATION DEADLINE"],
                ["prize_pool", "PRIZE POOL (₹)"],
                ["contact_email", "CONTACT EMAIL"],
                ["contact_phone", "CONTACT PHONE"],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <Label htmlFor={key} className="system-label text-xs">
                  {label}
                </Label>
                <Input
                  id={key}
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  className="mt-1.5 h-10"
                />
              </div>
            ))}
            <div className="sm:col-span-2 pt-2">
              <Button
                type="submit"
                disabled={save.isPending}
                className="font-mono text-xs tracking-[0.18em] w-full sm:w-auto min-h-[44px]"
              >
                SAVE SETTINGS
              </Button>
            </div>
          </form>
        ) : (
          <Skeleton className="mt-5 h-32 w-full" />
        )}
      </div>
    </div>
  );
}
