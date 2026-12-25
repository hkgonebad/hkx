"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { adminFetch as apiFetch } from "@/hooks/useAdminApi";
import DeleteDialog from "@/components/admin/DeleteDialog";
import {
  Upload,
  Trash2,
  Copy,
  Check,
  Image as ImageIcon,
  FileText,
  Film,
  Search,
  Grid3X3,
  List,
  Loader2,
  RefreshCw,
} from "lucide-react";

interface MediaFile {
  key: string;
  size: number;
  lastModified: string;
  url: string;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function getFileIcon(key: string) {
  const ext = key.split(".").pop()?.toLowerCase();
  if (["jpg", "jpeg", "png", "gif", "webp", "avif", "svg"].includes(ext || ""))
    return ImageIcon;
  if (["mp4", "webm"].includes(ext || "")) return Film;
  return FileText;
}

function isImage(key: string): boolean {
  const ext = key.split(".").pop()?.toLowerCase();
  return ["jpg", "jpeg", "png", "gif", "webp", "avif", "svg"].includes(
    ext || ""
  );
}

export default function AdminMediaPage() {
  const [files, setFiles] = useState<MediaFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [copied, setCopied] = useState<string | null>(null);
  const [preview, setPreview] = useState<MediaFile | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [deleteKey, setDeleteKey] = useState<string | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filesRequestRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(false);
  const copiedTimeoutRef = useRef<number | null>(null);
  const deleteOpenerRef = useRef<HTMLElement | null>(null);
  const deleteActiveRef = useRef(false);
  const uploadActiveRef = useRef(false);

  const readFiles = useCallback(async () => {
    filesRequestRef.current?.abort();
    const controller = new AbortController();
    filesRequestRef.current = controller;
    const result = await apiFetch<{
      objects: MediaFile[];
      nextToken?: string;
    }>("/api/admin/media", { signal: controller.signal });
    if (controller.signal.aborted || result.cancelled) return;
    if (result.error || !result.data) setLoadError(result.error || "Could not load media files.");
    else setFiles(result.data.objects);
    setLoading(false);
  }, []);

  function fetchFiles() {
    setLoading(true);
    setLoadError(null);
    return readFiles();
  }

  useEffect(() => {
    mountedRef.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- This loader only updates state after the HTTP response.
    void readFiles();
    return () => {
      mountedRef.current = false;
      filesRequestRef.current?.abort();
      if (copiedTimeoutRef.current !== null) window.clearTimeout(copiedTimeoutRef.current);
    };
  }, [readFiles]);

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList?.length || deleteActiveRef.current || uploadActiveRef.current) return;
    uploadActiveRef.current = true;
    setUploading(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const failedFiles: string[] = [];
      let uploadedCount = 0;
      for (const file of Array.from(fileList)) {
        if (!mountedRef.current) return;
        const formData = new FormData();
        formData.append("file", file);
        formData.append("folder", "uploads");

        const result = await apiFetch<{ key: string }>("/api/admin/media", {
          method: "POST",
          body: formData,
        });
        if (!mountedRef.current) return;
        if (result.error || typeof result.data?.key !== "string" || !result.data.key.startsWith("uploads/")) failedFiles.push(`${file.name}: ${result.error || "Upload failed"}`);
        else uploadedCount++;
      }
      if (uploadedCount > 0 && mountedRef.current) await fetchFiles();
      if (!mountedRef.current) return;
      if (failedFiles.length > 0) setActionError(`Could not upload: ${failedFiles.join(", ")}`);
      else setActionSuccess(`${uploadedCount} file${uploadedCount === 1 ? "" : "s"} uploaded.`);
    } catch {
      if (mountedRef.current) setActionError("Upload failed. Please try again.");
    } finally {
      if (mountedRef.current) setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      uploadActiveRef.current = false;
    }
  };

  const openDelete = (key: string, opener: HTMLElement) => {
    if (uploadActiveRef.current || deleteActiveRef.current) return;
    deleteOpenerRef.current = opener;
    setDeleteError(null);
    setDeleteKey(key);
  };

  const handleDelete = async () => {
    const key = deleteKey;
    if (!key || uploadActiveRef.current || deleteActiveRef.current) return;
    deleteActiveRef.current = true;
    setDeletePending(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const result = await apiFetch<{ success: boolean }>("/api/admin/media", {
        method: "DELETE",
        body: JSON.stringify({ key }),
      });
      if (!mountedRef.current || result.cancelled) return;
      if (result.error || result.data?.success !== true) {
        setDeleteError(result.error || "Could not delete this file.");
        return;
      }
      setFiles((f) => f.filter((file) => file.key !== key));
      setPreview((current) => current?.key === key ? null : current);
      setDeleteKey(null);
    } catch {
      if (mountedRef.current) setDeleteError("Could not delete this file. Please try again.");
    } finally {
      deleteActiveRef.current = false;
      if (mountedRef.current) setDeletePending(false);
    }
  };

  const copyUrl = async (url: string) => {
    setActionError(null);
    try {
      await navigator.clipboard.writeText(url);
      if (!mountedRef.current) return;
      if (copiedTimeoutRef.current !== null) window.clearTimeout(copiedTimeoutRef.current);
      setCopied(url);
      copiedTimeoutRef.current = window.setTimeout(() => {
        if (mountedRef.current) setCopied(null);
        copiedTimeoutRef.current = null;
      }, 2000);
    } catch {
      if (mountedRef.current) setActionError("Could not copy the URL. Check clipboard access and try again.");
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") setDragActive(true);
    else if (e.type === "dragleave") setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    handleUpload(e.dataTransfer.files);
  };

  const filtered = files.filter((f) =>
    f.key.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Media</h1>
          <p className="text-muted-foreground mt-1">
            Manage uploaded files and images
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*,.pdf"
            className="hidden"
            aria-label="Choose media files"
            onChange={(e) => handleUpload(e.target.files)}
          />
          <Button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading || deletePending}
          >
            {uploading ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Upload className="mr-1.5 h-4 w-4" />
            )}
            {uploading ? "Uploading..." : "Upload"}
          </Button>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-destructive/40 p-3 text-sm">
          <span>{loadError}</span>
          <Button variant="outline" size="sm" onClick={() => void fetchFiles()}>
            <RefreshCw className="mr-2 h-4 w-4" />Retry
          </Button>
        </div>
      )}
      {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
      {actionSuccess && <p role="status" className="text-sm text-primary">{actionSuccess}</p>}

      {/* Search & View Toggle */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search files..."
            className="pl-9"
          />
        </div>
        <div className="flex rounded-md border">
          <Button
            type="button"
            variant={viewMode === "grid" ? "secondary" : "ghost"}
            size="icon"
            className="h-9 w-9 rounded-r-none"
            aria-label="Grid view"
            aria-pressed={viewMode === "grid"}
            onClick={() => setViewMode("grid")}
          >
            <Grid3X3 className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant={viewMode === "list" ? "secondary" : "ghost"}
            size="icon"
            className="h-9 w-9 rounded-l-none"
            aria-label="List view"
            aria-pressed={viewMode === "list"}
            onClick={() => setViewMode("list")}
          >
            <List className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Drop Zone */}
      <section
        aria-label="Media files. Drop files here to upload."
        onDragEnter={handleDrag}
        onDragOver={handleDrag}
        onDragLeave={handleDrag}
        onDrop={handleDrop}
        className={`min-h-[200px] rounded-lg border-2 border-dashed transition-colors ${
          dragActive
            ? "border-primary bg-primary/5"
            : "border-muted-foreground/25"
        }`}
      >
        {loading ? (
          <div className="flex h-[200px] items-center justify-center">
            <Loader2 className="text-muted-foreground h-6 w-6 animate-spin" />
          </div>
        ) : loadError && files.length === 0 ? (
          <div className="flex h-[200px] items-center justify-center">
            <p className="text-muted-foreground text-sm">Media files are unavailable.</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex h-[200px] flex-col items-center justify-center gap-2">
            <ImageIcon className="text-muted-foreground h-10 w-10 opacity-50" />
            <p className="text-muted-foreground text-sm">
              {search
                ? "No files match your search"
                : "No files yet. Drop files here or click Upload."}
            </p>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {filtered.map((file) => {
              const Icon = getFileIcon(file.key);
              const imgFile = isImage(file.key);
              return (
                <div
                  key={file.key}
                  className="group bg-card relative rounded-lg border transition-shadow hover:shadow-md"
                >
                  <button
                    type="button"
                    className="block w-full rounded-t-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Preview ${file.key}`}
                    onClick={() => setPreview(file)}
                  >
                    <div className="bg-muted relative flex aspect-square items-center justify-center overflow-hidden rounded-t-lg">
                      {imgFile ? (
                        <Image
                          src={file.url}
                          alt=""
                          className="h-full w-full object-cover"
                          fill
                          sizes="(max-width: 768px) 50vw, 200px"
                          unoptimized
                        />
                      ) : (
                        <Icon aria-hidden="true" className="text-muted-foreground h-10 w-10" />
                      )}
                    </div>
                    <div className="p-2">
                      <p className="truncate text-xs font-medium" title={file.key}>
                        {file.key.split("/").pop()}
                      </p>
                      <p className="text-muted-foreground text-[10px]">
                        {formatBytes(file.size)}
                      </p>
                    </div>
                  </button>
                  <div className="absolute top-1 right-1 flex gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      className="h-11 w-11"
                      aria-label={`Copy URL for ${file.key}`}
                      onClick={() => copyUrl(file.url)}
                    >
                      {copied === file.url ? (
                        <Check className="text-primary h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      className="h-11 w-11"
                      aria-label={`Delete ${file.key}`}
                      onClick={(event) => openDelete(file.key, event.currentTarget)}
                    >
                      <Trash2 className="text-destructive h-3 w-3" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="divide-y p-2">
            {filtered.map((file) => {
              const Icon = getFileIcon(file.key);
              return (
                <div
                  key={file.key}
                  className="hover:bg-muted/50 flex items-center gap-3 rounded-md px-3 py-2 transition-colors"
                >
                  <Icon className="text-muted-foreground h-5 w-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{file.key}</p>
                    <p className="text-muted-foreground text-xs">
                      {formatBytes(file.size)} ·{" "}
                      {new Date(file.lastModified).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-11 w-11"
                      aria-label={`Copy URL for ${file.key}`}
                      onClick={() => copyUrl(file.url)}
                    >
                      {copied === file.url ? (
                        <Check className="text-primary h-4 w-4" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-11 w-11"
                      aria-label={`Delete ${file.key}`}
                      onClick={(event) => openDelete(file.key, event.currentTarget)}
                    >
                      <Trash2 className="text-destructive h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <p className="text-muted-foreground text-xs">
        {filtered.length} file{filtered.length !== 1 && "s"}
        {search && ` matching "${search}"`} · Drag & drop to upload
      </p>

      {/* Preview Dialog */}
      <Dialog open={!!preview} onOpenChange={() => setPreview(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="truncate text-sm font-medium">
              {preview?.key.split("/").pop()}
            </DialogTitle>
          </DialogHeader>
          {preview && (
            <div className="space-y-4">
              {isImage(preview.key) && (
                <div className="relative max-h-[400px] w-full">
                  <Image
                    src={preview.url}
                    alt={preview.key}
                    className="rounded-md border object-contain"
                    width={600}
                    height={400}
                    style={{
                      width: "100%",
                      height: "auto",
                      maxHeight: "400px",
                    }}
                    unoptimized
                  />
                </div>
              )}
              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">URL</span>
                  <div className="flex items-center gap-2">
                    <code className="bg-muted max-w-[300px] truncate rounded px-2 py-0.5 text-xs">
                      {preview.url}
                    </code>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => copyUrl(preview.url)}
                    >
                      {copied === preview.url ? (
                        <Check className="text-primary mr-1 h-3 w-3" />
                      ) : (
                        <Copy className="mr-1 h-3 w-3" />
                      )}
                      Copy
                    </Button>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Size</span>
                  <span>{formatBytes(preview.size)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Path</span>
                  <span className="font-mono text-xs">{preview.key}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Markdown</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      copyUrl(
                        `![${preview.key.split("/").pop()}](${preview.url})`
                      )
                    }
                  >
                    <Copy className="mr-1 h-3 w-3" /> Copy Markdown
                  </Button>
                </div>
              </div>
              <div className="flex justify-end">
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={(event) => openDelete(preview.key, event.currentTarget)}
                >
                  <Trash2 className="mr-1.5 h-4 w-4" /> Delete File
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <DeleteDialog
        open={!!deleteKey}
        pending={deletePending}
        error={deleteError}
        name={deleteKey?.split("/").pop() || "file"}
        onConfirm={handleDelete}
        onCancel={() => { if (!deleteActiveRef.current) { setDeleteKey(null); setDeleteError(null); } }}
        opener={deleteOpenerRef}
      />
    </div>
  );
}
