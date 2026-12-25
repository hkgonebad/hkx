"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAdminApi } from "@/hooks/useAdminApi";

export interface ChatSession {
  id: string;
  sessionId: string;
  conversationId: string | null;
  title: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  deviceType: string | null;
  browser: string | null;
  os: string | null;
  referrer: string | null;
  context: string | null;
  messageCount: number;
  actualMessageCount: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageRecord {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

export interface ChatMetric {
  id: string;
  model: string;
  provider: string | null;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  responseTimeMs: number | null;
  ragMatches: number;
  ragStrategy: string | null;
  wasInjectionBlocked: boolean;
  error: string | null;
  outcome: string | null;
  errorCode: string | null;
  createdAt: string;
}

export interface ChatAnalytics {
  summary: {
    totalRequests: string;
    successful: string;
    degraded: string;
    logFailures: string;
    errors: string;
    safetyUnavailable: string;
    generationErrors: string;
    requestErrors: string;
    injectionBlocked: string;
    rateLimited: string;
    unknownOutcome: string;
    totalPromptTokens: string;
    totalCompletionTokens: string;
    totalTokens: string;
    avgResponseMs: string | null;
    p95ResponseMs: string | null;
    uniqueSessions: string;
  };
  modelBreakdown: Array<{ model: string; provider: string | null; requests: string; tokens: string; avgMs: string | null; successful: string; degraded: string; errors: string }>;
  dailyUsage: Array<{ day: string; requests: string; tokens: string; avgMs: string | null; successful: string; degraded: string; errors: string }>;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface DetailPagination {
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export interface SelectedSessionData {
  session: ChatSession;
  messages: ChatMessageRecord[];
  metrics: ChatMetric[];
  messagesPagination: DetailPagination;
  metricsPagination: DetailPagination;
}

export const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
});

export function useChatAdmin() {
  const { apiFetch } = useAdminApi();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [selectedSession, setSelectedSession] = useState<SelectedSessionData | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<ChatAnalytics | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const sessionsRequest = useRef<AbortController | null>(null);
  const requestedSessionsPage = useRef(1);
  const analyticsRequest = useRef<AbortController | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const detailSessionId = useRef<string | null>(null);
  const mounted = useRef(false);

  const toggleSelect = (id: string, event: React.MouseEvent) => {
    event.stopPropagation();
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected(selected.size === sessions.length ? new Set() : new Set(sessions.map((session) => session.id)));
  };

  const fetchSessions = useCallback(async (page = 1) => {
    requestedSessionsPage.current = page;
    sessionsRequest.current?.abort();
    const controller = new AbortController();
    sessionsRequest.current = controller;
    setSessionsLoading(true);
    setSessionsError(null);
    const { data, error, cancelled } = await apiFetch<{ sessions: ChatSession[]; pagination: Pagination }>(`/api/admin/chats?page=${page}&limit=25`, { signal: controller.signal });
    if (controller.signal.aborted || cancelled || sessionsRequest.current !== controller) return;
    if (data) {
      setSessions(data.sessions);
      setPagination(data.pagination);
      setSelected((current) => new Set([...current].filter((id) => data.sessions.some((session) => session.id === id))));
    } else setSessionsError(error || "Could not load chats.");
    setSessionsLoading(false);
  }, [apiFetch]);

  const fetchAnalytics = useCallback(async () => {
    analyticsRequest.current?.abort();
    const controller = new AbortController();
    analyticsRequest.current = controller;
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    const { data, error, cancelled } = await apiFetch<ChatAnalytics>("/api/admin/chat-analytics?days=30", { signal: controller.signal });
    if (controller.signal.aborted || cancelled || analyticsRequest.current !== controller) return;
    if (data) setAnalytics(data);
    else setAnalyticsError(error || "Could not load chat stats.");
    setAnalyticsLoading(false);
  }, [apiFetch]);

  const fetchDetail = useCallback(async (id: string, messagesPage = 1, metricsPage = 1) => {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    if (detailSessionId.current !== id) setSelectedSession(null);
    detailSessionId.current = id;
    setSelectedSessionId(id);
    setDetailLoading(true);
    setDetailError(null);
    const query = new URLSearchParams({ messagesPage: String(messagesPage), messagesLimit: "50", metricsPage: String(metricsPage), metricsLimit: "50" });
    const { data, error, cancelled } = await apiFetch<SelectedSessionData>(`/api/admin/chats/${id}?${query}`, { signal: controller.signal });
    if (controller.signal.aborted || cancelled || detailRequest.current !== controller) return;
    if (data) setSelectedSession(data);
    else setDetailError(error || "Could not load this chat.");
    setDetailLoading(false);
  }, [apiFetch]);

  const openSession = useCallback((id: string) => fetchDetail(id, 1, 1), [fetchDetail]);

  const closeSession = useCallback(() => {
    detailRequest.current?.abort();
    detailRequest.current = null;
    detailSessionId.current = null;
    setSelectedSession(null);
    setSelectedSessionId(null);
    setDetailLoading(false);
    setDetailError(null);
  }, []);

  const deleteSelected = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    setActionError(null);
    const { data, error } = await apiFetch<{ deleted: number; requested: number }>("/api/admin/chats", {
      method: "DELETE", body: JSON.stringify({ ids }),
    });
    if (!mounted.current) return;
    if (!data) { setActionError(error || "Could not delete chats."); return; }
    if (data.deleted !== data.requested) setActionError(`Deleted ${data.deleted} of ${data.requested} selected chats.`);
    else if (detailSessionId.current && ids.includes(detailSessionId.current)) closeSession();
    if (!data.deleted) return;
    await Promise.all([fetchSessions(requestedSessionsPage.current), fetchAnalytics()]);
  };

  const deleteSingle = async (id: string) => {
    setActionError(null);
    const { data, error } = await apiFetch<{ deleted: number }>(`/api/admin/chats/${id}`, { method: "DELETE" });
    if (!mounted.current) return;
    if (!data) { setActionError(error || "Could not delete this chat."); return; }
    if (data.deleted !== 1) setActionError(data.deleted === 0 ? "This chat was not deleted." : `Expected one deleted chat, received ${data.deleted}.`);
    else if (detailSessionId.current === id) closeSession();
    if (!data.deleted) return;
    await Promise.all([fetchSessions(requestedSessionsPage.current), fetchAnalytics()]);
  };

  useEffect(() => {
    mounted.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Both loaders reset their status when the admin session changes.
    void fetchSessions(1);
    void fetchAnalytics();
    return () => {
      mounted.current = false;
      sessionsRequest.current?.abort();
      analyticsRequest.current?.abort();
      detailRequest.current?.abort();
      sessionsRequest.current = null;
      analyticsRequest.current = null;
      detailRequest.current = null;
      detailSessionId.current = null;
    };
  }, [fetchSessions, fetchAnalytics]);

  return {
    sessions, pagination, selectedSession, selectedSessionId, analytics, selected,
    sessionsLoading, analyticsLoading, detailLoading, sessionsError, analyticsError,
    detailError, actionError, closeSession,
    toggleSelect, toggleAll, fetchSessions, fetchAnalytics, fetchDetail, openSession,
    deleteSelected, deleteSingle,
  };
}
