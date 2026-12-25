"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { useAdminApi } from "@/hooks/useAdminApi";
import { useAutosave } from "@/hooks/useAutosave";
import MarkdownEditor from "@/components/admin/MarkdownEditor";
import EditorHeader from "@/components/admin/EditorHeader";
import EditorSkeleton from "@/components/admin/EditorSkeleton";
import ImageUploadField from "@/components/admin/ImageUploadField";
import DeleteDialog from "@/components/admin/DeleteDialog";
import { slugify } from "@/lib/utils";
import { turndown } from "@/lib/turndown";
import { marked } from "marked";
import { toast } from "sonner";
import { parseBlogDraft, type BlogDraft } from "@/lib/admin-drafts";

interface BlogEditorProps {
  id?: string;
}

interface BlogEditorData {
  title: string;
  slug: string;
  content: string;
  excerpt: string | null;
  featuredImage: string | null;
  published: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  readingTimeMinutes: number | null;
}

export default function BlogEditor({ id }: BlogEditorProps) {
  const router = useRouter();
  const { apiFetch } = useAdminApi();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugManual, setSlugManual] = useState(false);
  const [content, setContent] = useState("");
  const [contentFormat, setContentFormat] = useState<"markdown" | "html">("markdown");
  const [excerpt, setExcerpt] = useState("");
  const [featuredImage, setFeaturedImage] = useState("");
  const [published, setPublished] = useState(false);
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [readingTime, setReadingTime] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [uploadCount, setUploadCount] = useState(0);
  const [loaded, setLoaded] = useState(!id);
  const [loadFailed, setLoadFailed] = useState(false);
  const slugInputRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  const writeBusy = useRef(false);
  const uploadCountRef = useRef(0);
  const deleteOpener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const autosaveKey = id ? `blog_${id}` : "blog_new";
  const {
    hasDraft,
    loadDraft,
    discardDraft,
    trackChanges,
    lastSaved,
    isDirty,
    error: autosaveError,
  } = useAutosave<BlogDraft>({ key: autosaveKey, parseDraft: parseBlogDraft });

  // Load existing blog data
  useEffect(() => {
    if (!id) {
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    (async () => {
      const { data, error: loadError, cancelled: requestCancelled } = await apiFetch<BlogEditorData>(`/api/admin/blogs/${id}`, { signal: controller.signal });
      if (cancelled || requestCancelled) return;
      if (data && typeof data.title === "string" && typeof data.slug === "string" && typeof data.content === "string" && typeof data.published === "boolean" && [data.excerpt, data.featuredImage, data.seoTitle, data.seoDescription].every((value) => value == null || typeof value === "string") && (data.readingTimeMinutes == null || typeof data.readingTimeMinutes === "number")) {
        setTitle(data.title);
        setSlug(data.slug);
        setSlugManual(true);
        setContent(data.content || "");
        setContentFormat("html");
        setExcerpt(data.excerpt || "");
        setFeaturedImage(data.featuredImage || "");
        setPublished(data.published);
        setSeoTitle(data.seoTitle || "");
        setSeoDescription(data.seoDescription || "");
        setReadingTime(data.readingTimeMinutes?.toString() || "");
        setLoaded(true);
      } else {
        setError(loadError || "Failed to load blog");
        setLoadFailed(true);
        setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [id, apiFetch]);

  const showDraftBanner = loaded && hasDraft;

  // Track changes for autosave
  useEffect(() => {
    if (!loaded) return;
    trackChanges({
      title,
      slug,
      content,
      contentFormat,
      excerpt,
      featuredImage,
      published,
      seoTitle,
      seoDescription,
      readingTime,
    });
  }, [
    title,
    slug,
    content,
    contentFormat,
    excerpt,
    featuredImage,
    published,
    seoTitle,
    seoDescription,
    readingTime,
    loaded,
    trackChanges,
  ]);

  const restoreDraft = () => {
    const draft = loadDraft();
    if (!draft) return;
    setTitle(draft.title);
    setSlug(draft.slug);
    setSlugManual(true);
    setContent(draft.content);
    setContentFormat(draft.contentFormat);
    setExcerpt(draft.excerpt);
    setFeaturedImage(draft.featuredImage);
    setPublished(draft.published);
    setSeoTitle(draft.seoTitle);
    setSeoDescription(draft.seoDescription);
    setReadingTime(draft.readingTime);
    setError("");
  };

  // Auto-generate slug from title
  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugManual) {
      setSlug(slugify(val));
    }
  };

  const handleSlugChange = (val: string) => {
    setSlug(val);
    setSlugManual(true);
  };

  const handleSave = async (publish?: boolean) => {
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
        excerpt,
        featuredImage,
        published: publish !== undefined ? publish : published,
        seoTitle,
        seoDescription,
        readingTimeMinutes: readingTime ? parseInt(readingTime, 10) : null,
      };

      const method = id ? "PUT" : "POST";
      const { data, error: err } = await apiFetch<{ id?: unknown; slug?: unknown; title?: unknown }>("/api/admin/blogs", {
        method,
        body: JSON.stringify(payload),
      });

      if (!mounted.current) return;
      if (err || typeof data?.id !== "string" || (id && data.id !== id) || typeof data.slug !== "string" || typeof data.title !== "string") {
        setError(err || "Invalid response from server.");
      } else {
        if (!discardDraft()) toast.warning("Saved, but the browser draft could not be cleared.");
        router.push("/admin/blogs");
      }
    } catch {
      if (mounted.current) setError("Failed to save blog. Please try again.");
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
      const { data, error: err } = await apiFetch<{ success?: unknown }>("/api/admin/blogs", { method: "DELETE", body: JSON.stringify({ id }) });
      if (!mounted.current) return;
      if (err || data?.success !== true) setDeleteError(err || "Invalid response from server.");
      else { setDeleteOpen(false); if (!discardDraft()) toast.warning("Deleted, but the browser draft could not be cleared."); router.push("/admin/blogs"); }
    } catch {
      if (mounted.current) setDeleteError("Failed to delete blog. Please try again.");
    } finally {
      writeBusy.current = false;
      if (mounted.current) setDeleting(false);
    }
  };

  const setUploadPending = (pending: boolean) => {
    uploadCountRef.current = Math.max(0, uploadCountRef.current + (pending ? 1 : -1));
    setUploadCount(uploadCountRef.current);
  };

  if (!loaded) {
    return <EditorSkeleton />;
  }

  return (
    <div className="space-y-6">
      <EditorHeader
        backHref="/admin/blogs"
        title={id ? "Edit Blog" : "New Blog"}
        subtitle={
          id ? `Editing: ${title || "Untitled"}` : "Create a new blog post"
        }
        isNew={!id}
        saving={saving}
        busy={saving || deleting || uploadCount > 0}
        saveDisabled={saving || deleting || uploadCount > 0 || loadFailed || !title || !slug}
        onSave={() => handleSave(true)}
        onDelete={id ? handleDelete : undefined}
        secondaryAction={{
          label: "Save Draft",
          onClick: () => handleSave(false),
        }}
        previewHref={id && slug ? `/blogs/${slug}` : undefined}
        error={error || autosaveError || ""}
        lastSaved={lastSaved}
        isDirty={isDirty}
        draftBanner={
          showDraftBanner
            ? {
                onRestore: restoreDraft,
                onDiscard: () => {
                  discardDraft();
                },
              }
            : undefined
        }
      />

      <DeleteDialog open={deleteOpen} pending={deleting} error={deleteError} name={title || "Untitled"} onConfirm={confirmDelete} onCancel={() => { if (!writeBusy.current) setDeleteOpen(false); }} opener={deleteOpener} />

      <fieldset disabled={saving || deleting} className="grid gap-6 min-w-0 border-0 p-0 lg:grid-cols-[1fr_320px]">
        {/* Main editor */}
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title">Title *</Label>
            <Input
              id="title"
              name="title"
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="Blog title"
              className="text-lg font-semibold"
            />
          </div>

          <MarkdownEditor
            value={content}
            onChange={setContent}
            placeholder="Write your blog post in Markdown..."
            minHeight={480}
            format={contentFormat}
            onConvertToMarkdown={() => { setContent(turndown.turndown(content)); setContentFormat("markdown"); }}
            onUploadingChange={setUploadPending}
          />
        </div>

        {/* Metadata sidebar */}
        <div className="space-y-6">
          <div className="rounded-lg border p-4">
            <h3 className="mb-4 text-sm font-semibold">Post Settings</h3>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Label htmlFor="published">Status</Label>
                <div className="flex items-center gap-2">
                  <Switch
                    id="published"
                    checked={published}
                    onCheckedChange={setPublished}
                  />
                  <Badge variant={published ? "default" : "secondary"}>
                    {published ? "Published" : "Draft"}
                  </Badge>
                </div>
              </div>

              <Separator />

              <div className="space-y-2">
                <Label htmlFor="slug">Slug</Label>
                <Input
                  id="slug"
                  name="slug"
                  ref={slugInputRef}
                  value={slug}
                  onChange={(e) => handleSlugChange(e.target.value)}
                  placeholder="auto-generated-from-title"
                  className="font-mono text-xs"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="excerpt">Excerpt</Label>
                <Textarea
                  id="excerpt"
                  name="excerpt"
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  rows={3}
                  placeholder="Brief description..."
                />
              </div>

              <ImageUploadField
                id="featuredImage"
                label="Featured Image"
                value={featuredImage}
                onChange={setFeaturedImage}
                folder="featured"
                onUploadingChange={setUploadPending}
              />

              <div className="space-y-2">
                <Label htmlFor="readingTime">Reading Time (min)</Label>
                <Input
                  id="readingTime"
                  name="readingTime"
                  type="number"
                  value={readingTime}
                  onChange={(e) => setReadingTime(e.target.value)}
                  placeholder="5"
                />
              </div>
            </div>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="mb-4 text-sm font-semibold">SEO</h3>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="seoTitle">Meta Title</Label>
                <Input
                  id="seoTitle"
                  name="seoTitle"
                  value={seoTitle}
                  onChange={(e) => setSeoTitle(e.target.value)}
                  placeholder="Override page title..."
                />
                <p className="text-muted-foreground text-[11px]">
                  {seoTitle.length}/60 characters
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="seoDesc">Meta Description</Label>
                <Textarea
                  id="seoDesc"
                  name="seoDescription"
                  value={seoDescription}
                  onChange={(e) => setSeoDescription(e.target.value)}
                  rows={3}
                  placeholder="Search engine description..."
                />
                <p className="text-muted-foreground text-[11px]">
                  {seoDescription.length}/160 characters
                </p>
              </div>
            </div>
          </div>
        </div>
      </fieldset>
    </div>
  );
}
