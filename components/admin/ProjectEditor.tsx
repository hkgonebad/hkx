"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useAdminApi } from "@/hooks/useAdminApi";
import { useAutosave } from "@/hooks/useAutosave";
import MarkdownEditor from "@/components/admin/MarkdownEditor";
import EditorHeader from "@/components/admin/EditorHeader";
import EditorSkeleton from "@/components/admin/EditorSkeleton";
import DeleteDialog from "@/components/admin/DeleteDialog";
import ImageUploadField from "@/components/admin/ImageUploadField";
import DatePickerField from "@/components/admin/DatePickerField";
import { Plus } from "lucide-react";
import { slugify } from "@/lib/utils";
import { turndown } from "@/lib/turndown";
import { marked } from "marked";
import { toast } from "sonner";
import { parseProjectDraft, type ProjectDraft } from "@/lib/admin-drafts";

interface Category {
  id: string;
  slug: string;
  name: string;
  taxonomy: string;
}

interface ProjectEditorProps {
  id?: string;
}

interface ProjectEditorData {
  title: string;
  slug: string;
  content: string | null;
  featuredImage: string | null;
  status: string | null;
  featured: boolean;
  show: boolean;
  liveUrl: string | null;
  stagingUrl: string | null;
  githubUrl: string | null;
  videos: string[] | null;
  date: string | null;
  categories: Category[];
}

export default function ProjectEditor({ id }: ProjectEditorProps) {
  const router = useRouter();
  const { apiFetch } = useAdminApi();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugManual, setSlugManual] = useState(false);
  const [content, setContent] = useState("");
  const [contentFormat, setContentFormat] = useState<"markdown" | "html">("markdown");
  const [featuredImage, setFeaturedImage] = useState("");
  const [status, setStatus] = useState("Live");
  const [featured, setFeatured] = useState(false);
  const [show, setShow] = useState(true);
  const [liveUrl, setLiveUrl] = useState("");
  const [stagingUrl, setStagingUrl] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [videos, setVideos] = useState("");
  const [date, setDate] = useState("");
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [categoryPending, setCategoryPending] = useState(false);
  const [uploadCount, setUploadCount] = useState(0);
  const [loaded, setLoaded] = useState(!id);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const mounted = useRef(false);
  const writeBusy = useRef(false);
  const uploadCountRef = useRef(0);
  const deleteOpener = useRef<HTMLElement | null>(null);
  const autosave = useAutosave<ProjectDraft>({ key: id ? `project_${id}` : "project_new", parseDraft: parseProjectDraft });
  const { trackChanges } = autosave;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    (async () => {
      const { data, cancelled: requestCancelled } = await apiFetch<Category[]>("/api/admin/categories", { signal: controller.signal });
      if (cancelled || requestCancelled) return;
      if (Array.isArray(data) && data.every((category) => category && typeof category.id === "string" && typeof category.name === "string" && (category.taxonomy == null || typeof category.taxonomy === "string"))) setCategories(data);
      else setError("Categories could not be loaded.");
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [apiFetch]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const controller = new AbortController();
    (async () => {
      const { data, error: loadError, cancelled: requestCancelled } = await apiFetch<ProjectEditorData>(`/api/admin/projects/${id}`, { signal: controller.signal });
      if (cancelled || requestCancelled) return;
      if (data && typeof data.title === "string" && typeof data.slug === "string" && (data.content == null || typeof data.content === "string") && (data.videos == null || (Array.isArray(data.videos) && data.videos.every((video) => typeof video === "string"))) && Array.isArray(data.categories) && data.categories.every((category) => category && typeof category.id === "string" && typeof category.name === "string" && (category.taxonomy == null || typeof category.taxonomy === "string")) && typeof data.featured === "boolean" && typeof data.show === "boolean") {
        setTitle(data.title);
        setSlug(data.slug);
        setSlugManual(true);
        setContent(data.content || "");
        setContentFormat("html");
        setFeaturedImage(data.featuredImage || "");
        setStatus(data.status || "");
        setFeatured(data.featured);
        setShow(data.show);
        setLiveUrl(data.liveUrl || "");
        setStagingUrl(data.stagingUrl || "");
        setGithubUrl(data.githubUrl || "");
        setVideos((data.videos || []).join("\n"));
        setDate(data.date || "");
        setCategoryIds((data.categories || []).map((category) => category.id));
        setLoaded(true);
      } else {
        setError(loadError || "Failed to load project");
        setLoadFailed(true);
        setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [id, apiFetch]);

  const showDraftBanner = loaded && autosave.hasDraft;

  useEffect(() => {
    if (!loaded) return;
    trackChanges({ title, slug, content, contentFormat, featuredImage, status, featured, show, liveUrl, stagingUrl, githubUrl, videos, date, categoryIds });
  }, [loaded, title, slug, content, contentFormat, featuredImage, status, featured, show, liveUrl, stagingUrl, githubUrl, videos, date, categoryIds, trackChanges]);

  const restoreDraft = () => {
    const draft = autosave.loadDraft();
    if (!draft) return;
    setTitle(draft.title); setSlug(draft.slug); setSlugManual(true); setContent(draft.content); setContentFormat(draft.contentFormat);
    setFeaturedImage(draft.featuredImage); setStatus(draft.status || "Live"); setFeatured(draft.featured); setShow(draft.show);
    setLiveUrl(draft.liveUrl); setStagingUrl(draft.stagingUrl); setGithubUrl(draft.githubUrl); setVideos(draft.videos); setDate(draft.date); setCategoryIds(draft.categoryIds);
    setError("");
  };

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugManual) setSlug(slugify(val));
  };

  const handleSave = async () => {
    if (writeBusy.current || uploadCountRef.current) return;
    writeBusy.current = true;
    setError("");
    setSaving(true);
    try {
      const html = contentFormat === "html" ? content : await marked(content);
      if (!mounted.current) return;
      const payload = {
        ...(id ? { id } : {}),
        title,
        slug,
        content: html,
        featuredImage,
        status,
        featured,
        show,
        liveUrl,
        stagingUrl,
        githubUrl,
        videos: videos
          ? videos
              .split("\n")
              .map((v) => v.trim())
              .filter(Boolean)
          : [],
        date,
        categoryIds,
      };

      const method = id ? "PUT" : "POST";
      const { data, error: err } = await apiFetch<{ id?: unknown; slug?: unknown; title?: unknown }>("/api/admin/projects", {
        method,
        body: JSON.stringify(payload),
      });

      if (!mounted.current) return;
      if (err || typeof data?.id !== "string" || (id && data.id !== id) || typeof data.slug !== "string" || typeof data.title !== "string") setError(err || "Invalid response from server.");
      else {
        if (!autosave.discardDraft()) toast.warning("Saved, but the browser draft could not be cleared.");
        router.push("/admin/projects");
      }
    } catch {
      if (mounted.current) setError("Failed to save project. Please try again.");
    } finally {
      writeBusy.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const handleDelete = (opener: HTMLElement) => {
    if (!id || writeBusy.current || uploadCountRef.current) return;
    deleteOpener.current = opener;
    setDeleteError(null);
    setDeleteOpen(true);
  };

  const confirmDelete = async () => {
    if (!id || writeBusy.current || uploadCountRef.current) return;
    writeBusy.current = true;
    setDeleting(true);
    setDeleteError(null);
    try {
      const { data, error: err } = await apiFetch<{ success?: unknown }>("/api/admin/projects", { method: "DELETE", body: JSON.stringify({ id }) });
      if (!mounted.current) return;
      if (err || data?.success !== true) setDeleteError(err || "Invalid response from server.");
      else { setDeleteOpen(false); if (!autosave.discardDraft()) toast.warning("Deleted, but the browser draft could not be cleared."); router.push("/admin/projects"); }
    } catch {
      if (mounted.current) setDeleteError("Failed to delete project. Please try again.");
    } finally {
      writeBusy.current = false;
      if (mounted.current) setDeleting(false);
    }
  };

  const toggleCategory = (catId: string) => {
    setCategoryIds((prev) =>
      prev.includes(catId) ? prev.filter((c) => c !== catId) : [...prev, catId]
    );
  };

  const handleAddCategory = async () => {
    if (!newCategoryName.trim() || writeBusy.current || uploadCountRef.current) return;
    writeBusy.current = true;
    setCategoryPending(true);
    try {
      const { data, error: err } = await apiFetch<Category>("/api/admin/categories", { method: "POST", body: JSON.stringify({ name: newCategoryName.trim() }) });
      if (!mounted.current) return;
      if (err) setError(err);
      else if (data && typeof data.id === "string" && typeof data.slug === "string" && typeof data.name === "string" && typeof data.taxonomy === "string") {
        setCategories((prev) => [...prev, data]);
        setCategoryIds((prev) => [...prev, data.id]);
        setNewCategoryName("");
      } else setError("Invalid response from server.");
    } catch {
      if (mounted.current) setError("Failed to add category. Please try again.");
    } finally {
      writeBusy.current = false;
      if (mounted.current) setCategoryPending(false);
    }
  };

  const setUploadPending = (pending: boolean) => {
    uploadCountRef.current = Math.max(0, uploadCountRef.current + (pending ? 1 : -1));
    setUploadCount(uploadCountRef.current);
  };

  const grouped = categories.reduce(
    (acc, cat) => {
      const t = cat.taxonomy || "other";
      if (!acc[t]) acc[t] = [];
      acc[t].push(cat);
      return acc;
    },
    {} as Record<string, Category[]>
  );

  if (!loaded) {
    return <EditorSkeleton />;
  }

  return (
    <div className="space-y-6">
      <EditorHeader
        backHref="/admin/projects"
        title={id ? "Edit Project" : "New Project"}
        subtitle={
          id ? `Editing: ${title || "Untitled"}` : "Create a new project"
        }
        isNew={!id}
        saving={saving}
        busy={saving || deleting || categoryPending || uploadCount > 0}
        saveDisabled={saving || deleting || categoryPending || uploadCount > 0 || loadFailed || !title || !slug}
        onSave={handleSave}
        onDelete={id ? handleDelete : undefined}
        previewHref={id && slug ? `/projects/${slug}` : undefined}
        error={error || autosave.error || ""}
        lastSaved={autosave.lastSaved}
        isDirty={autosave.isDirty}
        draftBanner={showDraftBanner ? {
          onRestore: restoreDraft,
          onDiscard: () => { autosave.discardDraft(); },
        } : undefined}
      />

      <DeleteDialog open={deleteOpen} pending={deleting} error={deleteError} name={title || "Untitled"} onConfirm={confirmDelete} onCancel={() => { if (!writeBusy.current) setDeleteOpen(false); }} opener={deleteOpener} />

      <fieldset disabled={saving || deleting || categoryPending} className="grid min-w-0 gap-6 border-0 p-0 lg:grid-cols-[1fr_320px]">
        {/* Main editor */}
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title">Title *</Label>
            <Input
              id="title"
              name="title"
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="Project title"
              className="text-lg font-semibold"
            />
          </div>
          <MarkdownEditor
            value={content}
            onChange={setContent}
            placeholder="Describe your project..."
            minHeight={400}
            format={contentFormat}
            onConvertToMarkdown={() => { setContent(turndown.turndown(content)); setContentFormat("markdown"); }}
            onUploadingChange={setUploadPending}
          />
        </div>

        {/* Metadata sidebar */}
        <div className="space-y-6">
          <div className="rounded-lg border p-4">
            <h3 className="mb-4 text-sm font-semibold">Project Settings</h3>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Label htmlFor="visible">Visible</Label>
                <div className="flex items-center gap-2">
                  <Switch
                    id="visible"
                    name="visible"
                    checked={show}
                    onCheckedChange={setShow}
                  />
                  <Badge variant={show ? "default" : "secondary"}>
                    {show ? "Visible" : "Hidden"}
                  </Badge>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <Label htmlFor="featured">Featured</Label>
                <Switch
                  id="featured"
                  name="featured"
                  checked={featured}
                  onCheckedChange={setFeatured}
                />
              </div>

              <Separator />

              <div className="space-y-2">
                <Label htmlFor="slug">Slug</Label>
                <Input
                  id="slug"
                  name="slug"
                  value={slug}
                  onChange={(e) => {
                    setSlug(e.target.value);
                    setSlugManual(true);
                  }}
                  className="font-mono text-xs"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="status">Status</Label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger id="status" name="status">
                    <SelectValue placeholder="Select status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Live">Live</SelectItem>
                    <SelectItem value="In Progress">In Progress</SelectItem>
                    <SelectItem value="Completed">Completed</SelectItem>
                    <SelectItem value="On Hold">On Hold</SelectItem>
                    <SelectItem value="Archived">Archived</SelectItem>
                    <SelectItem value="Old">Old</SelectItem>
                    <SelectItem value="Deserted">Deserted</SelectItem>
                    <SelectItem value="Planning">Planning</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <DatePickerField label="Date" value={date} onChange={setDate} />

              <ImageUploadField
                id="featuredImage"
                label="Featured Image"
                value={featuredImage}
                onChange={setFeaturedImage}
                folder="featured"
                onUploadingChange={setUploadPending}
              />
            </div>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="mb-4 text-sm font-semibold">URLs</h3>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="liveUrl">Live URL</Label>
                <Input
                  id="liveUrl"
                  name="liveUrl"
                  value={liveUrl}
                  onChange={(e) => setLiveUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="stagingUrl">Staging URL</Label>
                <Input
                  id="stagingUrl"
                  name="stagingUrl"
                  value={stagingUrl}
                  onChange={(e) => setStagingUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="githubUrl">GitHub URL</Label>
                <Input
                  id="githubUrl"
                  name="githubUrl"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/..."
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="videos">Videos (one URL per line)</Label>
                <Textarea
                  id="videos"
                  name="videos"
                  value={videos}
                  onChange={(e) => setVideos(e.target.value)}
                  rows={2}
                  className="font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {(Object.keys(grouped).length > 0 || true) && (
            <div className="rounded-lg border p-4">
              <h3 className="mb-4 text-sm font-semibold">Categories</h3>
              {Object.entries(grouped).map(([taxonomy, cats]) => (
                <div key={taxonomy} className="mb-3 last:mb-0">
                  <p className="text-muted-foreground mb-1.5 text-xs font-medium capitalize">
                    {taxonomy}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {cats.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => toggleCategory(cat.id)}
                        className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                          categoryIds.includes(cat.id)
                            ? "bg-primary text-primary-foreground border-primary"
                            : "border-border hover:bg-muted"
                        }`}
                      >
                        {cat.name}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <Separator className="my-3" />
              <div className="flex gap-2">
                <Input
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="New category name..."
                  className="h-8 text-xs"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCategory();
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0"
                  onClick={handleAddCategory}
                  disabled={!newCategoryName.trim()}
                >
                  <Plus className="mr-1 h-3 w-3" />
                  Add
                </Button>
              </div>
            </div>
          )}
        </div>
      </fieldset>
    </div>
  );
}
