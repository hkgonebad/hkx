"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { adminFetch as apiFetch } from "@/hooks/useAdminApi";

type HealthData = {
  overall: "healthy" | "degraded" | "unavailable";
  database: { status: string; tls: string };
  knowledge: {
    status: string;
    totalChunks: number | null;
    currentModelChunks: number | null;
    modelMismatchChunks: number | null;
    staleSourceChunks: number | null;
    missingSourceCount: number | null;
    embeddingModel: string;
    lastIndexedAt: string | null;
  };
  config: Record<string, string>;
  provider: string;
};

type AiCheck = { status: string; provider: string; checks: { safety: string; chat: string; embedding: string } };

function label(value: string) {
  return value.replaceAll("_", " ");
}

export default function AdminHealthPanel() {
  const [data, setData] = useState<HealthData | null>(null);
  const [aiCheck, setAiCheck] = useState<AiCheck | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const loadController = useRef<AbortController | null>(null);
  const checkController = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  const readHealth = useCallback(async () => {
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    const result = await apiFetch<HealthData>("/api/admin/health", { signal: controller.signal });
    if (!mounted.current || loadController.current !== controller || result.cancelled) return;
    if (result.data) setData(result.data);
    else setHealthError(result.error || "Health status is unavailable.");
    setLoading(false);
  }, []);

  function load() {
    setLoading(true);
    setData(null);
    setHealthError(null);
    return readHealth();
  }

  useEffect(() => {
    mounted.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- This loader only updates state after the HTTP response.
    void readHealth();
    return () => {
      mounted.current = false;
      loadController.current?.abort();
      loadController.current = null;
      checkController.current?.abort();
      checkController.current = null;
    };
  }, [readHealth]);

  const checkAi = async () => {
    if (checkController.current) return;
    const controller = new AbortController();
    checkController.current = controller;
    setChecking(true);
    setAiCheck(null);
    setAiError(null);
    const result = await apiFetch<AiCheck>("/api/admin/health", { method: "POST", body: "{}", signal: controller.signal });
    if (!mounted.current || checkController.current !== controller || result.cancelled) return;
    if (result.data) setAiCheck(result.data);
    else setAiError(result.error || "AI check is unavailable.");
    checkController.current = null;
    setChecking(false);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle>Service health</CardTitle>
          <CardDescription>Configuration and data freshness. Provider checks run only when you press the button.</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>Refresh</Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading && <p role="status" className="text-sm text-muted-foreground">Loading health…</p>}
        {healthError && <p role="alert" className="text-sm text-destructive">{healthError}</p>}
        {data && <>
          <p className="text-sm">Overall: <strong>{label(data.overall)}</strong> · Database: {label(data.database.status)} · TLS: {label(data.database.tls)}</p>
          <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(data.config).map(([key, value]) => <p key={key} className="rounded-md border px-3 py-2">{label(key)}: <strong>{label(value)}</strong></p>)}
            <p className="rounded-md border px-3 py-2">Provider: <strong>{label(aiCheck?.provider || data.provider)}</strong></p>
            <p className="rounded-md border px-3 py-2">Knowledge: <strong>{label(data.knowledge.status)}</strong>{data.knowledge.missingSourceCount ? ` (${data.knowledge.missingSourceCount} missing)` : null}</p>
            <p className="rounded-md border px-3 py-2">Current model chunks: {data.knowledge.currentModelChunks ?? "Unavailable"} / {data.knowledge.totalChunks ?? "Unavailable"}</p>
            <p className="rounded-md border px-3 py-2">Chunks with an old source: {data.knowledge.staleSourceChunks ?? "Unavailable"}</p>
            <p className="rounded-md border px-3 py-2">Embedding model: <strong>{data.knowledge.embeddingModel}</strong></p>
            <p className="rounded-md border px-3 py-2">Last indexed: {data.knowledge.lastIndexedAt ? new Date(data.knowledge.lastIndexedAt).toLocaleString() : "No index time"}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => void checkAi()} disabled={checking}>{checking ? "Checking…" : "Check AI now"}</Button>
            {aiError && <p role="alert" className="text-sm text-destructive">{aiError}</p>}
            {aiCheck && <span role="status" className="text-sm">AI check: {label(aiCheck.status)} (safety {label(aiCheck.checks.safety)}, chat {label(aiCheck.checks.chat)}, embedding {label(aiCheck.checks.embedding)})</span>}
            <p className="text-xs text-muted-foreground">This sends short synthetic text to the configured AI service. It does not use visitor or portfolio data.</p>
          </div>
        </>}
      </CardContent>
    </Card>
  );
}
