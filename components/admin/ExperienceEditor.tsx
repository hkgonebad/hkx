"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useAdminApi } from "@/hooks/useAdminApi";
import { useAutosave } from "@/hooks/useAutosave";
import MarkdownEditor from "@/components/admin/MarkdownEditor";
import EditorHeader from "@/components/admin/EditorHeader";
import EditorSkeleton from "@/components/admin/EditorSkeleton";
import DeleteDialog from "@/components/admin/DeleteDialog";
import ImageUploadField from "@/components/admin/ImageUploadField";
import DatePickerField from "@/components/admin/DatePickerField";
import { X } from "lucide-react";
import { slugify } from "@/lib/utils";
import { turndown } from "@/lib/turndown";
import { marked } from "marked";
import { toast } from "sonner";
import { parseExperienceDraft, type ExperienceDraft } from "@/lib/admin-drafts";

interface ExperienceEditorProps {
  id?: string;
}

interface ExperienceEditorData {
  title: string;
  slug: string;
  company: string;
  role: string;
  location: string | null;
  startDate: string;
  endDate: string | null;
  content: string | null;
  skills: string[] | null;
  logo: string | null;
}

export default function ExperienceEditor({ id }: ExperienceEditorProps) {
  const router = useRouter();
  const { apiFetch } = useAdminApi();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugManual, setSlugManual] = useState(false);
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [location, setLocation] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [content, setContent] = useState("");
  const [contentFormat, setContentFormat] = useState<"markdown" | "html">("markdown");
  const [_skills, setSkills] = useState("");
  const [skillsList, setSkillsList] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState("");
  const [skillSuggestions, setSkillSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [allDbSkills, setAllDbSkills] = useState<string[]>([]);
  const skillInputRef = useRef<HTMLInputElement>(null);
  const [logo, setLogo] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [uploadCount, setUploadCount] = useState(0);
  const [loaded, setLoaded] = useState(!id);
  const [loadFailed, setLoadFailed] = useState(false);
  const mounted = useRef(false);
  const writeBusy = useRef(false);
  const uploadCountRef = useRef(0);
  const deleteOpener = useRef<HTMLElement | null>(null);
  const autosave = useAutosave<ExperienceDraft>({ key: id ? `experience_${id}` : "experience_new", parseDraft: parseExperienceDraft });
  const { trackChanges } = autosave;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Fetch managed + experience skills for autocomplete
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    (async () => {
      const { data, cancelled: requestCancelled } = await apiFetch<{
        managed: { name: string }[];
        fromExperiences: string[];
      }>("/api/admin/skills", { signal: controller.signal });
      if (cancelled || requestCancelled) return;
      if (data && Array.isArray(data.managed) && data.managed.every((skill) => skill && typeof skill.name === "string") && Array.isArray(data.fromExperiences) && data.fromExperiences.every((skill) => typeof skill === "string")) {
        const all = new Set([
          ...data.managed.map((s) => s.name),
          ...data.fromExperiences,
        ]);
        setAllDbSkills([...all].sort());
      } else setError("Skills could not be loaded.");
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
      const { data, error: loadError, cancelled: requestCancelled } = await apiFetch<ExperienceEditorData>(`/api/admin/experiences/${id}`, { signal: controller.signal });
      if (cancelled || requestCancelled) return;
      if (data && typeof data.title === "string" && typeof data.slug === "string" && typeof data.company === "string" && typeof data.role === "string" && typeof data.startDate === "string" && (data.location == null || typeof data.location === "string") && (data.endDate == null || typeof data.endDate === "string") && (data.content == null || typeof data.content === "string") && (data.skills == null || (Array.isArray(data.skills) && data.skills.every((skill) => typeof skill === "string"))) && (data.logo == null || typeof data.logo === "string")) {
        setTitle(data.title || "");
        setSlug(data.slug);
        setSlugManual(true);
        setCompany(data.company);
        setRole(data.role);
        setLocation(data.location || "");
        setStartDate(data.startDate || "");
        setEndDate(data.endDate || "");
        setContent(data.content || "");
        setContentFormat("html");
        const loadedSkills = data.skills || [];
        setSkills(loadedSkills.join(", "));
        setSkillsList(loadedSkills);
        setLogo(data.logo || "");
        setLoaded(true);
      } else {
        setError(loadError || "Failed to load experience");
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
    trackChanges({ title, slug, company, role, location, startDate, endDate, content, contentFormat, skillsList, skillInput, logo });
  }, [loaded, title, slug, company, role, location, startDate, endDate, content, contentFormat, skillsList, skillInput, logo, trackChanges]);

  const restoreDraft = () => {
    const draft = autosave.loadDraft();
    if (!draft) return;
    setTitle(draft.title); setSlug(draft.slug); setSlugManual(true); setCompany(draft.company); setRole(draft.role);
    setLocation(draft.location); setStartDate(draft.startDate); setEndDate(draft.endDate); setContent(draft.content);
    setContentFormat(draft.contentFormat); setSkillsList(draft.skillsList); setSkills(draft.skillsList.join(", "));
    setSkillInput(draft.skillInput); setLogo(draft.logo); setError("");
  };

  const handleCompanyChange = (val: string) => {
    setCompany(val);
    if (!slugManual) setSlug(slugify(val));
  };

  const addSkill = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed || skillsList.includes(trimmed)) return;
    const updated = [...skillsList, trimmed];
    setSkillsList(updated);
    setSkills(updated.join(", "));
    setSkillInput("");
    setShowSuggestions(false);
  };

  const removeSkill = (name: string) => {
    const updated = skillsList.filter((s) => s !== name);
    setSkillsList(updated);
    setSkills(updated.join(", "));
  };

  const handleSkillInputChange = (val: string) => {
    setSkillInput(val);
    if (val.trim()) {
      const filtered = allDbSkills.filter(
        (s) =>
          s.toLowerCase().includes(val.toLowerCase()) && !skillsList.includes(s)
      );
      setSkillSuggestions(filtered);
      setShowSuggestions(filtered.length > 0);
    } else {
      setShowSuggestions(false);
    }
  };

  const handleSkillKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addSkill(skillInput);
    }
    if (e.key === "Backspace" && !skillInput && skillsList.length > 0) {
      removeSkill(skillsList[skillsList.length - 1]);
    }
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
        title: title || company,
        slug,
        company,
        role,
        location,
        startDate,
        endDate: endDate || null,
        content: html,
        skills: skillsList,
        logo,
      };

      const method = id ? "PUT" : "POST";
      const { data, error: err } = await apiFetch<{ id?: unknown; slug?: unknown; company?: unknown }>("/api/admin/experiences", {
        method,
        body: JSON.stringify(payload),
      });

      if (!mounted.current) return;
      if (err || typeof data?.id !== "string" || (id && data.id !== id) || typeof data.slug !== "string" || typeof data.company !== "string") setError(err || "Invalid response from server.");
      else { if (!autosave.discardDraft()) toast.warning("Saved, but the browser draft could not be cleared."); router.push("/admin/experiences"); }
    } catch {
      if (mounted.current) setError("Failed to save experience. Please try again.");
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
      const { data, error: err } = await apiFetch<{ success?: unknown }>("/api/admin/experiences", { method: "DELETE", body: JSON.stringify({ id }) });
      if (!mounted.current) return;
      if (err || data?.success !== true) setDeleteError(err || "Invalid response from server.");
      else { setDeleteOpen(false); if (!autosave.discardDraft()) toast.warning("Deleted, but the browser draft could not be cleared."); router.push("/admin/experiences"); }
    } catch {
      if (mounted.current) setDeleteError("Failed to delete experience. Please try again.");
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
        backHref="/admin/experiences"
        title={id ? "Edit Experience" : "New Experience"}
        subtitle={
          id ? `Editing: ${company || "Untitled"}` : "Add a new work experience"
        }
        isNew={!id}
        saving={saving}
        busy={saving || deleting || uploadCount > 0}
        saveDisabled={saving || deleting || uploadCount > 0 || loadFailed || !company || !role || !slug || !startDate}
        onSave={handleSave}
        onDelete={id ? handleDelete : undefined}
        error={error || autosave.error || ""}
        lastSaved={autosave.lastSaved}
        isDirty={autosave.isDirty}
        draftBanner={showDraftBanner ? {
          onRestore: restoreDraft,
          onDiscard: () => { autosave.discardDraft(); },
        } : undefined}
      />

      <DeleteDialog open={deleteOpen} pending={deleting} error={deleteError} name={`${company || "Untitled"} experience`} onConfirm={confirmDelete} onCancel={() => { if (!writeBusy.current) setDeleteOpen(false); }} opener={deleteOpener} />

      <fieldset disabled={saving || deleting} className="grid min-w-0 gap-6 border-0 p-0 lg:grid-cols-[1fr_320px]">
        {/* Main editor */}
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="company">Company *</Label>
              <Input
                id="company"
                name="company"
                value={company}
                onChange={(e) => handleCompanyChange(e.target.value)}
                placeholder="Company name"
                className="text-lg font-semibold"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="role">Role *</Label>
              <Input
                id="role"
                name="role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Your role / title"
                className="text-lg font-semibold"
              />
            </div>
          </div>

          <MarkdownEditor
            value={content}
            onChange={setContent}
            placeholder="Describe your responsibilities, achievements..."
            minHeight={350}
            format={contentFormat}
            onConvertToMarkdown={() => { setContent(turndown.turndown(content)); setContentFormat("markdown"); }}
            onUploadingChange={setUploadPending}
          />
        </div>

        {/* Metadata sidebar */}
        <div className="space-y-6">
          <div className="rounded-lg border p-4">
            <h3 className="mb-4 text-sm font-semibold">Details</h3>
            <div className="space-y-4">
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
                <Label htmlFor="displayTitle">Display Title</Label>
                <Input
                  id="displayTitle"
                  name="displayTitle"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Optional display title"
                />
              </div>

              <Separator />

              <div className="space-y-2">
                <Label htmlFor="location">Location</Label>
                <Input
                  id="location"
                  name="location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="City, Country"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <DatePickerField
                  label="Start Date"
                  value={startDate}
                  onChange={setStartDate}
                  displayFormat="MMM yyyy"
                  placeholder="Start"
                  required
                />
                <DatePickerField
                  label="End Date"
                  value={endDate}
                  onChange={setEndDate}
                  displayFormat="MMM yyyy"
                  placeholder="Present"
                  helperText="Leave empty for current role"
                />
              </div>

              <Separator />

              <div className="space-y-2">
                <Label htmlFor="skills">Skills</Label>
                <div className="rounded-md border p-2">
                  <div className="flex flex-wrap gap-1">
                    {skillsList.map((s) => (
                      <span
                        key={s}
                        className="bg-primary/10 text-primary inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]"
                      >
                        {s}
                        <button
                          type="button"
                          onClick={() => removeSkill(s)}
                          className="hover:text-destructive"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    <div className="relative flex-1">
                      <input
                        ref={skillInputRef}
                        id="skills"
                        name="skills"
                        value={skillInput}
                        onChange={(e) => handleSkillInputChange(e.target.value)}
                        onKeyDown={handleSkillKeyDown}
                        onFocus={() => {
                          if (skillInput.trim()) {
                            const filtered = allDbSkills.filter(
                              (s) =>
                                s
                                  .toLowerCase()
                                  .includes(skillInput.toLowerCase()) &&
                                !skillsList.includes(s)
                            );
                            setSkillSuggestions(filtered);
                            setShowSuggestions(filtered.length > 0);
                          }
                        }}
                        onBlur={() =>
                          setTimeout(() => setShowSuggestions(false), 200)
                        }
                        placeholder={
                          skillsList.length === 0
                            ? "Type to search skills..."
                            : "Add more..."
                        }
                        className="min-w-[120px] border-0 bg-transparent py-0.5 text-sm outline-none"
                      />
                      {showSuggestions && (
                        <div className="bg-popover absolute top-full left-0 z-50 mt-1 max-h-40 w-56 overflow-y-auto rounded-md border shadow-md">
                          {skillSuggestions.slice(0, 10).map((s) => (
                            <button
                              key={s}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => addSkill(s)}
                              className="hover:bg-accent w-full px-3 py-1.5 text-left text-xs"
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <p className="text-muted-foreground text-[10px]">
                  Type and press Enter or comma to add. Suggestions from
                  existing skills.
                </p>
              </div>

              <ImageUploadField
                id="logo"
                label="Logo"
                value={logo}
                onChange={setLogo}
                folder="logos"
                previewClassName="h-12 w-12 rounded border object-contain"
                onUploadingChange={setUploadPending}
              />
            </div>
          </div>
        </div>
      </fieldset>
    </div>
  );
}
