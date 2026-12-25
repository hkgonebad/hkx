import { useCallback, useEffect, useRef, useState } from "react";

export interface AnalyticsEvent {
  id: string;
  sessionId: string | null;
  eventType: string;
  eventData: Record<string, unknown> | null;
  deviceType: string | null;
  browser: string | null;
  os: string | null;
  pageUrl: string | null;
  createdAt: string;
}

export interface AnalyticsSummary {
  totalEvents: number;
  pageViews: number;
  chatStarted: number;
  chatSessions: number;
  messagesSent: number;
  experienceClicks: number;
  waSessions: number;
  waAiVerdicts: number;
  uniqueSessions: number;
  deviceBreakdown: {
    desktop: number;
    mobile: number;
    tablet: number;
    unknown: number;
  };
  browserBreakdown: Record<string, number>;
}

export interface DateRange {
  from: Date | undefined;
  to: Date | undefined;
}

interface AnalyticsReply {
  events: AnalyticsEvent[];
  summary: AnalyticsSummary;
  timeline: Array<{ date: string; count: number }>;
  eventTypes: Array<{ name: string; value: number }>;
  eventsTruncated: boolean;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isAnalyticsReply(value: unknown): value is AnalyticsReply {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<AnalyticsReply>;
  const summary = data.summary;
  const counts = [
    "totalEvents", "pageViews", "chatStarted", "chatSessions", "messagesSent",
    "experienceClicks", "waSessions", "waAiVerdicts", "uniqueSessions",
  ] as const;
  return Array.isArray(data.events) && data.events.length <= 500 &&
    data.events.every((event) => event && typeof event === "object" &&
      typeof event.id === "string" && typeof event.eventType === "string" &&
      typeof event.createdAt === "string" && Number.isFinite(Date.parse(event.createdAt)) &&
      isNullableString(event.sessionId) && isNullableString(event.deviceType) &&
      isNullableString(event.browser) && isNullableString(event.os) &&
      isNullableString(event.pageUrl) &&
      (event.eventData === null || isRecord(event.eventData))) &&
    !!summary && counts.every((key) => isCount(summary[key])) &&
    !!summary.deviceBreakdown && ["desktop", "mobile", "tablet", "unknown"].every((key) =>
      isCount(summary.deviceBreakdown[key as keyof AnalyticsSummary["deviceBreakdown"]])) &&
    isRecord(summary.browserBreakdown) &&
    Object.values(summary.browserBreakdown).every(isCount) &&
    Array.isArray(data.timeline) && data.timeline.every((item) =>
      item && typeof item.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.date) && isCount(item.count)) &&
    Array.isArray(data.eventTypes) && data.eventTypes.every((item) =>
      item && typeof item.name === "string" && isCount(item.value)) &&
    typeof data.eventsTruncated === "boolean";
}

function rangeKey(range: DateRange) {
  return `${range.from?.getTime() ?? ""}/${range.to?.getTime() ?? ""}`;
}

function startOfLocalDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function useAnalytics(authHeader?: string | null) {
  const [dateRange, setDateRange] = useState<DateRange>({ from: undefined, to: undefined });
  const [reply, setReply] = useState<{ key: string; data: AnalyticsReply } | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<{ key: string; message: string } | null>(null);
  const requestSequence = useRef(0);
  const requestController = useRef<AbortController | null>(null);
  const currentKey = rangeKey(dateRange);

  const cancelAnalyticsFetch = useCallback(() => {
    requestSequence.current += 1;
    requestController.current?.abort();
    requestController.current = null;
  }, []);

  useEffect(() => () => {
    requestSequence.current += 1;
    requestController.current?.abort();
  }, []);

  const fetchAnalytics = useCallback(async () => {
    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    const sequence = ++requestSequence.current;
    const key = rangeKey(dateRange);
    setLoadingKey(key);
    setErrorState(null);
    setReply(null);

    const params = new URLSearchParams();
    if (dateRange.from) params.set("from", startOfLocalDay(dateRange.from).toISOString());
    if (dateRange.to) {
      const dayAfter = new Date(dateRange.to.getFullYear(), dateRange.to.getMonth(), dateRange.to.getDate() + 1);
      params.set("to", dayAfter.toISOString());
    }
    const query = params.toString();

    try {
      const headers: Record<string, string> = {};
      if (authHeader) headers.Authorization = authHeader;
      const response = await fetch(`/api/analytics/dashboard${query ? `?${query}` : ""}`, {
        headers,
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Failed to fetch analytics");
      const data: unknown = await response.json();
      if (!isAnalyticsReply(data)) throw new Error("Invalid analytics response");
      if (sequence !== requestSequence.current || controller.signal.aborted) return;
      setReply({ key, data });
    } catch {
      if (sequence === requestSequence.current && !controller.signal.aborted) {
        setErrorState({ key, message: "Failed to load analytics data" });
      }
    } finally {
      if (sequence === requestSequence.current) {
        setLoadingKey(null);
        requestController.current = null;
      }
    }
  }, [authHeader, dateRange]);

  const currentData = reply?.key === currentKey ? reply.data : null;
  const events = currentData?.events ?? [];
  const summary = currentData?.summary ?? null;
  const error = errorState?.key === currentKey ? errorState.message : "";
  const loading = loadingKey === currentKey || (!currentData && !error);
  const timeline = currentData?.timeline ?? [];
  const eventTypes = currentData?.eventTypes ?? [];

  const getEventTimelineData = () => timeline;
  const getEventTypesData = () => eventTypes.map(({ name, value }) => ({
    name: name.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
    value,
  }));

  return {
    events,
    summary,
    eventsTruncated: currentData?.eventsTruncated ?? false,
    loading,
    error,
    dateRange,
    setDateRange,
    fetchAnalytics,
    cancelAnalyticsFetch,
    getEventTimelineData,
    getEventTypesData,
  };
}
