"use client";

import { useState, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAdminApi } from "@/hooks/useAdminApi";
import { EASTER_EGG_CONFIG } from "@/lib/constants";
import { Egg, Users, Clock, Eye, Save } from "lucide-react";
import { Trophy, Gift } from "@/components/ui/icons";

// ─── Types ─────────────────────────────────────────────

interface EggStat {
  eggId: string;
  totalCompletions: number;
  uniqueCompleters: number;
  firstCompleted: string | null;
  lastCompleted: string | null;
  avgAttempts: number | null;
}

interface Overview {
  totalParticipants: number;
  fullCompleters: number;
  pendingClaims: number;
}

interface Completion {
  sessionId: string;
  eggId: string;
  completedAt: string;
  evidenceKind: string;
}

interface Claim {
  id: string;
  sessionId: string;
  name: string;
  email: string;
  siteType: string;
  message: string | null;
  approvalRequired: boolean;
  totalCompletionTime: number | null;
  status: string;
  adminNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

interface DashboardData {
  overview: Overview;
  eggStats: EggStat[];
  recentCompletions: Completion[];
  claims: Claim[];
  claimsPagination: { limit: number; nextCursor: string | null };
}

// ─── Helpers ───────────────────────────────────────────

const eggs = EASTER_EGG_CONFIG.eggs;

function eggLabel(eggId: string) {
  const egg = eggs[eggId as keyof typeof eggs];
  return egg ? `${egg.emoji} ${egg.name}` : eggId;
}

function formatDate(d: string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatDateTime(d: string) {
  return new Date(d).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDuration(seconds: number | null) {
  if (!seconds) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

const STATUS_COLORS: Record<
  string,
  "default" | "secondary" | "outline" | "destructive"
> = {
  pending: "default",
  verified: "secondary",
  in_progress: "outline",
  completed: "secondary",
  rejected: "destructive",
  expired: "destructive",
};

// ─── Component ─────────────────────────────────────────

export default function AdminEasterEggsPage() {
  const { apiFetch, loading } = useAdminApi();
  const [data, setData] = useState<DashboardData | null>(null);
  const [selectedClaim, setSelectedClaim] = useState<Claim | null>(null);
  const [editNotes, setEditNotes] = useState("");
  const [editStatus, setEditStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claimsAfter, setClaimsAfter] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retry intentionally reloads the page after a failed request.
  useEffect(() => {
    let cancelled = false;
    const query = claimsAfter ? `?claimsAfter=${claimsAfter}` : "";
    apiFetch<DashboardData>(`/api/admin/easter-eggs${query}`).then(({ data: resp, error: fetchError }) => {
      if (cancelled) return;
      if (fetchError || !resp) setError(fetchError || "Could not load reward data.");
      else { setData(resp); setError(null); }
    });
    return () => {
      cancelled = true;
    };
  }, [apiFetch, claimsAfter, retry]);

  const openClaim = (claim: Claim) => {
    setSelectedClaim(claim);
    setEditNotes(claim.adminNotes ?? "");
    setEditStatus(claim.status);
  };

  const saveClaim = async () => {
    if (!selectedClaim) return;
    setSaving(true);
    const saved = await apiFetch("/api/admin/easter-eggs", {
      method: "PUT",
      body: JSON.stringify({
        id: selectedClaim.id,
        status: editStatus,
        adminNotes: editNotes || null,
      }),
    });
    if (saved.error) { setError(saved.error); setSaving(false); return; }
    setSelectedClaim(null);
    setSaving(false);
    setClaimsAfter(null);
    setRetry((value) => value + 1);
  };

  if (!data) {
    return (
      <div className="flex items-center justify-center py-24">
        <p className="text-muted-foreground text-sm">
          {error || (loading ? "Loading easter egg data..." : "No data available")}
        </p>
        {error && <Button variant="outline" onClick={() => setRetry((value) => value + 1)}>Retry</Button>}
      </div>
    );
  }

  const { overview, eggStats, recentCompletions, claims } = data;
  const pendingClaims = overview.pendingClaims;

  // Build a lookup map for egg stats
  const statMap = new Map(eggStats.map((s) => [s.eggId, s]));

  // Sort eggs by config order
  const sortedEggs = Object.values(eggs).sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight">
          Easter Eggs
          {pendingClaims > 0 && (
            <Badge variant="default" className="ml-3 align-middle">
              {pendingClaims} pending
            </Badge>
          )}
        </h1>
        <p className="text-muted-foreground mt-1">
          Hidden achievements and reward claims
        </p>
      </div>
      {error && <div role="alert" className="flex items-center justify-between rounded-md border border-destructive/40 p-3 text-sm"><span>{error}</span><Button variant="outline" size="sm" onClick={() => setRetry((value) => value + 1)}>Retry</Button></div>}

      {/* Overview Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Participants</CardTitle>
            <Users className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {overview.totalParticipants}
            </div>
            <p className="text-muted-foreground text-xs">
              Found at least 1 egg
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Full Completers
            </CardTitle>
            <Trophy className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {overview.fullCompleters ?? 0}
            </div>
            <p className="text-muted-foreground text-xs">All {EASTER_EGG_CONFIG.totalEggs} eggs found</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Pending Claims
            </CardTitle>
            <Gift className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {overview.pendingClaims ?? 0}
            </div>
            <p className="text-muted-foreground text-xs">Awaiting review</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Eggs</CardTitle>
            <Egg className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {EASTER_EGG_CONFIG.totalEggs}
            </div>
            <p className="text-muted-foreground text-xs">
              Hidden across the site
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="eggs">
        <TabsList>
          <TabsTrigger value="eggs">Egg Stats</TabsTrigger>
          <TabsTrigger value="claims">
            Reward Claims
            {pendingClaims > 0 && (
              <Badge
                variant="default"
                className="ml-1.5 h-5 px-1.5 text-[10px]"
              >
                {pendingClaims}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="activity">Recent Activity</TabsTrigger>
        </TabsList>

        {/* Tab 1: Per-egg stats */}
        <TabsContent value="eggs" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Egg</TableHead>
                  <TableHead className="text-right">Completions</TableHead>
                  <TableHead className="text-right">Unique</TableHead>
                  <TableHead className="text-right">Avg Attempts</TableHead>
                  <TableHead>First Found</TableHead>
                  <TableHead>Last Found</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedEggs.map((egg) => {
                  const stat = statMap.get(egg.id);
                  return (
                    <TableRow key={egg.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="text-lg">{egg.emoji}</span>
                          <div>
                            <div className="font-medium">{egg.name}</div>
                            <div className="text-muted-foreground text-xs">
                              Difficulty: {"★".repeat(egg.difficulty)}
                              {"☆".repeat(5 - egg.difficulty)}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {stat?.totalCompletions ?? 0}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {stat?.uniqueCompleters ?? 0}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {stat?.avgAttempts ?? "—"}
                      </TableCell>
                      <TableCell>
                        <span className="text-muted-foreground text-xs">
                          {formatDate(stat?.firstCompleted ?? null)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="text-muted-foreground text-xs">
                          {formatDate(stat?.lastCompleted ?? null)}
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* Tab 2: Reward Claims */}
        <TabsContent value="claims" className="mt-4">
          {claims.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-16">
              <Gift className="text-muted-foreground mb-3 h-10 w-10" />
              <p className="text-muted-foreground text-sm">
                No reward claims yet
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                Claims appear when visitors complete all {EASTER_EGG_CONFIG.totalEggs} eggs
              </p>
            </div>
          ) : (
            <div className="space-y-3"><div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Site Type</TableHead>
                    <TableHead>Completion Time</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Submitted</TableHead>
                    <TableHead className="w-20">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {claims.map((claim) => (
                    <TableRow key={claim.id}>
                      <TableCell>
                        <div>
                          <div className="font-medium">{claim.name}</div>
                          <a
                            href={`mailto:${claim.email}`}
                            className="text-muted-foreground hover:text-foreground text-xs transition-colors"
                          >
                            {claim.email}
                          </a>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="capitalize">
                          {claim.siteType.replace(/_/g, " ")}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <span className="text-muted-foreground flex items-center gap-1 text-xs">
                          <Clock className="h-3 w-3" />
                          {formatDuration(claim.totalCompletionTime)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={STATUS_COLORS[claim.status] ?? "secondary"}
                        >
                          {claim.status.replace(/_/g, " ")}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <span className="text-muted-foreground text-xs">
                          {formatDate(claim.createdAt)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          title="View details"
                          onClick={() => openClaim(claim)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div><div className="flex justify-between"><Button variant="outline" disabled={!claimsAfter || loading} onClick={() => setClaimsAfter(null)}>Previous</Button><Button variant="outline" disabled={!data.claimsPagination.nextCursor || loading} onClick={() => setClaimsAfter(data.claimsPagination.nextCursor)}>Next</Button></div></div>
          )}
        </TabsContent>

        {/* Tab 3: Recent Activity */}
        <TabsContent value="activity" className="mt-4">
          {recentCompletions.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-16">
              <Egg className="text-muted-foreground mb-3 h-10 w-10" />
              <p className="text-muted-foreground text-sm">No activity yet</p>
              <p className="text-muted-foreground mt-1 text-xs">
                Completions will appear here as visitors find eggs
              </p>
            </div>
          ) : (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Egg</TableHead>
                    <TableHead>Session</TableHead>
                    <TableHead>When</TableHead>
                    <TableHead>Evidence</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentCompletions.map((c) => (
                    <TableRow key={`${c.sessionId}-${c.eggId}`}>
                      <TableCell>
                        <span className="text-sm">{eggLabel(c.eggId)}</span>
                      </TableCell>
                      <TableCell>
                        <span className="text-muted-foreground font-mono text-xs">
                          {c.sessionId.slice(0, 12)}…
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="text-muted-foreground text-xs">
                          {formatDateTime(c.completedAt)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="text-muted-foreground font-mono text-xs">
                          {c.evidenceKind.replace(/_/g, " ")}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Claim Detail Dialog */}
      <Dialog
        open={!!selectedClaim}
        onOpenChange={(open) => !open && setSelectedClaim(null)}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Claim from {selectedClaim?.name}</DialogTitle>
          </DialogHeader>
          {selectedClaim && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-muted-foreground text-xs">Email</p>
                  <a
                    href={`mailto:${selectedClaim.email}`}
                    className="text-foreground hover:underline"
                  >
                    {selectedClaim.email}
                  </a>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Site Type</p>
                  <p className="capitalize">
                    {selectedClaim.siteType.replace(/_/g, " ")}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">
                    Completion Time
                  </p>
                  <p>{formatDuration(selectedClaim.totalCompletionTime)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Submitted</p>
                  <p>{formatDateTime(selectedClaim.createdAt)}</p>
                </div>
                <div><p className="text-muted-foreground text-xs">Review</p><p>{selectedClaim.approvalRequired ? "Manual approval required" : "No manual approval required"}</p></div>
                <div>
                  <p className="text-muted-foreground text-xs">Session</p>
                  <p className="font-mono text-xs">
                    {selectedClaim.sessionId.slice(0, 16)}…
                  </p>
                </div>
              </div>

              {selectedClaim.message && (
                <div>
                  <p className="text-muted-foreground mb-1 text-xs">Message</p>
                  <p className="bg-muted rounded-md p-3 text-sm">
                    {selectedClaim.message}
                  </p>
                </div>
              )}

              <div>
                <p className="text-muted-foreground mb-1 text-xs">Status</p>
                <Select value={editStatus} onValueChange={setEditStatus}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="verified">Verified</SelectItem>
                    <SelectItem value="in_progress">In Progress</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                    <SelectItem value="expired">Expired</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <p className="text-muted-foreground mb-1 text-xs">
                  Admin Notes
                </p>
                <Textarea
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Internal notes about this claim..."
                  rows={3}
                />
              </div>

              <Button onClick={saveClaim} disabled={saving} className="w-full">
                <Save className="mr-2 h-4 w-4" />
                {saving ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
