"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { adminFetch as apiFetch } from "@/hooks/useAdminApi";
import DeleteDialog from "@/components/admin/DeleteDialog";
import {
  Upload,
  Trash2,
  FileText,
  Loader2,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { Brain } from "@/components/ui/icons";

interface ResumeInfo {
  hasResume: boolean;
  file: { key: string; size: number; lastModified: string; url: string } | null;
  publicRoleCount: number;
  needsResolution: boolean;
}

type ResumeMutation = { cleanupPending: boolean; message?: string };
type Notice = { kind: "success" | "warning" | "error"; message: string };

export default function AdminResumePage() {
  const [info, setInfo] = useState<ResumeInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  const statusController = useRef<AbortController | null>(null);
  const mutationController = useRef<AbortController | null>(null);
  const deleteOpenerRef = useRef<HTMLElement | null>(null);

  const readInfo = useCallback(async () => {
    statusController.current?.abort();
    const controller = new AbortController();
    statusController.current = controller;
    const result = await apiFetch<ResumeInfo>("/api/admin/resume", { signal: controller.signal });
    if (!mounted.current || statusController.current !== controller || result.cancelled) return;
    if (result.data) setInfo(result.data);
    else setStatusError(result.error || "Resume status is unavailable.");
    setLoading(false);
  }, []);

  function fetchInfo() {
    setLoading(true);
    setInfo(null);
    setStatusError(null);
    return readInfo();
  }

  useEffect(() => {
    mounted.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- This loader only updates state after the HTTP response.
    void readInfo();
    return () => {
      mounted.current = false;
      statusController.current?.abort();
      statusController.current = null;
      mutationController.current?.abort();
      mutationController.current = null;
    };
  }, [readInfo]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== "application/pdf") {
      setNotice({ kind: "error", message: "Only PDF files are accepted." });
      e.currentTarget.value = "";
      return;
    }
    if (mutationController.current) return;

    const controller = new AbortController();
    mutationController.current = controller;
    setUploading(true);
    setNotice(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const result = await apiFetch<ResumeMutation & { success: boolean }>("/api/admin/resume", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });
      if (!mounted.current || mutationController.current !== controller || result.cancelled) return;
      if (result.error || result.data?.success !== true || typeof result.data.cleanupPending !== "boolean") {
        setNotice({ kind: "error", message: result.error || "Upload did not return a result." });
        return;
      }
      setNotice(result.data.cleanupPending
        ? { kind: "warning", message: result.data.message || "Resume is ready to download, but cleanup of the old file is still pending." }
        : { kind: "success", message: "Resume is ready to download." });
      void fetchInfo();
    } catch {
      if (mounted.current && mutationController.current === controller && !controller.signal.aborted) {
        setNotice({ kind: "error", message: "Upload failed. Check your connection and try again." });
      }
    } finally {
      if (mutationController.current === controller) mutationController.current = null;
      if (mounted.current) setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const openDelete = (opener: HTMLElement) => {
    if (mutationController.current) return;
    deleteOpenerRef.current = opener;
    setDeleteError(null);
    setDeleteOpen(true);
  };

  const handleDelete = async () => {
    if (mutationController.current) return;

    const controller = new AbortController();
    mutationController.current = controller;
    setDeleting(true);
    setNotice(null);

    try {
      const result = await apiFetch<ResumeMutation & { success: boolean }>("/api/admin/resume", {
        method: "DELETE",
        signal: controller.signal,
      });
      if (!mounted.current || mutationController.current !== controller || result.cancelled) return;
      if (result.error || result.data?.success !== true || typeof result.data.cleanupPending !== "boolean") {
        setDeleteError(result.error || "Delete did not return a valid result.");
        return;
      }
      setDeleteOpen(false);
      setDeleteError(null);
      setNotice(result.data.cleanupPending
        ? { kind: "warning", message: result.data.message || "Resume is inactive, but its file cleanup is still pending." }
        : { kind: "success", message: "Resume deleted. File cleanup is complete." });
      void fetchInfo();
    } catch {
      if (mounted.current && mutationController.current === controller && !controller.signal.aborted) {
        setDeleteError("Delete failed. Check your connection and try again.");
      }
    } finally {
      if (mutationController.current === controller) mutationController.current = null;
      if (mounted.current) setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Resume</h1>
        <p className="text-muted-foreground mt-1">
          Upload a resume PDF for download. Chat uses public career details from the portfolio.
        </p>
      </div>

      {/* Current Status */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <FileText className="h-5 w-5" />
            Resume Status
          </CardTitle>
          <CardDescription>
            Visitors can open the current PDF from the sidebar.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3">
            <Badge variant={info?.hasResume ? "default" : "secondary"}>
              {loading ? "Loading…" : statusError || !info ? "Unavailable" : info.needsResolution ? "Needs review" : info.hasResume ? "Uploaded" : "Not uploaded"}
            </Badge>
            <Button variant="outline" size="sm" onClick={() => void fetchInfo()} disabled={loading || uploading || deleting}>
              <RefreshCw className="mr-2 h-4 w-4" /> Refresh
            </Button>
            {info?.hasResume && info.file && (
              <>
                <span className="text-muted-foreground text-sm">
                  {formatBytes(info.file.size)}
                </span>
                <a
                  href={info.file.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary inline-flex items-center gap-1 text-sm hover:underline"
                >
                  View <ExternalLink className="h-3 w-3" />
                </a>
              </>
            )}
          </div>

          {loading && <p role="status" className="text-sm text-muted-foreground">Loading resume status…</p>}
          {statusError && (
            <p role="alert" className="flex items-center gap-3 text-sm text-destructive">
              Resume status is unavailable. {statusError}
              <Button variant="outline" size="sm" onClick={() => void fetchInfo()} disabled={uploading || deleting}>Retry</Button>
            </p>
          )}

          {info?.hasResume && (
            <div className="flex items-center gap-2 text-sm">
              <Brain className="text-muted-foreground h-4 w-4" />
              <span className="text-muted-foreground">Public roles: {info.publicRoleCount}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Upload / Actions */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {info?.hasResume ? "Replace Resume" : "Upload Resume"}
          </CardTitle>
          <CardDescription>
            Choose a text PDF up to 10 MB and 100 pages. Check the contact details before sharing it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-3">
            <Button
              onClick={() => fileInputRef.current?.click()}
              disabled={loading || uploading || deleting}
            >
              {uploading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Upload className="mr-2 h-4 w-4" />
              )}
              {uploading ? "Uploading…" : "Upload PDF"}
            </Button>

            {info?.hasResume && (
              <Button
                variant="destructive"
                onClick={(event) => openDelete(event.currentTarget)}
                disabled={loading || uploading || deleting}
              >
                {deleting ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="mr-2 h-4 w-4" />
                )}
                Delete Resume
              </Button>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            aria-label="Choose resume PDF"
            onChange={handleUpload}
          />

          {notice && (
            <p
              role={notice.kind === "success" ? "status" : "alert"}
              className={`text-sm ${notice.kind === "error" ? "text-destructive" : notice.kind === "warning" ? "text-foreground" : "text-primary"}`}
            >
              {notice.message}
            </p>
          )}
        </CardContent>
      </Card>

      <DeleteDialog
        open={deleteOpen}
        pending={deleting}
        error={deleteError}
        name="resume"
        description="This removes the active resume file."
        onConfirm={handleDelete}
        onCancel={() => { if (!mutationController.current) { setDeleteOpen(false); setDeleteError(null); } }}
        opener={deleteOpenerRef}
      />
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}
