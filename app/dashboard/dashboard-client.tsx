"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  Activity, ArrowRight, Bell, ChevronDown, CircleHelp, Clock3, Cloud, Code2, Cpu,
  Database, ExternalLink, HardDrive, LayoutDashboard, LockKeyhole, LogOut, Menu,
  Monitor, MoreHorizontal, Plus, RefreshCw, Settings2, Shield, ShieldCheck, FlaskConical,
  Square, SquareArrowOutUpRight, Users, X
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { readApiResponse } from "@/lib/api-response";
import {
  getProviderSelection,
  getServerProviderSelection,
  setProviderSelection,
  subscribeToProviderSelection
} from "@/lib/provider-selection";
import { VM_SIZES, type VmSize } from "@/lib/vm-sizes";
import type { SessionView } from "@/lib/session-types";

type Profile = { id: string; full_name: string; email: string; is_admin: boolean; created_at: string };
type ViewName = "overview" | "environments" | "providers" | "demo" | "account" | "admin";
type ProviderInfo = {
  id: string;
  name: string;
  available: boolean;
  connection: "connected" | "not_configured" | "error" | "unavailable";
  message: string;
  credentials: Array<{ name: string; description: string }>;
  setup: string[];
  sizes: Array<{ id: string; title: string; description: string; cpu: number; ram: number; storage: number }>;
};
type DeploymentDiagnostics = {
  environment: Record<string, boolean>;
  database: Record<string, { ok: boolean; message: string; code?: string }>;
};
type DashboardApiResult = { response: Response } | { error: string };
type AdminData = {
  counts: { users: number; sessions: number; running: number };
  users: Array<{ id: string; full_name: string; email: string; created_at: string }>;
  sessions: Array<{ id: string; status: string; created_at: string }>;
};

function formatTimeLeft(value: string, now: number) {
  const remaining = Math.max(0, new Date(value).getTime() - now);
  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1_000);
  return `${hours}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}

function prettyDate(value: string) {
  return new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function statusLabel(status: string) {
  if (status === "unknown") return "Status unavailable";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

async function fetchDashboardApi(path: string, label: string): Promise<DashboardApiResult> {
  try {
    return { response: await fetch(path) };
  } catch (caught) {
    const detail = caught instanceof Error ? caught.message : "Network request failed.";
    return { error: `${label}: ${detail}` };
  }
}

export default function DashboardClient({ email }: { email: string }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const router = useRouter();
  const [view, setView] = useState<ViewName>("overview");
  const [sessions, setSessions] = useState<SessionView[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [providerChecked, setProviderChecked] = useState(false);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [diagnostics, setDiagnostics] = useState<DeploymentDiagnostics | null>(null);
  const selectedProviderId = useSyncExternalStore(subscribeToProviderSelection, getProviderSelection, getServerProviderSelection);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedSession, setSelectedSession] = useState<SessionView | null>(null);
  const [busyAction, setBusyAction] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [adminData, setAdminData] = useState<AdminData | null>(null);
  const [adminError, setAdminError] = useState("");
  const [clock, setClock] = useState(0);

  const loadData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setError("");
    try {
      const [sessionResult, accountResult, providerResult, diagnosticsResult] = await Promise.all([
        fetchDashboardApi("/api/sessions", "Environment API request failed"),
        fetchDashboardApi("/api/account", "Account API request failed"),
        fetchDashboardApi("/api/providers", "Provider API request failed"),
        fetchDashboardApi("/api/diagnostics", "Deployment diagnostics request failed")
      ]);
      const results = [sessionResult, accountResult, providerResult, diagnosticsResult];
      if (results.some((result) => "response" in result && result.response.status === 401)) {
        router.replace("/");
        return;
      }
      const failures: string[] = [];
      try {
        if ("error" in sessionResult) throw new Error(sessionResult.error);
        const body = await readApiResponse<{ sessions: SessionView[] }>(sessionResult.response, "Unable to load environments.");
        setSessions(body.sessions);
      } catch (caught) {
        failures.push(caught instanceof Error ? caught.message : "Unable to load environments.");
      }
      try {
        if ("error" in accountResult) throw new Error(accountResult.error);
        const body = await readApiResponse<{ profile: Profile }>(accountResult.response, "Unable to load account.");
        setProfile(body.profile);
        setProfileName(body.profile.full_name || "");
      } catch (caught) {
        failures.push(caught instanceof Error ? caught.message : "Unable to load account.");
      }
      try {
        if ("error" in providerResult) throw new Error(providerResult.error);
        const body = await readApiResponse<{ providers: ProviderInfo[] }>(providerResult.response, "Unable to load cloud providers.");
        setProviders(body.providers);
      } catch (caught) {
        failures.push(caught instanceof Error ? caught.message : "Unable to load cloud providers.");
        setProviders([]);
      }
      try {
        if ("error" in diagnosticsResult) throw new Error(diagnosticsResult.error);
        const body = await readApiResponse<DeploymentDiagnostics>(diagnosticsResult.response, "Unable to check Supabase configuration.");
        setDiagnostics(body);
      } catch (caught) {
        failures.push(caught instanceof Error ? caught.message : "Unable to check Supabase configuration.");
        setDiagnostics(null);
      }
      setProviderChecked(true);
      if (failures.length) setError(failures.join(" "));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Something went wrong while loading your workspace.";
      setError(message);
      setProviderChecked(true);
      setProviders([]);
      setDiagnostics(null);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void loadData(), 0);
    const refresh = window.setInterval(() => void loadData(), 45_000);
    const timer = window.setInterval(() => setClock(Date.now()), 1_000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(refresh);
      window.clearInterval(timer);
    };
  }, [loadData]);

  async function showAdmin() {
    setView("admin");
    setAdminError("");
    try {
      const response = await fetch("/api/admin");
      const body = await readApiResponse<AdminData>(response, "Unable to load admin dashboard.");
      setAdminData(body);
    } catch (caught) {
      setAdminError(caught instanceof Error ? caught.message : "Unable to load admin dashboard.");
    }
  }

  async function manageSession(session: SessionView, action: "start" | "stop" | "delete") {
    if (action === "delete" && !window.confirm(`Delete “${session.name}”? This permanently removes the cloud VM.`)) return;
    setBusyAction(`${session.id}:${action}`);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/sessions/${session.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action })
      });
      await readApiResponse<{ ok: boolean }>(response, "The provider could not complete that action.");
      setNotice(action === "delete" ? "Delete requested. The provider will finish removing the VM." : `${action === "start" ? "Start" : "Stop"} requested.`);
      await loadData();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The provider could not complete that action.");
    } finally {
      setBusyAction("");
    }
  }

  async function saveAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusyAction("account");
    setNotice("");
    setError("");
    try {
      const response = await fetch("/api/account", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ full_name: profileName })
      });
      await readApiResponse<{ ok: boolean }>(response, "Unable to save settings.");
      setProfile((current) => current ? { ...current, full_name: profileName.trim() } : current);
      setNotice("Account settings saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save settings.");
    } finally {
      setBusyAction("");
    }
  }

  async function signOut() {
    await supabase?.auth.signOut();
    router.replace("/");
  }

  const activeSessions = sessions.filter((session) => !["expired", "deleted"].includes(session.status));
  const selectedProvider = providers.find((provider) => provider.id === selectedProviderId);
  const selectedProviderConnected = Boolean(selectedProvider?.available && selectedProvider.connection === "connected");
  const providerMessage = selectedProvider?.message || "Provider connection status is not available.";
  const runningCount = activeSessions.filter((session) => session.status === "running").length;
  const firstName = profile?.full_name?.split(" ")[0] || email.split("@")[0];
  const nav = [
    { id: "overview" as const, label: "Overview", icon: LayoutDashboard },
    { id: "environments" as const, label: "Environments", icon: Monitor },
    { id: "providers" as const, label: "Cloud providers", icon: Cloud },
    { id: "demo" as const, label: "Demo mode", icon: FlaskConical },
    { id: "account" as const, label: "Account settings", icon: Settings2 }
  ];

  return (
    <main className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <a className="brand" href="/dashboard"><span className="brand-mark"><Cloud size={19} strokeWidth={2.5} /></span><span>FLIX<span className="brand-light"> Cloud PC</span></span></a>
          <button className="mobile-close" onClick={() => setMobileMenuOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <div className="workspace-switch"><span className="workspace-avatar"><Code2 size={16} /></span><span className="workspace-copy"><b>My workspace</b><small>Personal cloud</small></span><ChevronDown size={15} /></div>
        <div className="nav-section-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {nav.map((item) => <button key={item.id} className={view === item.id ? "nav-item active" : "nav-item"} onClick={() => { setView(item.id); setMobileMenuOpen(false); }}><item.icon size={18} /><span>{item.label}</span>{item.id === "environments" && activeSessions.length > 0 && <span className="nav-count">{activeSessions.length}</span>}</button>)}
          {profile?.is_admin && <><div className="nav-section-label admin-nav-label">ADMINISTRATION</div><button className={view === "admin" ? "nav-item active" : "nav-item"} onClick={() => { void showAdmin(); setMobileMenuOpen(false); }}><Users size={18} /><span>Admin dashboard</span></button></>}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-support"><div className="support-icon"><CircleHelp size={18} /></div><div><b>Need a hand?</b><p>Read the secure setup guide.</p></div><ArrowRight size={15} /></div>
        <div className="sidebar-user">
          <span className="user-avatar">{(profile?.full_name || email).slice(0, 1).toUpperCase()}</span>
          <div className="user-meta"><b>{profile?.full_name || "Your account"}</b><small>{email}</small></div>
          <button className="icon-button" aria-label="Sign out" title="Sign out" onClick={signOut}><LogOut size={17} /></button>
        </div>
      </aside>
      {mobileMenuOpen && <button className="mobile-backdrop" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)} />}
      <section className="main-area">
        <header className="top-header">
          <button className="mobile-menu-button" onClick={() => setMobileMenuOpen(true)} aria-label="Open menu"><Menu size={21} /></button>
          <div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><b>{nav.find((item) => item.id === view)?.label || "Admin dashboard"}</b></div>
          <div className="header-actions">
            <span className="provider-indicator" title={providerMessage}><i className={selectedProviderConnected ? "online-dot" : "offline-dot"} />{!providerChecked ? "Checking providers…" : selectedProviderConnected ? `${selectedProvider?.name} connected` : `${selectedProvider?.name || "Provider"} not connected`}</span>
            <button className="icon-button header-bell" title="Notifications" aria-label="Notifications"><Bell size={18} /><i /></button>
            <button className="header-avatar">{(profile?.full_name || email).slice(0, 1).toUpperCase()}</button>
          </div>
        </header>
        <div className="page-content">
          {(error || notice) && <div className={error ? "toast toast-error" : "toast toast-success"} role={error ? "alert" : "status"}><span>{error || notice}</span><button aria-label="Dismiss message" onClick={() => { setError(""); setNotice(""); }}><X size={16} /></button></div>}
          {view === "overview" && <>
            <div className="welcome-row">
              <div><div className="page-eyebrow">YOUR CLOUD WORKSPACE</div><h1>Good to see you, {firstName}<span className="wave">.</span></h1><p className="page-subtitle">A clear view of your development environments.</p></div>
              <button className="primary-button create-top-button" disabled={!selectedProviderConnected} onClick={() => setCreateOpen(true)}><Plus size={17} /> New environment</button>
            </div>
            {!selectedProviderConnected && <div className="provider-banner"><span className="banner-symbol"><Shield size={20} /></span><div><b>Connect a cloud provider to get started</b><p>{providerMessage} Review setup requirements on the <button className="inline-link" onClick={() => setView("providers")}>Cloud providers</button> page.</p></div></div>}
            <div className="metric-grid">
              <div className="metric-card"><span className="metric-icon purple"><Monitor size={18} /></span><span className="metric-label">Environments</span><b className="metric-value">{loading ? "—" : activeSessions.length}</b><small>Created in your workspace</small><span className="metric-sparkline spark-purple"><i /><i /><i /><i /><i /><i /><i /><i /></span></div>
              <div className="metric-card"><span className="metric-icon green"><Activity size={18} /></span><span className="metric-label">Currently running</span><b className="metric-value">{loading ? "—" : runningCount}</b><small>{runningCount ? "Provider confirmed" : "No active sessions"}</small><span className="metric-sparkline spark-green"><i /><i /><i /><i /><i /><i /><i /><i /></span></div>
              <div className="metric-card"><span className="metric-icon blue"><Cpu size={18} /></span><span className="metric-label">Compute allocated</span><b className="metric-value">{activeSessions.reduce((sum, session) => sum + session.cpu_cores, 0)}<em> vCPU</em></b><small>Across your environments</small><span className="metric-sparkline spark-blue"><i /><i /><i /><i /><i /><i /><i /><i /></span></div>
              <div className="metric-card"><span className="metric-icon amber"><Clock3 size={18} /></span><span className="metric-label">Session duration</span><b className="metric-value">8<em> hrs max</em></b><small>Choose 1–8 hours at creation</small><span className="metric-sparkline spark-amber"><i /><i /><i /><i /><i /><i /><i /><i /></span></div>
            </div>
            <div className="section-heading"><div><h2>Your environments</h2><p>Manage your temporary Windows development PCs.</p></div><button className="text-button" onClick={() => setView("environments")}>View all <ArrowRight size={15} /></button></div>
            {loading ? <div className="loading-panel"><RefreshCw size={18} className="spin" /> Connecting to your workspace…</div> : activeSessions.length === 0 ? <EmptyState configured={selectedProviderConnected} onCreate={() => setCreateOpen(true)} /> : <div className="session-grid">{activeSessions.slice(0, 3).map((session) => <SessionCard key={session.id} session={session} now={clock} onManage={manageSession} onConnect={setSelectedSession} busyAction={busyAction} />)}</div>}
            <div className="lower-grid">
              <div className="info-panel guide-panel"><div className="panel-title-row"><span className="panel-icon"><ShieldCheck size={18} /></span><div><h3>Secure by default</h3><p>Your environments live in your private network.</p></div></div><div className="guide-steps"><div><span>01</span><p>Connect through your configured private network access method.</p></div><div><span>02</span><p>Use your RDP client to connect to the private IP.</p></div><div><span>03</span><p>Stop or delete your VM when you’re finished.</p></div></div><button className="panel-link" onClick={() => setSelectedSession(activeSessions[0] || null)}>See connection guide <ArrowRight size={15} /></button></div>
              <div className="info-panel activity-panel"><div className="panel-title-row"><span className="panel-icon blue"><Activity size={18} /></span><div><h3>Recent activity</h3><p>Your latest environment changes.</p></div></div>{activeSessions.slice(0, 3).length ? <div className="activity-list">{activeSessions.slice(0, 3).map((session) => <div className="activity-row" key={session.id}><span className={`activity-dot ${session.status === "running" ? "active" : ""}`} /><span><b>{session.name}</b><small>{statusLabel(session.status)}</small></span><time>{prettyDate(session.created_at)}</time></div>)}</div> : <div className="activity-empty">Activity will appear here when you create an environment.</div>}</div>
            </div>
          </>}

          {view === "environments" && <><div className="welcome-row compact"><div><div className="page-eyebrow">WORKSPACE</div><h1>Environments</h1><p className="page-subtitle">Create, connect to, and manage your temporary PCs.</p></div><button className="primary-button create-top-button" disabled={!selectedProviderConnected} onClick={() => setCreateOpen(true)}><Plus size={17} /> New environment</button></div>{!selectedProviderConnected && <div className="provider-banner"><span className="banner-symbol"><Shield size={20} /></span><div><b>{selectedProvider?.name || "Cloud provider"} isn’t connected</b><p>{providerMessage} Review setup requirements on the <button className="inline-link" onClick={() => setView("providers")}>Cloud providers</button> page.</p></div></div>}{loading ? <div className="loading-panel"><RefreshCw size={18} className="spin" /> Loading environments…</div> : activeSessions.length ? <div className="session-grid all-sessions">{activeSessions.map((session) => <SessionCard key={session.id} session={session} now={clock} onManage={manageSession} onConnect={setSelectedSession} busyAction={busyAction} />)}</div> : <EmptyState configured={selectedProviderConnected} onCreate={() => setCreateOpen(true)} />}</>}

          {view === "providers" && <ProvidersPage
            providers={providers}
            diagnostics={diagnostics}
            selectedProviderId={selectedProviderId}
            checked={providerChecked}
            onSelect={setProviderSelection}
            onRefresh={() => void loadData(true)}
            onDemo={() => setView("demo")}
          />}

          {view === "demo" && <DemoPage onExit={() => setView("providers")} />}

          {view === "account" && <><div className="welcome-row compact"><div><div className="page-eyebrow">PREFERENCES</div><h1>Account settings</h1><p className="page-subtitle">Manage the details associated with your workspace.</p></div></div><div className="settings-layout"><div className="settings-nav"><div className="settings-nav-item active"><Users size={17} /> Personal profile</div><div className="settings-nav-item"><ShieldCheck size={17} /> Security &amp; privacy</div></div><form className="settings-card" onSubmit={saveAccount}><div className="settings-heading"><span className="settings-avatar">{(profile?.full_name || email).slice(0, 1).toUpperCase()}</span><div><h2>Personal profile</h2><p>Your name is shown in your workspace.</p></div></div><label className="settings-label">Full name<input value={profileName} onChange={(event) => setProfileName(event.target.value)} minLength={2} maxLength={80} required /></label><label className="settings-label">Email address<input value={email} readOnly /><small>Email is managed by your sign-in provider.</small></label><div className="settings-divider" /><div className="settings-security"><span><LockKeyhole size={17} /><b>Authentication protected</b></span><p>FLIX never stores your sign-in password or displays VM credentials.</p></div><div className="settings-actions"><button className="secondary-button" type="button" onClick={() => void signOut()}>Sign out</button><button className="primary-button" disabled={busyAction === "account"}>{busyAction === "account" ? "Saving…" : "Save changes"}</button></div></form></div></>}

          {view === "admin" && <><div className="welcome-row compact"><div><div className="page-eyebrow">MANAGEMENT</div><h1>Admin dashboard</h1><p className="page-subtitle">A high-level view of workspace usage.</p></div><span className="admin-chip"><ShieldCheck size={15} /> Admin access</span></div>{adminError && <div role="alert" className="toast toast-error">{adminError}</div>}{adminData ? <><div className="metric-grid admin-metrics"><Metric label="Registered users" value={adminData.counts.users} icon={<Users size={18} />} tone="purple" /><Metric label="Environments created" value={adminData.counts.sessions} icon={<Monitor size={18} />} tone="blue" /><Metric label="Currently running" value={adminData.counts.running} icon={<Activity size={18} />} tone="green" /></div><div className="admin-table-card"><div className="table-heading"><div><h2>Recent users</h2><p>Latest accounts in this workspace.</p></div><span>{adminData.users.length} shown</span></div><div className="table-scroll"><table><thead><tr><th>USER</th><th>EMAIL</th><th>JOINED</th></tr></thead><tbody>{adminData.users.map((item) => <tr key={item.id}><td><span className="table-user-avatar">{(item.full_name || item.email).slice(0, 1).toUpperCase()}</span>{item.full_name || "Unnamed user"}</td><td>{item.email}</td><td>{prettyDate(item.created_at)}</td></tr>)}</tbody></table></div></div></> : !adminError && <div className="loading-panel"><RefreshCw size={18} className="spin" /> Loading administrator data…</div>}</>}

          <footer className="dashboard-footer"><span>FLIX Cloud PC <b>·</b> Temporary workspaces, securely managed.</span><span><a href="https://learn.microsoft.com/azure/bastion/" target="_blank" rel="noreferrer">Azure Bastion <ExternalLink size={12} /></a></span></footer>
        </div>
      </section>
      {createOpen && selectedProvider && <CreateModal providerId={selectedProviderId} providerName={selectedProvider.name} providerSizes={selectedProvider.sizes} onClose={() => setCreateOpen(false)} onCreated={async () => { setCreateOpen(false); await loadData(); setView("environments"); setNotice(`Environment request sent to ${selectedProvider.name}. Status will update as it provisions.`); }} />}
      {selectedSession && <ConnectModal session={selectedSession} onClose={() => setSelectedSession(null)} />}
    </main>
  );
}

function SessionCard({ session, now, onManage, onConnect, busyAction }: {
  session: SessionView;
  now: number;
  onManage: (session: SessionView, action: "start" | "stop" | "delete") => void;
  onConnect: (session: SessionView) => void;
  busyAction: string;
}) {
  const size = VM_SIZES[session.vm_size as VmSize];
  const isExpired = now >= new Date(session.expires_at).getTime();
  const isBusy = ["provisioning", "starting", "stopping", "deleting"].includes(session.status) || isExpired;
  const displayStatus = isExpired && !["deleted", "expired"].includes(session.status) ? "expired" : session.status;
  return <article className="session-card">
    <div className="session-card-top"><span className="windows-mark"><Monitor size={19} /></span><button className="icon-button more-button" aria-label={`Actions for ${session.name}`} onClick={() => onManage(session, "delete")} title="Delete environment"><MoreHorizontal size={19} /></button></div>
    <div className="session-name-row"><h3>{session.name}</h3><span className={`status-pill status-${displayStatus}`}><i />{statusLabel(displayStatus)}</span></div>
    <div className="session-meta">{size?.label || session.vm_size} <span>·</span> {session.provider_id.toUpperCase()} <span>·</span> {prettyDate(session.created_at)}</div>
    <div className="resource-grid">
      <div><Cpu size={15} /><span><b>{session.cpu_cores}</b><small>vCPU</small></span></div>
      <div><Database size={15} /><span><b>{session.ram_gb} GB</b><small>Memory</small></span></div>
      <div><HardDrive size={15} /><span><b>{session.storage_gb} GB</b><small>Storage</small></span></div>
    </div>
    <div className="session-expiry"><span><Clock3 size={15} /> Expires in</span><b>{formatTimeLeft(session.expires_at, now)}</b></div>
    {session.status === "unknown" && <div className="session-warning">Unable to verify this session with its cloud provider right now.</div>}
    <div className="session-card-actions">
      {session.status === "running" && !isExpired ? <button className="secondary-button" disabled={isBusy || busyAction.startsWith(session.id)} onClick={() => onManage(session, "stop")}><Square size={14} /> Stop</button>
        : session.status === "stopped" && !isExpired ? <button className="secondary-button" disabled={isBusy || busyAction.startsWith(session.id)} onClick={() => onManage(session, "start")}><ArrowRight size={14} /> Start</button>
        : <button className="secondary-button" disabled><RefreshCw size={14} className={["provisioning", "starting", "stopping", "deleting"].includes(session.status) ? "spin" : ""} /> {session.status === "unknown" ? "Unavailable" : statusLabel(displayStatus)}</button>}
      <button className="primary-button card-connect" disabled={session.status !== "running" || isExpired} onClick={() => onConnect(session)}>Connect <ArrowRight size={15} /></button>
    </div>
  </article>;
}

function EmptyState({ configured, onCreate }: { configured: boolean; onCreate: () => void }) {
  return <div className="empty-state"><span className="empty-icon"><Cloud size={25} /></span><h3>No environments yet</h3><p>Your temporary Windows PCs will show up here once created.</p><button className="primary-button" disabled={!configured} onClick={onCreate}><Plus size={16} /> Create an environment</button>{!configured && <small>Connect a provider to enable provisioning.</small>}</div>;
}

function CreateModal({ providerId, providerName, providerSizes, onClose, onCreated }: {
  providerId: string;
  providerName: string;
  providerSizes: ProviderInfo["sizes"];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("My dev PC");
  const [size, setSize] = useState(providerSizes[0]?.id || "");
  const [durationHours, setDurationHours] = useState(4);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ providerId, name, size, durationHours, username, password })
      });
      await readApiResponse<{ session: SessionView }>(response, `${providerName} could not create this environment.`);
      setPassword("");
      setUsername("");
      onCreated();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : `${providerName} could not create this environment.`);
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="create-modal modal-card" role="dialog" aria-modal="true" aria-labelledby="create-title">
    <div className="modal-header"><div><span className="modal-overline">NEW WORKSPACE · {providerName.toUpperCase()}</span><h2 id="create-title">Create an environment</h2><p>Provision a real Windows VM through {providerName}. One active environment per account.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
    <form onSubmit={submit}>
      <label className="modal-label">Environment name<input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={40} required /></label>
      <div className="modal-label">Choose a size<div className="size-options">{providerSizes.map((choice) => <button key={choice.id} type="button" className={size === choice.id ? "size-option selected" : "size-option"} onClick={() => setSize(choice.id)}><span className="size-radio">{size === choice.id && <i />}</span><span className="size-title">{choice.title}<small>{choice.description}</small></span><span className="size-spec">{choice.cpu} CPU<br />{choice.ram} GB RAM</span></button>)}</div></div>
      <label className="modal-label">Windows username<div className="password-field"><input value={username} onChange={(event) => setUsername(event.target.value)} minLength={3} maxLength={20} pattern="[a-zA-Z][a-zA-Z0-9]{2,19}" autoComplete="off" placeholder="Choose a username" required /></div><small>Keep this somewhere safe; FLIX won’t store or show it again.</small></label>
      <label className="modal-label">Windows password<div className="password-field"><input type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} minLength={12} maxLength={123} autoComplete="new-password" placeholder="12+ characters, mixed case, number and symbol" required /><button type="button" className="reveal-button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button></div><small>Sent securely to {providerName} for provisioning; never saved in FLIX or shown in responses.</small></label>
      <label className="modal-label">Auto-expire after<select value={durationHours} onChange={(event) => setDurationHours(Number(event.target.value))}><option value={1}>1 hour</option><option value={2}>2 hours</option><option value={4}>4 hours</option><option value={8}>8 hours</option></select></label>
      <div className="modal-security"><ShieldCheck size={16} /><span>This VM uses your configured private network. FLIX does not open a public RDP port.</span></div>
      {error && <div role="alert" className="form-message error">{error}</div>}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? <><RefreshCw size={15} className="spin" /> Provisioning…</> : <>Create environment <ArrowRight size={15} /></>}</button></div>
    </form>
  </section></div>;
}

function ConnectModal({ session, onClose }: { session: SessionView; onClose: () => void }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="connect-modal modal-card" role="dialog" aria-modal="true" aria-labelledby="connect-title">
    <div className="modal-header"><div><span className="modal-overline">REMOTE DESKTOP</span><h2 id="connect-title">Connect to {session.name}</h2><p>Use a secure private route to reach your workstation.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
    <div className="connection-address"><span><Monitor size={16} /> PRIVATE IP ADDRESS</span><code>{session.private_ip || "Not assigned yet"}</code><small>This address is only reachable from the VM’s configured private network.</small></div>
    <div className="setup-instructions"><h3>Connect with Remote Desktop</h3><ol><li><span>1</span><p>Connect through the private network access method configured for this cloud provider.</p></li><li><span>2</span><p>On Android, install Microsoft’s <b>Windows App</b>. On Windows, open <b>Remote Desktop Connection</b>.</p></li><li><span>3</span><p>Enter the private IP above and sign in using the Windows username and password you chose during setup.</p></li></ol></div>
    <div className="connect-notice"><ShieldCheck size={17} /><p>FLIX never stores or reveals your Windows password. If you didn’t save it, reset the VM credentials with your cloud provider before connecting.</p></div>
    <div className="modal-actions">{session.provider_id === "azure" && <a className="secondary-button" href="https://learn.microsoft.com/azure/bastion/" target="_blank" rel="noreferrer">Azure Bastion guide <SquareArrowOutUpRight size={14} /></a>}<button className="primary-button" onClick={onClose}>Done</button></div>
  </section></div>;
}

function ProvidersPage({ providers, diagnostics, selectedProviderId, checked, onSelect, onRefresh, onDemo }: {
  providers: ProviderInfo[];
  diagnostics: DeploymentDiagnostics | null;
  selectedProviderId: string;
  checked: boolean;
  onSelect: (id: string) => void;
  onRefresh: () => void;
  onDemo: () => void;
}) {
  const connectionLabel = (connection: ProviderInfo["connection"]) => ({
    connected: "Connected",
    not_configured: "Not configured",
    error: "Connection failed",
    unavailable: "Unavailable"
  })[connection];

  return <section className="providers-page">
    <div className="welcome-row compact">
      <div><div className="page-eyebrow">CLOUD SETUP</div><h1>Cloud providers</h1><p className="page-subtitle">Choose a verified provider. Connection is checked against its real API.</p></div>
      <button className="secondary-button" onClick={onRefresh}><RefreshCw size={15} /> Refresh status</button>
    </div>
    <div className="provider-list">
      {providers.map((provider) => {
        const selected = selectedProviderId === provider.id;
        const connected = provider.available && provider.connection === "connected";
        return <article className={`provider-card ${selected ? "provider-card-selected" : ""}`} key={provider.id}>
          <div className="provider-card-heading">
            <span className="provider-card-icon"><Cloud size={21} /></span>
            <div className="provider-card-title"><h2>{provider.name}</h2><span className={`provider-state state-${provider.connection}`}><i />{checked ? connectionLabel(provider.connection) : "Checking…"}</span></div>
            {selected && <span className="selected-provider-tag">Selected</span>}
          </div>
          <p className="provider-card-message">{provider.message}</p>
          {provider.credentials.length > 0 && <div className="provider-setup-block">
            <h3>Render environment variables</h3>
            <div className="credential-list">{provider.credentials.map((credential) => <div className="credential-row" key={credential.name}><code>{credential.name}</code><span>{credential.description}</span></div>)}</div>
          </div>}
          {provider.sizes.length > 0 && <div className="provider-setup-block">
            <h3>Supported VM sizes</h3>
            <div className="provider-size-list">{provider.sizes.map((size) => <span key={size.id}>{size.title} · {size.cpu} CPU · {size.ram} GB RAM</span>)}</div>
          </div>}
          <div className="provider-setup-block">
            <h3>{provider.credentials.length ? "Setup steps" : "Availability"}</h3>
            <ol className="provider-steps">{provider.setup.map((step) => <li key={step}>{step}</li>)}</ol>
          </div>
          <div className="provider-card-actions">
            <button className={selected ? "secondary-button" : "primary-button"} disabled={!provider.available} onClick={() => onSelect(provider.id)}>
              {provider.available ? selected ? "Currently selected" : "Select provider" : "Not available"}
            </button>
            {selected && <span>{connected ? "Real provisioning is enabled." : "Real provisioning stays disabled until connected."}</span>}
          </div>
        </article>;
      })}
      {!providers.length && <div className="loading-panel"><RefreshCw size={17} className="spin" />{checked ? "Provider status could not be loaded." : "Checking provider status…"}</div>}
    </div>
    {diagnostics && <section className="deployment-diagnostics" aria-labelledby="diagnostics-title">
      <h2 id="diagnostics-title">Supabase &amp; deployment checks</h2>
      <div className="diagnostic-grid">
        <div className={`diagnostic-item ${diagnostics.environment.supabaseUrl ? "diagnostic-ok" : "diagnostic-error"}`}><b>Project URL</b><span>{diagnostics.environment.supabaseUrl ? "Set in Render" : "Missing NEXT_PUBLIC_SUPABASE_URL"}</span></div>
        <div className={`diagnostic-item ${diagnostics.environment.supabaseAnonKey ? "diagnostic-ok" : "diagnostic-error"}`}><b>Public anon key</b><span>{diagnostics.environment.supabaseAnonKey ? "Set in Render" : "Missing NEXT_PUBLIC_SUPABASE_ANON_KEY"}</span></div>
        <div className={`diagnostic-item ${diagnostics.environment.supabaseServiceRoleKey ? "diagnostic-ok" : "diagnostic-error"}`}><b>Server service-role key</b><span>{diagnostics.environment.supabaseServiceRoleKey ? "Set in Render" : "Missing SUPABASE_SERVICE_ROLE_KEY"}</span></div>
        {Object.entries(diagnostics.database).map(([name, check]) => <div className={`diagnostic-item ${check.ok ? "diagnostic-ok" : "diagnostic-error"}`} key={name}><b>{name === "providerMigration" ? "Provider migration (002)" : name === "cloudSessions" ? "Environment table" : "Profile table"}</b><span>{check.message}</span>{check.code && <small>Database code: {check.code}</small>}</div>)}
      </div>
      <p>Server API uses the Supabase service-role key, which bypasses RLS. Keep it secret; users’ access is still scoped by authenticated user ID in each route.</p>
    </section>}
    <div className="demo-invite"><div><b>Just want to explore the interface?</b><p>Open a clearly labeled, read-only preview. It never creates or connects to a cloud VM.</p></div><button className="secondary-button" onClick={onDemo}><FlaskConical size={15} /> Open demo mode</button></div>
  </section>;
}

function DemoPage({ onExit }: { onExit: () => void }) {
  return <section className="demo-page">
    <div className="demo-warning" role="status"><FlaskConical size={20} /><div><b>DEMO MODE — sample interface only</b><p>Nothing on this page is a real cloud environment. No provider API is called, and no VM is created, started, or billed.</p></div></div>
    <div className="welcome-row compact"><div><div className="page-eyebrow">READ-ONLY PREVIEW</div><h1>Example workspace</h1><p className="page-subtitle">A preview of how environment details can appear after real provisioning.</p></div><button className="secondary-button" onClick={onExit}>Exit demo</button></div>
    <div className="metric-grid demo-metrics">
      <div className="metric-card"><span className="metric-icon purple"><Monitor size={18} /></span><span className="metric-label">Example environments</span><b className="metric-value">1</b><small>Sample display only</small></div>
      <div className="metric-card"><span className="metric-icon green"><Activity size={18} /></span><span className="metric-label">Provider status</span><b className="metric-value demo-metric-text">Not connected</b><small>No provider API request</small></div>
      <div className="metric-card"><span className="metric-icon blue"><Cpu size={18} /></span><span className="metric-label">Example compute</span><b className="metric-value">2<em> vCPU</em></b><small>Illustrative values only</small></div>
      <div className="metric-card"><span className="metric-icon amber"><Clock3 size={18} /></span><span className="metric-label">Example duration</span><b className="metric-value">4<em> hrs</em></b><small>Not an active timer</small></div>
    </div>
    <article className="demo-environment-card">
      <div className="demo-sample-label"><FlaskConical size={15} /> SAMPLE CARD · NOT A REAL VM</div>
      <div className="session-card-top"><span className="windows-mark"><Monitor size={19} /></span><span className="demo-status">Preview only</span></div>
      <h2>Example development environment</h2>
      <p>This sample shows the layout only. It has no cloud resource ID, IP address, provider, or working controls.</p>
      <div className="resource-grid"><div><Cpu size={15} /><span><b>2</b><small>Example vCPU</small></span></div><div><Database size={15} /><span><b>4 GB</b><small>Example memory</small></span></div><div><HardDrive size={15} /><span><b>128 GB</b><small>Example storage</small></span></div></div>
      <div className="demo-disabled-actions"><button className="secondary-button" disabled>Start (demo disabled)</button><button className="primary-button" disabled>Connect (demo disabled)</button></div>
    </article>
    <button className="text-button demo-exit-link" onClick={onExit}>Return to cloud provider setup <ArrowRight size={15} /></button>
  </section>;
}

function Metric({ label, value, icon, tone }: { label: string; value: number; icon: React.ReactNode; tone: string }) {
  return <div className="metric-card admin-metric-card"><span className={`metric-icon ${tone}`}>{icon}</span><span className="metric-label">{label}</span><b className="metric-value">{value}</b></div>;
}
