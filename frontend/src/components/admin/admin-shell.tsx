import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, Lock, LogOut, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { SystemLabel } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginAdmin, verifyAdminToken } from "@/lib/api";

const ADMIN_NAV = [
  { to: "/admin", label: "OVERVIEW" },
  { to: "/admin/registrations", label: "REGISTRATIONS" },
] as const;

export function AdminShell({ title, children }: { title: string; children: ReactNode }) {
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authenticating, setAuthenticating] = useState(false);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const stored = sessionStorage.getItem("apex_admin_token");
        if (!stored) return;
        await verifyAdminToken(stored);
        if (active) setAuthToken(stored);
      } catch {
        try {
          sessionStorage.removeItem("apex_admin_token");
        } catch {}
      } finally {
        if (active) setCheckingSession(false);
      }
    }
    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = emailInput.trim();
    const password = passwordInput;
    if (!email || !password) {
      toast.error("Please enter both admin ID and password.");
      return;
    }

    setAuthenticating(true);
    try {
      const { token } = await loginAdmin({ email, password });
      sessionStorage.setItem("apex_admin_token", token);
      setAuthToken(token);
      setPasswordInput("");
      toast.success("ADMINISTRATIVE ACCESS GRANTED", {
        description: "Signed session verified.",
      });
    } catch (err: any) {
      toast.error("ACCESS DENIED", {
        description: err?.message || "Invalid email or password.",
      });
    } finally {
      setAuthenticating(false);
    }
  };

  const handleLogout = () => {
    try {
      sessionStorage.removeItem("apex_admin_token");
    } catch {}
    setAuthToken(null);
    setEmailInput("");
    setPasswordInput("");
    toast.info("ADMIN SESSION TERMINATED", {
      description: "You have been logged out of the control console.",
    });
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
          VERIFYING ADMIN SESSION...
        </div>
      </div>
    );
  }

  // If not authenticated, render strict administrative login gate
  if (!authToken) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-primary/40 bg-card/60 p-6 sm:p-8 backdrop-blur-xl shadow-[0_10px_40px_rgba(0,0,0,0.8)]">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 border border-primary/30 text-primary">
              <Lock className="h-6 w-6" />
            </div>
            <div className="mt-3">
              <SystemLabel className="text-primary text-xs">RESTRICTED TERMINAL</SystemLabel>
              <h1 className="font-display text-2xl font-black uppercase tracking-wider text-foreground mt-1">
                APEX//1.0 ADMIN
              </h1>
              <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                Authorized personnel only. Sign in with your administrator ID and password.
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <Label htmlFor="admin-email" className="text-xs font-mono uppercase text-muted-foreground">
                Admin ID (Email)
              </Label>
              <div className="relative mt-1.5">
                <Input
                  id="admin-email"
                  type="email"
                  autoComplete="username"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="Enter admin email..."
                  className="font-mono text-xs pr-10"
                />
                <Mail className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
              </div>
            </div>

            <div>
              <Label htmlFor="admin-password" className="text-xs font-mono uppercase text-muted-foreground">
                Password
              </Label>
              <div className="relative mt-1.5">
                <Input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter password..."
                  className="font-mono text-xs pr-16"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-8 top-2.5 text-muted-foreground/70 hover:text-foreground transition-colors"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
                <KeyRound className="absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground/60 pointer-events-none" />
              </div>
            </div>

            <Button type="submit" disabled={authenticating} className="w-full font-mono text-xs tracking-wider">
              {authenticating ? "AUTHENTICATING..." : "SIGN IN TO CONSOLE →"}
            </Button>
          </form>

          <div className="mt-6 border-t border-border/40 pt-4 text-center">
            <Link to="/" className="text-xs font-mono text-muted-foreground hover:text-foreground transition-colors">
              ← RETURN TO PUBLIC WEBSITE
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-8 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-4 sm:gap-6">
            <Link to="/" className="flex items-center gap-2 shrink-0 font-display text-sm font-black tracking-widest">
              <img
                src="/favicon-32x32.png"
                alt="APEX Logo"
                className="h-5 w-5 object-contain drop-shadow-[0_0_6px_rgba(225,29,72,0.5)]"
              />
              <span>
                APEX<span className="text-primary">//</span>1.0
              </span>
            </Link>
            <nav aria-label="Admin" className="hidden gap-1 md:flex">
              {ADMIN_NAV.map((n) => (
                <Link
                  key={n.to}
                  to={n.to}
                  className="rounded px-3 py-1.5 font-mono text-[0.68rem] tracking-[0.16em] text-muted-foreground hover:text-foreground transition-colors"
                  activeProps={{ className: "text-foreground bg-secondary font-bold" }}
                  activeOptions={{ exact: n.to === "/admin" }}
                >
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 font-mono text-[0.62rem] text-emerald-400">
              <ShieldCheck className="h-3 w-3" />
              AUTHENTICATED
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={handleLogout}
              className="h-7 px-2.5 font-mono text-[0.65rem] tracking-wider text-muted-foreground hover:text-destructive hover:border-destructive/40"
            >
              <LogOut className="h-3 w-3 mr-1" />
              LOCK CONSOLE
            </Button>
            <Link
              to="/"
              className="hidden sm:inline-flex rounded-md border border-border/60 bg-transparent px-3 py-1 font-mono text-[0.68rem] tracking-[0.16em] text-muted-foreground hover:text-foreground transition-colors"
            >
              EXIT →
            </Link>
          </div>
        </div>
        <nav aria-label="Admin mobile" className="flex gap-2 overflow-x-auto px-4 pb-2.5 md:hidden">
          {ADMIN_NAV.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="whitespace-nowrap rounded-md px-3 py-1.5 font-mono text-[0.68rem] tracking-[0.16em] text-muted-foreground bg-card/40 border border-border/40"
              activeProps={{ className: "text-primary font-bold bg-primary/10 border-primary/40" }}
              activeOptions={{ exact: n.to === "/admin" }}
            >
              {n.label}
            </Link>
          ))}
        </nav>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-10">
        <SystemLabel className="text-primary text-[0.65rem] sm:text-xs">ADMIN CONTROL CONSOLE</SystemLabel>
        <h1 className="mt-1.5 font-display text-2xl sm:text-3xl md:text-4xl font-black uppercase break-words">{title}</h1>
        <div className="mt-6 sm:mt-8">{children}</div>
      </div>
    </div>
  );
}
