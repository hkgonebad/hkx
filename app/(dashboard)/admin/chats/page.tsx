"use client";

import { useChatAdmin } from "@/hooks/useChatAdmin";
import ChatAnalyticsCards from "@/components/admin/ChatAnalyticsCards";
import ChatSessionsTable from "@/components/admin/ChatSessionsTable";
import ChatSessionDialog from "@/components/admin/ChatSessionDialog";

export default function AdminChatsPage() {
  const {
    sessions,
    pagination,
    selectedSession,
    selectedSessionId,
    closeSession,
    analytics,
    selected,
    sessionsLoading,
    analyticsLoading,
    detailLoading,
    sessionsError,
    analyticsError,
    detailError,
    actionError,
    toggleSelect,
    toggleAll,
    fetchSessions,
    deleteSelected,
    deleteSingle,
    openSession,
    fetchAnalytics,
    fetchDetail,
  } = useChatAdmin();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Chat History</h1>
        <p className="text-muted-foreground text-sm">
          View visitor conversations, API usage & performance
        </p>
      </div>

      {actionError && <p role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">{actionError}</p>}

      {analytics ? (
        <ChatAnalyticsCards analytics={analytics} error={analyticsError} loading={analyticsLoading} onRetry={fetchAnalytics} />
      ) : analyticsError ? (
        <div role="alert" className="rounded-md border p-4 text-sm">{analyticsError} <button type="button" className="ml-2 underline" onClick={() => void fetchAnalytics()}>Retry</button></div>
      ) : analyticsLoading ? <p role="status" className="text-sm text-muted-foreground">Loading chat stats…</p> : null}

      <ChatSessionsTable
        sessions={sessions}
        pagination={pagination}
        selected={selected}
        loading={sessionsLoading}
        error={sessionsError}
        onToggleSelect={toggleSelect}
        onToggleAll={toggleAll}
        onOpenSession={openSession}
        onDeleteSelected={deleteSelected}
        onFetchSessions={fetchSessions}
      />

      <ChatSessionDialog
        open={Boolean(selectedSessionId)}
        selectedSession={selectedSession}
        loading={detailLoading}
        error={detailError}
        onRetry={() => selectedSessionId && void fetchDetail(selectedSessionId, selectedSession?.messagesPagination.page ?? 1, selectedSession?.metricsPagination.page ?? 1)}
        onLoadMessages={(page) => selectedSessionId && void fetchDetail(selectedSessionId, page, selectedSession?.metricsPagination.page ?? 1)}
        onLoadMetrics={(page) => selectedSessionId && void fetchDetail(selectedSessionId, selectedSession?.messagesPagination.page ?? 1, page)}
        onClose={closeSession}
        onDelete={deleteSingle}
      />
    </div>
  );
}
