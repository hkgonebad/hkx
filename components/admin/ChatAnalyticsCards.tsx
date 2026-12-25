import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Clock,
  MessageCircle,
  ShieldAlert,
  Activity,
} from "lucide-react";
import { Zap } from "@/components/ui/icons";
import type { ChatAnalytics } from "@/hooks/useChatAdmin";

interface ChatAnalyticsCardsProps {
  analytics: ChatAnalytics;
  error: string | null;
  loading: boolean;
  onRetry: () => void;
}

export default function ChatAnalyticsCards({
  analytics,
  error,
  loading,
  onRetry,
}: ChatAnalyticsCardsProps) {
  const { summary, modelBreakdown } = analytics;

  return (
    <div className="space-y-3">
      {error && <p role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">{error} <button type="button" className="ml-2 underline" onClick={onRetry}>Retry</button></p>}
      {loading && <p role="status" className="text-xs text-muted-foreground">Refreshing chat stats…</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Total Requests</CardTitle>
          <Activity className="text-muted-foreground h-4 w-4" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">
            {Number(summary.totalRequests).toLocaleString()}
          </div>
          <p className="text-muted-foreground text-xs">
            {summary.successful} successful · {summary.degraded} degraded · {summary.uniqueSessions} sessions
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Tokens Used</CardTitle>
          <Zap className="text-muted-foreground h-4 w-4" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">
            {Number(summary.totalTokens).toLocaleString()}
          </div>
          <p className="text-muted-foreground text-xs">
            {Number(summary.totalPromptTokens).toLocaleString()} in /{" "}
            {Number(summary.totalCompletionTokens).toLocaleString()} out
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Avg Response</CardTitle>
          <Clock className="text-muted-foreground h-4 w-4" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">
            {summary.avgResponseMs ?? "—"}ms
          </div>
          <p className="text-muted-foreground text-xs">
            p95: {summary.p95ResponseMs ?? "—"}ms
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">
            Injections Blocked
          </CardTitle>
          <ShieldAlert className="text-muted-foreground h-4 w-4" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{summary.injectionBlocked}</div>
          <p className="text-muted-foreground text-xs">
            {summary.errors} errors · {summary.safetyUnavailable} safety checks unavailable
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Model Split</CardTitle>
          <MessageCircle className="text-muted-foreground h-4 w-4" />
        </CardHeader>
        <CardContent>
          {modelBreakdown.length > 0 ? (
            modelBreakdown.map((m) => (
              <div key={m.model} className="text-sm">
                <span className="font-medium">{m.model}</span>{" "}
                <span className="text-muted-foreground">
                  {m.requests} reqs, {m.avgMs}ms avg
                </span>
              </div>
            ))
          ) : (
            <p className="text-muted-foreground text-sm">No model data in this period</p>
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  );
}
