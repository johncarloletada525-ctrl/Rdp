"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity, ArrowRight, Bell, ChevronDown, CircleHelp, Clock3, Cloud, Code2, Cpu,
  Database, ExternalLink, HardDrive, LayoutDashboard, LockKeyhole, LogOut, Menu,
  Monitor, MoreHorizontal, Plus, RefreshCw, Settings2, Shield, ShieldCheck,
  Square, SquareArrowOutUpRight, Users, X
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { readApiResponse } from "@/lib/api-response";
import { VM_SIZES, type VmSize } from "@/lib/vm-sizes";
import type { SessionView } from "@/lib/session-types";

type Profile = { id: string; full_name: string; email: string; is_admin: boolean; created_at: string };
type ViewName = "overview" | "environments" | "account" | "admin";
type AdminData = {
  counts: { users: number; sessions: number; running: number };
  users: Array<{ id: string; full_name: string; email: string; created_at: string }>;
  sessions: Array<{ id: string; status: string; created_at: string }>;
};

const SIZE_CHOICES: Array<{ size: VmSize; title: string; description: string }> = [
  { size: "Standard_B2s", title: "Balanced", description: "A great place to start" },
  { size: "Standard_D2s_v5", title: "Performance", description: "More memory for your tools" },
  { size: "Standard_D4s_v5", title: "Power", description: "For heavier builds and multitasking" }
];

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

export default function DashboardClient({ email }: { email: string }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const router = useRouter();
  const [view, setView] = useState<ViewName>("overview");
  const [sessions, setSessions] = useState<SessionView[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [providerConfigured, setProviderConfigured] = useState(false);
  const [providerChecked, setProviderChecked] = useState(false);
  const [providerMessage, setProviderMessage] = useState("Checking Azure connection…");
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
      const [sessionResponse, accountResponse] = await Promise.all([fetch("/api/sessions"), fetch("/api/account")]);
      if (sessionResponse.status === 401 || accountResponse.status === 401) {
        router.replace("/");
        return;
      }
      const sessionBody = await readApiResponse<{
        sessions: SessionView[];
        providerConfigured: boolean;
        providerMessage: string;
      }>(sessionResponse, "Unable to load environments.");
      const accountBody = await readApiResponse<{ profile: Profile }>(accountResponse, "Unable to load account.");
      setSessions(sessionBody.sessions);
      setProviderConfigured(sessionBody.providerConfigured);
      setProviderChecked(true);
      setProviderMessage(sessionBody.providerMessage);
      setProfile(accountBody.profile);
      setProfileName(accountBody.profile.full_name || "");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Something went wrong while loading your workspace.";
      setError(message);
      setProviderChecked(true);
      setProviderConfigured(false);
      setProviderMessage("Azure connection status is unavailable.");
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
  const runningCount = activeSessions.filter((session) => session.status === "running").length;
  const firstName = profile?.full_name?.split(" ")[0] || email.split("@")[0];
  const nav = [
    { id: "overview" as const, label: "Overview", icon: LayoutDashboard },
    { id: "environments" as const, label: "Environments", icon: Monitor },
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
            <span className="provider-indicator" title={providerMessage}><i className={providerConfigured ? "online-dot" : "offline-dot"} />{!providerChecked ? "Checking Azure…" : providerConfigured ? "Azure connected" : "Provider not connected"}</span>
            <button className="icon-button header-bell" title="Notifications" aria-label="Notifications"><Bell size={18} /><i /></button>
            <button className="header-avatar">{(profile?.full_name || email).slice(0, 1).toUpperCase()}</button>
          </div>
        </header>
        <div className="page-content">
          {(error || notice) && <div className={error ? "toast toast-error" : "toast toast-success"} role={error ? "alert" : "status"}><span>{error || notice}</span><button aria-label="Dismiss message" onClick={() => { setError(""); setNotice(""); }}><X size={16} /></button></div>}
          {view === "overview" && <>
            <div className="welcome-row">
              <div><div className="page-eyebrow">YOUR CLOUD WORKSPACE</div><h1>Good to see you, {firstName}<span className="wave">.</span></h1><p className="page-subtitle">A clear view of your development environments.</p></div>
              <button className="primary-button create-top-button" disabled={!providerConfigured} onClick={() => setCreateOpen(true)}><Plus size={17} /> New environment</button>
            </div>
            {!providerConfigured && <div className="provider-banner"><span className="banner-symbol"><Shield size={20} /></span><div><b>Connect your cloud provider to get started</b><p>{providerMessage} Add the required Azure settings in your Render service’s Environment page, then redeploy.</p></div></div>}
            <div className="metric-grid">
              <div className="metric-card"><span className="metric-icon purple"><Monitor size={18} /></span><span className="metric-label">Environments</span><b className="metric-value">{loading ? "—" : activeSessions.length}</b><small>Created in your workspace</small><span className="metric-sparkline spark-purple"><i /><i /><i /><i /><i /><i /><i /><i /></span></div>
              <div className="metric-card"><span className="metric-icon green"><Activity size={18} /></span><span className="metric-label">Currently running</span><b className="metric-value">{loading ? "—" : runningCount}</b><small>{runningCount ? "Provider confirmed" : "No active sessions"}</small><span className="metric-sparkline spark-green"><i /><i /><i /><i /><i /><i /><i /><i /></span></div>
              <div className="metric-card"><span className="metric-icon blue"><Cpu size={18} /></span><span className="metric-label">Compute allocated</span><b className="metric-value">{activeSessions.reduce((sum, session) => sum + session.cpu_cores, 0)}<em> vCPU</em></b><small>Across your environments</small><span className="metric-sparkline spark-blue"><i /><i /><i /><i /><i /><i /><i /><i /></span></div>
              <div className="metric-card"><span className="metric-icon amber"><Clock3 size={18} /></span><span className="metric-label">Session duration</span><b className="metric-value">8<em> hrs max</em></b><small>Choose 1–8 hours at creation</small><span className="metric-sparkline spark-amber"><i /><i /><i /><i /><i /><i /><i /><i /></span></div>
            </div>
            <div className="section-heading"><div><h2>Your environments</h2><p>Manage your temporary Windows development PCs.</p></div><button className="text-button" onClick={() => setView("environments")}>View all <ArrowRight size={15} /></button></div>
            {loading ? <div className="loading-panel"><RefreshCw size={18} className="spin" /> Connecting to your workspace…</div> : activeSessions.length === 0 ? <EmptyState configured={providerConfigured} onCreate={() => setCreateOpen(true)} /> : <div className="session-grid">{activeSessions.slice(0, 3).map((session) => <SessionCard key={session.id} session={session} now={clock} onManage={manageSession} onConnect={setSelectedSession} busyAction={busyAction} />)}</div>}
            <div className="lower-grid">
              <div className="info-panel guide-panel"><div className="panel-title-row"><span className="panel-icon"><ShieldCheck size={18} /></span><div><h3>Secure by default</h3><p>Your environments live in your private network.</p></div></div><div className="guide-steps"><div><span>01</span><p>Connect through your private network or Azure Bastion.</p></div><div><span>02</span><p>Use your RDP client to connect to the private IP.</p></div><div><span>03</span><p>Stop or delete your VM when you’re finished.</p></div></div><button className="panel-link" onClick={() => setSelectedSession(activeSessions[0] || null)}>See connection guide <ArrowRight size={15} /></button></div>
              <div className="info-panel activity-panel"><div className="panel-title-row"><span className="panel-icon blue"><Activity size={18} /></span><div><h3>Recent activity</h3><p>Your latest environment changes.</p></div></div>{activeSessions.slice(0, 3).length ? <div className="activity-list">{activeSessions.slice(0, 3).map((session) => <div className="activity-row" key={session.id}><span className={`activity-dot ${session.status === "running" ? "active" : ""}`} /><span><b>{session.name}</b><small>{statusLabel(session.status)}</small></span><time>{prettyDate(session.created_at)}</time></div>)}</div> : <div className="activity-empty">Activity will appear here when you create an environment.</div>}</div>
            </div>
          </>}

          {view === "environments" && <><div className="welcome-row compact"><div><div className="page-eyebrow">WORKSPACE</div><h1>Environments</h1><p className="page-subtitle">Create, connect to, and manage your temporary PCs.</p></div><button className="primary-button create-top-button" disabled={!providerConfigured} onClick={() => setCreateOpen(true)}><Plus size={17} /> New environment</button></div>{!providerConfigured && <div className="provider-banner"><span className="banner-symbol"><Shield size={20} /></span><div><b>Azure provider isn’t connected</b><p>{providerMessage} Add the required Azure settings in your Render service’s Environment page, then redeploy.</p></div></div>}{loading ? <div className="loading-panel"><RefreshCw size={18} className="spin" /> Loading environments…</div> : activeSessions.length ? <div className="session-grid all-sessions">{activeSessions.map((session) => <SessionCard key={session.id} session={session} now={clock} onManage={manageSession} onConnect={setSelectedSession} busyAction={busyAction} />)}</div> : <EmptyState configured={providerConfigured} onCreate={() => setCreateOpen(true)} />}</>}

          {view === "account" && <><div className="welcome-row compact"><div><div className="page-eyebrow">PREFERENCES</div><h1>Account settings</h1><p className="page-subtitle">Manage the details associated with your workspace.</p></div></div><div className="settings-layout"><div className="settings-nav"><div className="settings-nav-item active"><Users size={17} /> Personal profile</div><div className="settings-nav-item"><ShieldCheck size={17} /> Security &amp; privacy</div></div><form className="settings-card" onSubmit={saveAccount}><div className="settings-heading"><span className="settings-avatar">{(profile?.full_name || email).slice(0, 1).toUpperCase()}</span><div><h2>Personal profile</h2><p>Your name is shown in your workspace.</p></div></div><label className="settings-label">Full name<input value={profileName} onChange={(event) => setProfileName(event.target.value)} minLength={2} maxLength={80} required /></label><label className="settings-label">Email address<input value={email} readOnly /><small>Email is managed by your sign-in provider.</small></label><div className="settings-divider" /><div className="settings-security"><span><LockKeyhole size={17} /><b>Authentication protected</b></span><p>FLIX never stores your sign-in password or displays VM credentials.</p></div><div className="settings-actions"><button className="secondary-button" type="button" onClick={() => void signOut()}>Sign out</button><button className="primary-button" disabled={busyAction === "account"}>{busyAction === "account" ? "Saving…" : "Save changes"}</button></div></form></div></>}

          {view === "admin" && <><div className="welcome-row compact"><div><div className="page-eyebrow">MANAGEMENT</div><h1>Admin dashboard</h1><p className="page-subtitle">A high-level view of workspace usage.</p></div><span className="admin-chip"><ShieldCheck size={15} /> Admin access</span></div>{adminError && <div role="alert" className="toast toast-error">{adminError}</div>}{adminData ? <><div className="metric-grid admin-metrics"><Metric label="Registered users" value={adminData.counts.users} icon={<Users size={18} />} tone="purple" /><Metric label="Environments created" value={adminData.counts.sessions} icon={<Monitor size={18} />} tone="blue" /><Metric label="Currently running" value={adminData.counts.running} icon={<Activity size={18} />} tone="green" /></div><div className="admin-table-card"><div className="table-heading"><div><h2>Recent users</h2><p>Latest accounts in this workspace.</p></div><span>{adminData.users.length} shown</span></div><div className="table-scroll"><table><thead><tr><th>USER</th><th>EMAIL</th><th>JOINED</th></tr></thead><tbody>{adminData.users.map((item) => <tr key={item.id}><td><span className="table-user-avatar">{(item.full_name || item.email).slice(0, 1).toUpperCase()}</span>{item.full_name || "Unnamed user"}</td><td>{item.email}</td><td>{prettyDate(item.created_at)}</td></tr>)}</tbody></table></div></div></> : !adminError && <div className="loading-panel"><RefreshCw size={18} className="spin" /> Loading administrator data…</div>}</>}

          <footer className="dashboard-footer"><span>FLIX Cloud PC <b>·</b> Temporary workspaces, securely managed.</span><span><a href="https://learn.microsoft.com/azure/bastion/" target="_blank" rel="noreferrer">Azure Bastion <ExternalLink size={12} /></a></span></footer>
        </div>
      </section>
      {createOpen && <CreateModal onClose={() => setCreateOpen(false)} onCreated={async () => { setCreateOpen(false); await loadData(); setView("environments"); setNotice("Environment request sent to Azure. Status will update as the VM provisions."); }} />}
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
  const size = VM_SIZES[session.vm_size];
  const isExpired = now >= new Date(session.expires_at).getTime();
  const isBusy = ["provisioning", "starting", "stopping", "deleting"].includes(session.status) || isExpired;
  const displayStatus = isExpired && !["deleted", "expired"].includes(session.status) ? "expired" : session.status;
  return <article className="session-card">
    <div className="session-card-top"><span className="windows-mark"><Monitor size={19} /></span><button className="icon-button more-button" aria-label={`Actions for ${session.name}`} onClick={() => onManage(session, "delete")} title="Delete environment"><MoreHorizontal size={19} /></button></div>
    <div className="session-name-row"><h3>{session.name}</h3><span className={`status-pill status-${displayStatus}`}><i />{statusLabel(displayStatus)}</span></div>
    <div className="session-meta">{size.label} <span>·</span> Windows Server 2022 <span>·</span> {prettyDate(session.created_at)}</div>
    <div className="resource-grid">
      <div><Cpu size={15} /><span><b>{session.cpu_cores}</b><small>vCPU</small></span></div>
      <div><Database size={15} /><span><b>{session.ram_gb} GB</b><small>Memory</small></span></div>
      <div><HardDrive size={15} /><span><b>{session.storage_gb} GB</b><small>Storage</small></span></div>
    </div>
    <div className="session-expiry"><span><Clock3 size={15} /> Expires in</span><b>{formatTimeLeft(session.expires_at, now)}</b></div>
    {session.status === "unknown" && <div className="session-warning">Unable to verify this session with Azure right now.</div>}
    <div className="session-card-actions">
      {session.status === "running" && !isExpired ? <button className="secondary-button" disabled={isBusy || busyAction.startsWith(session.id)} onClick={() => onManage(session, "stop")}><Square size={14} /> Stop</button>
        : session.status === "stopped" && !isExpired ? <button className="secondary-button" disabled={isBusy || busyAction.startsWith(session.id)} onClick={() => onManage(session, "start")}><ArrowRight size={14} /> Start</button>
        : <button className="secondary-button" disabled><RefreshCw size={14} className={["provisioning", "starting", "stopping", "deleting"].includes(session.status) ? "spin" : ""} /> {session.status === "unknown" ? "Unavailable" : statusLabel(displayStatus)}</button>}
      <button className="primary-button card-connect" disabled={session.status !== "running" || isExpired} onClick={() => onConnect(session)}>Connect <ArrowRight size={15} /></button>
    </div>
  </article>;
}

function EmptyState({ configured, onCreate }: { configured: boolean; onCreate: () => void }) {
  return <div className="empty-state"><span className="empty-icon"><Cloud size={25} /></span><h3>No environments yet</h3><p>Your temporary Windows PCs will show up here once created.</p><button className="primary-button" disabled={!configured} onClick={onCreate}><Plus size={16} /> Create an environment</button>{!configured && <small>Connect Azure to enable provisioning.</small>}</div>;
}

function CreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState("My dev PC");
  const [size, setSize] = useState<VmSize>("Standard_B2s");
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
        body: JSON.stringify({ name, size, durationHours, username, password })
      });
      await readApiResponse<{ session: SessionView }>(response, "Azure could not create this environment.");
      setPassword("");
      setUsername("");
      onCreated();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Azure could not create this environment.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="create-modal modal-card" role="dialog" aria-modal="true" aria-labelledby="create-title">
    <div className="modal-header"><div><span className="modal-overline">NEW WORKSPACE</span><h2 id="create-title">Create an environment</h2><p>Provision a real Windows VM in your connected Azure network. One active environment per account.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
    <form onSubmit={submit}>
      <label className="modal-label">Environment name<input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={40} required /></label>
      <div className="modal-label">Choose a size<div className="size-options">{SIZE_CHOICES.map((choice) => <button key={choice.size} type="button" className={size === choice.size ? "size-option selected" : "size-option"} onClick={() => setSize(choice.size)}><span className="size-radio">{size === choice.size && <i />}</span><span className="size-title">{choice.title}<small>{choice.description}</small></span><span className="size-spec">{VM_SIZES[choice.size].cpu} CPU<br />{VM_SIZES[choice.size].ram} GB RAM</span></button>)}</div></div>
      <label className="modal-label">Windows username<div className="password-field"><input value={username} onChange={(event) => setUsername(event.target.value)} minLength={3} maxLength={20} pattern="[a-zA-Z][a-zA-Z0-9]{2,19}" autoComplete="off" placeholder="Choose a username" required /></div><small>Keep this somewhere safe; FLIX won’t store or show it again.</small></label>
      <label className="modal-label">Windows password<div className="password-field"><input type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} minLength={12} maxLength={123} autoComplete="new-password" placeholder="12+ characters, mixed case, number and symbol" required /><button type="button" className="reveal-button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button></div><small>Sent securely to Azure for provisioning; never saved in FLIX or shown in responses.</small></label>
      <label className="modal-label">Auto-expire after<select value={durationHours} onChange={(event) => setDurationHours(Number(event.target.value))}><option value={1}>1 hour</option><option value={2}>2 hours</option><option value={4}>4 hours</option><option value={8}>8 hours</option></select></label>
      <div className="modal-security"><ShieldCheck size={16} /><span>This VM uses your configured private subnet. No public RDP port is opened.</span></div>
      {error && <div role="alert" className="form-message error">{error}</div>}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? <><RefreshCw size={15} className="spin" /> Provisioning…</> : <>Create environment <ArrowRight size={15} /></>}</button></div>
    </form>
  </section></div>;
}

function ConnectModal({ session, onClose }: { session: SessionView; onClose: () => void }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="connect-modal modal-card" role="dialog" aria-modal="true" aria-labelledby="connect-title">
    <div className="modal-header"><div><span className="modal-overline">REMOTE DESKTOP</span><h2 id="connect-title">Connect to {session.name}</h2><p>Use a secure private route to reach your workstation.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
    <div className="connection-address"><span><Monitor size={16} /> PRIVATE IP ADDRESS</span><code>{session.private_ip || "Not assigned yet"}</code><small>This address is only reachable from the VM’s configured private network.</small></div>
    <div className="setup-instructions"><h3>Connect with Remote Desktop</h3><ol><li><span>1</span><p>Connect to your Azure virtual network, or open <b>Azure Bastion</b> for the VM.</p></li><li><span>2</span><p>On Android, install Microsoft’s <b>Windows App</b>. On Windows, open <b>Remote Desktop Connection</b>.</p></li><li><span>3</span><p>Enter the private IP above and sign in using the Windows username and password you chose during setup.</p></li></ol></div>
    <div className="connect-notice"><ShieldCheck size={17} /><p>FLIX never stores or reveals your Windows password. If you didn’t save it, reset the VM credentials in Azure before connecting.</p></div>
    <div className="modal-actions"><a className="secondary-button" href="https://learn.microsoft.com/azure/bastion/" target="_blank" rel="noreferrer">Azure Bastion guide <SquareArrowOutUpRight size={14} /></a><button className="primary-button" onClick={onClose}>Done</button></div>
  </section></div>;
}

function Metric({ label, value, icon, tone }: { label: string; value: number; icon: React.ReactNode; tone: string }) {
  return <div className="metric-card admin-metric-card"><span className={`metric-icon ${tone}`}>{icon}</span><span className="metric-label">{label}</span><b className="metric-value">{value}</b></div>;
}
