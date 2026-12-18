"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Cloud, Eye, EyeOff, Fingerprint, LockKeyhole, Mail, Monitor, ShieldCheck, Sparkles } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function HomePage() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) {
      setError("Supabase is not configured. Add the public project URL and anon key, then reload.");
      return;
    }
    setBusy(true);
    setMessage("");
    setError("");
    const result = mode === "signup"
      ? await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: name.trim() }, emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard` }
        })
      : await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    if (mode === "signup" && !result.data.session) {
      setMessage("Check your inbox to verify your email, then sign in.");
      return;
    }
    router.push("/dashboard");
  }

  return (
    <main className="auth-page">
      <div className="auth-topbar">
        <Link className="brand" href="/" aria-label="FLIX Cloud PC home">
          <span className="brand-mark"><Cloud size={21} strokeWidth={2.5} /></span>
          <span>FLIX<span className="brand-light"> Cloud PC</span></span>
        </Link>
        <span className="topbar-note"><ShieldCheck size={15} /> Private by design</span>
      </div>
      <div className="auth-layout">
        <section className="auth-story">
          <div className="eyebrow"><span className="eyebrow-dot" /> YOUR CLOUD WORKSPACE</div>
          <h1>Your Windows<br /><span>workstation,</span><br />ready when you are.</h1>
          <p>Spin up a secure development PC in your cloud. Work from anywhere, then let it expire when you’re done.</p>
          <div className="story-points">
            <div><span className="story-icon"><Monitor size={18} /></span><span><b>Built for developers</b><small>Windows environments, configured for your workflow.</small></span></div>
            <div><span className="story-icon"><Fingerprint size={18} /></span><span><b>Your cloud. Your control.</b><small>Private networking. No shared or exposed credentials.</small></span></div>
          </div>
          <div className="auth-decoration"><div className="decoration-window"><div className="window-top"><i /><i /><i /><span>FLIX Workstation</span></div><div className="window-body"><div className="window-orb"><Cloud size={31} /></div><div className="window-lines"><i /><i /><i /></div><div className="window-status"><span /> Your workspace, on demand</div></div></div><span className="decoration-spark"><Sparkles size={18} /></span></div>
          <div className="auth-footnote">Temporary by default <span>·</span> Connected to your cloud provider</div>
        </section>
        <section className="auth-card">
          <div className="card-kicker">{mode === "signin" ? "WELCOME BACK" : "GET STARTED"}</div>
          <h2>{mode === "signin" ? "Sign in to FLIX" : "Create your account"}</h2>
          <p className="auth-subtitle">{mode === "signin" ? "Pick up right where you left off." : "Your cloud workspace is a few steps away."}</p>
          <div className="auth-tabs" role="tablist">
            <button type="button" className={mode === "signin" ? "active" : ""} onClick={() => { setMode("signin"); setError(""); setMessage(""); }}>Sign in</button>
            <button type="button" className={mode === "signup" ? "active" : ""} onClick={() => { setMode("signup"); setError(""); setMessage(""); }}>Create account</button>
          </div>
          <form onSubmit={submit} className="auth-form">
            {mode === "signup" && <label>Your name<div className="field-wrap"><span className="field-icon"><Fingerprint size={17} /></span><input required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="How should we call you?" /></div></label>}
            <label>Email address<div className="field-wrap"><span className="field-icon"><Mail size={17} /></span><input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" /></div></label>
            <label>Password<div className="field-wrap"><span className="field-icon"><LockKeyhole size={17} /></span><input type={showPassword ? "text" : "password"} required minLength={8} autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /><button type="button" className="reveal-button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
            {error && <div role="alert" className="form-message error">{error}</div>}
            {message && <div role="status" className="form-message success">{message}</div>}
            <button className="primary-button auth-submit" disabled={busy}>{busy ? "One moment…" : mode === "signin" ? "Sign in" : "Create account"}<ArrowRight size={17} /></button>
          </form>
          {!supabase && <div role="alert" className="form-message error">This deployment needs Supabase settings before sign-in is available.</div>}
          <div className="secure-note"><LockKeyhole size={14} /> Your account is protected by Supabase Auth.</div>
          <div className="auth-legal">By continuing, you agree to use FLIX Cloud PC responsibly and only within your provider’s terms.</div>
        </section>
      </div>
      <footer className="auth-footer"><span>© 2026 FLIX Cloud PC</span><span>Secure cloud workspaces, made simple.</span></footer>
    </main>
  );
}
