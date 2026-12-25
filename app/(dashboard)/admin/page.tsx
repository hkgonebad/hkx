"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAdminApi } from "@/hooks/useAdminApi";
import AdminHealthPanel from "@/components/admin/AdminHealthPanel";
import {
  Plus,
  RefreshCw,
} from "lucide-react";

interface Overview {
  status: "available" | "unavailable";
  counts: {
    blogs: number;
    projects: number;
    experiences: number;
    newContacts: number;
  } | null;
  recentContacts: Array<{
    id: string;
    name: string;
    email: string;
    message: string;
    status: string;
    notificationStatus: string;
    createdAt: string;
  }> | null;
}

export default function AdminDashboard() {
  const { apiFetch } = useAdminApi();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retry intentionally reloads overview data after the user clicks Retry.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await apiFetch<Overview>("/api/admin/overview");
      if (cancelled) return;
      if (!result.data) {
        setOverview(null);
        setLoadError(result.error || "Dashboard data could not be loaded.");
        return;
      }
      setOverview(result.data);
      if (result.data.status !== "available") {
        setLoadError("Dashboard counts and recent contacts are unavailable.");
        return;
      }
      setLoadError(null);
    })().catch(() => {
      if (!cancelled) {
        setOverview(null);
        setLoadError("Dashboard data could not be loaded.");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [apiFetch, retry]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground mt-1">
          Manage your portfolio content
        </p>
      </div>

      {loadError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-destructive/40 p-3 text-sm">
          <span>{loadError}</span>
          <Button variant="outline" size="sm" onClick={() => { setOverview(null); setRetry((value) => value + 1); }}>
            <RefreshCw className="mr-2 h-3.5 w-3.5" /> Retry
          </Button>
        </div>
      )}

      {/* Full database counts */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            { label: "Blogs", count: overview?.counts?.blogs, href: "/admin/blogs" },
            { label: "Projects", count: overview?.counts?.projects, href: "/admin/projects" },
            { label: "Experiences", count: overview?.counts?.experiences, href: "/admin/experiences" },
            { label: "New contacts", count: overview?.counts?.newContacts, href: "/admin/contacts" },
          ] as const
        ).map((s) => (
          <Card key={s.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">{s.label}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">
                {overview?.status === "available" && s.count !== undefined ? s.count : "Unavailable"}
              </div>
              <Link
                href={s.href}
                className="text-muted-foreground hover:text-foreground mt-1 inline-flex items-center text-xs transition-colors"
              >
                View all
              </Link>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Quick actions */}
      <div className="flex flex-wrap gap-3">
        <Button asChild size="sm">
          <Link href="/admin/blogs/new">
            <Plus className="mr-1.5 h-4 w-4" /> New Blog
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/projects/new">
            <Plus className="mr-1.5 h-4 w-4" /> New Project
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/experiences/new">
            <Plus className="mr-1.5 h-4 w-4" /> New Experience
          </Link>
        </Button>
      </div>

      {/* Recent contacts */}
      <Card>
        <CardHeader>
          <CardTitle>Recent contacts</CardTitle>
          <CardDescription>
            The latest saved contact messages
          </CardDescription>
        </CardHeader>
        <CardContent>
          {overview?.status !== "available" || !overview.recentContacts ? (
            <p className="text-muted-foreground text-sm">{loadError ? "Recent contacts are unavailable." : "Loading contacts…"}</p>
          ) : overview.recentContacts.length === 0 ? (
            <p className="text-muted-foreground text-sm">No contacts yet</p>
          ) : (
            <div className="space-y-3">
              {overview.recentContacts.map((contact) => (
                <Link key={contact.id} href="/admin/contacts" className="block rounded-lg border p-3 transition-colors hover:bg-muted/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium">{contact.name} · {contact.email}</span>
                    <span className="text-muted-foreground text-xs">{new Date(contact.createdAt).toLocaleDateString()}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{contact.message}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Status: {contact.status} · Email notice: {contact.notificationStatus}</p>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <AdminHealthPanel />
    </div>
  );
}
