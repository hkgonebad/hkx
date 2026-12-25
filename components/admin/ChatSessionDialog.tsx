import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import type { SelectedSessionData } from "@/hooks/useChatAdmin";
import { fmt } from "@/hooks/useChatAdmin";

interface Props {
  open: boolean;
  selectedSession: SelectedSessionData | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onLoadMessages: (page: number) => void;
  onLoadMetrics: (page: number) => void;
  onClose: () => void;
  onDelete: (id: string) => void;
}

export default function ChatSessionDialog({ open, selectedSession, loading, error, onRetry, onLoadMessages, onLoadMetrics, onClose, onDelete }: Props) {
  const data = selectedSession;
  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
      <DialogContent className="max-h-[80vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between pr-6">
            <DialogTitle>{data?.session.title || "Chat session"}</DialogTitle>
            {data && <AlertDialog>
              <AlertDialogTrigger asChild><Button variant="destructive" size="sm"><Trash2 className="mr-1.5 h-3.5 w-3.5" />Delete</Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this chat?</AlertDialogTitle>
                  <AlertDialogDescription>This removes this chat and its messages. This cannot be undone.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => onDelete(data.session.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>}
          </div>
        </DialogHeader>

        {error && <p role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">{error} <Button variant="outline" size="sm" className="ml-2" onClick={onRetry}>Retry</Button></p>}
        {loading && !data ? <p role="status" className="py-8 text-center text-sm">Loading chat…</p> : null}
        {!loading && !data && !error ? <p className="py-8 text-center text-sm">Chat data is unavailable.</p> : null}

        {data && <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div><span className="text-muted-foreground">Visitor key:</span> <span className="font-mono">{data.session.sessionId.slice(0, 16)}…</span></div>
            <div><span className="text-muted-foreground">Browser:</span> {data.session.browser || "—"} / {data.session.os || "—"}</div>
            <div><span className="text-muted-foreground">Context:</span> {data.session.context || "—"}</div>
            <div><span className="text-muted-foreground">Started:</span> {fmt(data.session.createdAt)}</div>
          </div>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">Messages ({data.messagesPagination.total})</h3>
              <div className="flex gap-2">
                <Button aria-label="Previous messages" variant="outline" size="sm" disabled={loading || data.messagesPagination.page <= 1} onClick={() => onLoadMessages(data.messagesPagination.page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                <span className="self-center text-xs text-muted-foreground">Page {data.messagesPagination.page}</span>
                <Button aria-label="Next messages" variant="outline" size="sm" disabled={loading || !data.messagesPagination.hasMore} onClick={() => onLoadMessages(data.messagesPagination.page + 1)}><ChevronRight className="h-4 w-4" /></Button>
              </div>
            </div>
            {data.messages.length ? data.messages.map((message) => (
              <div key={message.id} className={`rounded-lg px-4 py-2 text-sm ${message.role === "user" ? "ml-8 bg-red-700 text-white" : "bg-muted/50 mr-8"}`}>
                <div className="mb-1 text-xs text-muted-foreground">{message.role === "user" ? "Visitor" : "Assistant"} · {fmt(message.createdAt)}</div>
                <p className="whitespace-pre-wrap">{message.content}</p>
              </div>
            )) : <p className="text-sm text-muted-foreground">No messages recorded for this page.</p>}
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">Request records ({data.metricsPagination.total})</h3>
              <div className="flex gap-2">
                <Button aria-label="Previous request records" variant="outline" size="sm" disabled={loading || data.metricsPagination.page <= 1} onClick={() => onLoadMetrics(data.metricsPagination.page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                <span className="self-center text-xs text-muted-foreground">Page {data.metricsPagination.page}</span>
                <Button aria-label="Next request records" variant="outline" size="sm" disabled={loading || !data.metricsPagination.hasMore} onClick={() => onLoadMetrics(data.metricsPagination.page + 1)}><ChevronRight className="h-4 w-4" /></Button>
              </div>
            </div>
            {data.metrics.map((metric) => <div key={metric.id} className="bg-muted/50 flex flex-wrap gap-3 rounded-md px-3 py-2 text-xs">
              <span><strong>{metric.model}</strong></span>
              {metric.outcome && <Badge variant={metric.outcome === "success" ? "secondary" : "outline"}>{metric.outcome}</Badge>}
              {metric.totalTokens != null && <span>{metric.totalTokens} tokens</span>}
              {metric.responseTimeMs != null && <span>{metric.responseTimeMs}ms</span>}
              {metric.ragStrategy && <span>Search: {metric.ragStrategy}</span>}
              {metric.errorCode && <span className="text-destructive">Issue: {metric.errorCode}</span>}
            </div>)}
            {!data.metrics.length && <p className="text-sm text-muted-foreground">No request records for this page.</p>}
          </section>
        </div>}
      </DialogContent>
    </Dialog>
  );
}
