"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  FileText,
  Briefcase,
  BarChart3,
  ImageIcon,
  ExternalLink,
  LogOut,
  PanelLeftClose,
  PanelLeft,
  Shield,
  MessageSquare,
  MessagesSquare,
  Egg,
  ScrollText,
  KeyRound,
} from "lucide-react";
import { FolderKanban, Zap } from "@/components/ui/icons";

const NAV_ITEMS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/blogs", label: "Blogs", icon: FileText },
  { href: "/admin/projects", label: "Projects", icon: FolderKanban },
  { href: "/admin/experiences", label: "Experiences", icon: Briefcase },
  { href: "/admin/skills", label: "Skills", icon: Zap },
  { href: "/admin/media", label: "Media", icon: ImageIcon },
  { href: "/admin/resume", label: "Resume", icon: ScrollText },
  { href: "/admin/contacts", label: "Contacts", icon: MessageSquare },
  { href: "/admin/chats", label: "Chat History", icon: MessagesSquare },
  { href: "/admin/easter-eggs", label: "Easter Eggs", icon: Egg },
  { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
];

export default function AdminShell({ children }: { children: ReactNode }) {
  const [isAuth, setIsAuth] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();
  const [initialized, setInitialized] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [changeError, setChangeError] = useState("");
  const [changing, setChanging] = useState(false);
  const [loginNotice, setLoginNotice] = useState("");

  const handleChangePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (changing) return;
    setChangeError("");
    const form = new FormData(event.currentTarget);
    const currentPassword = String(form.get("currentPassword") || "");
    const newPassword = String(form.get("newPassword") || "");
    const confirmPassword = String(form.get("confirmPassword") || "");
    const length = Array.from(newPassword).length;
    if (length < 15 || length > 128) {
      setChangeError("New password must be 15 to 128 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setChangeError("New passwords do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setChangeError("Choose a password different from your current password.");
      return;
    }

    setChanging(true);
    try {
      const response = await fetch("/api/analytics/auth", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (response.status === 200) {
        setChangeOpen(false);
        setIsAuth(false);
        setError("");
        setLoginNotice("Password changed. Sign in with your new password.");
      } else if (response.status === 401 || response.status === 409) {
        setError("Your sign-in expired. Sign in again.");
        setIsAuth(false);
        setChangeOpen(false);
      } else if (response.status === 403) {
        setChangeError("Current password is incorrect.");
      } else if (response.status === 429) {
        setChangeError("Please wait before trying again.");
      } else {
        setChangeError("Could not change password. Please try again.");
      }
    } catch {
      setChangeError("Could not change password. Please try again.");
    } finally {
      setChanging(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/analytics/auth", { cache: "no-store", credentials: "same-origin" })
      .then((response) => response.json())
      .then((data: { authenticated?: boolean }) => {
        if (active) setIsAuth(data.authenticated === true);
      })
      .catch(() => {
        if (active) setIsAuth(false);
      })
      .finally(() => {
        if (!active) return;
        try {
          setCollapsed(localStorage.getItem("admin_sidebar_collapsed") === "true");
        } catch {
          setCollapsed(false);
        }
        setInitialized(true);
      });
    return () => { active = false; };
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      try {
        localStorage.setItem("admin_sidebar_collapsed", String(!prev));
      } catch {
        // The sidebar still works when browser storage is unavailable.
      }
      return !prev;
    });
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    try {
      const res = await fetch("/api/analytics/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      if (res.ok) {
        setIsAuth(true);
        setLoginNotice("");
      } else {
        const body = await res.json().catch(() => null);
        setError(typeof body?.error === "string" ? body.error : "Sign-in failed.");
      }
    } catch {
      setError("Authentication failed");
    } finally {
      setPassword("");
    }
  };

  const handleLogout = async () => {
    try {
      const response = await fetch("/api/analytics/auth", {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("logout failed");
      setIsAuth(false);
      setUsername("");
      setPassword("");
    } catch {
      setError("Could not sign out. Please try again.");
    }
  };

  if (!initialized) return null;

  if (!isAuth) {
    return (
      <div className="flex h-full items-center justify-center">
        <Card className="w-full max-w-sm">
          <CardHeader className="text-center">
            <div className="bg-primary/10 mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full">
              <Shield className="text-primary h-6 w-6" />
            </div>
            <CardTitle className="text-xl">Admin Panel</CardTitle>
            <CardDescription>Sign in to manage your content</CardDescription>
          </CardHeader>
          <CardContent>
            {loginNotice && <p role="status" className="mb-4 text-sm text-primary">{loginNotice}</p>}
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="admin-user" className="text-sm font-medium">
                  Username
                </label>
                <Input
                  id="admin-user"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoComplete="username"
                  placeholder="Enter username"
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="admin-pass" className="text-sm font-medium">
                  Password
                </label>
                <Input
                  id="admin-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  placeholder="Enter password"
                />
              </div>
              {error && (
                <p className="text-sm font-medium text-red-500">{error}</p>
              )}
              <Button type="submit" className="w-full">
                Sign in
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex h-full">
      {/* Sidebar */}
      <aside
        className={cn(
          "bg-muted/40 flex flex-col border-r transition-all duration-200",
          collapsed ? "w-16" : "w-60"
        )}
      >
        {/* Brand */}
        <div className="flex h-14 items-center gap-3 border-b px-4">
          {!collapsed && (
            <span className="text-sm font-semibold tracking-tight">
              Admin Panel
            </span>
          )}
          <Button
            variant="ghost"
            size="icon"
            className={cn("h-8 w-8 shrink-0", collapsed && "mx-auto")}
            onClick={toggleCollapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeft className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </Button>
        </div>

        {/* Navigation */}
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-2 py-2">
          {NAV_ITEMS.map((item) => {
            const isActive = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  collapsed && "justify-center px-0"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Bottom actions */}
        <div className="border-t p-2">
          <Separator className="my-1 hidden" />
          <Link
            href="/"
            target="_blank"
            title="Back to site"
            className={cn(
              "text-muted-foreground hover:bg-muted hover:text-foreground flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
              collapsed && "justify-center px-0"
            )}
          >
            <ExternalLink className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Back to site</span>}
          </Link>
          <button
            type="button"
            onClick={() => { setChangeError(""); setChangeOpen(true); }}
            title="Change password"
            aria-label="Change password"
            className={cn(
              "text-muted-foreground hover:bg-muted hover:text-foreground flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
              collapsed && "justify-center px-0"
            )}
          >
            <KeyRound className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Change password</span>}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title="Logout"
            className={cn(
              "text-muted-foreground hover:bg-muted hover:text-foreground flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
              collapsed && "justify-center px-0"
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      <Dialog open={changeOpen} onOpenChange={(open) => { if (!changing) setChangeOpen(open); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change password</DialogTitle>
            <DialogDescription>Use 15 to 128 characters for your new password. Changing it signs out all sessions.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleChangePassword} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="change-current" className="text-sm font-medium">Current password</label>
              <Input id="change-current" name="currentPassword" type="password" autoComplete="current-password" required disabled={changing} />
            </div>
            <div className="space-y-2">
              <label htmlFor="change-new" className="text-sm font-medium">New password</label>
              <Input id="change-new" name="newPassword" type="password" autoComplete="new-password" required disabled={changing} />
            </div>
            <div className="space-y-2">
              <label htmlFor="change-confirm" className="text-sm font-medium">Confirm new password</label>
              <Input id="change-confirm" name="confirmPassword" type="password" autoComplete="new-password" required disabled={changing} />
            </div>
            {changeError && <p role="alert" className="text-sm text-destructive">{changeError}</p>}
            <Button type="submit" className="w-full" disabled={changing}>{changing ? "Changing password…" : "Change password"}</Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Main area */}
      <main className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto w-full max-w-6xl">
          {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}
