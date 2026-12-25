"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import AdminListPage from "@/components/admin/AdminListPage";
import {
  GripVertical,
  ArrowUpDown,
  List,
  Save,
  Loader2,
} from "lucide-react";
import { FolderKanban, Star } from "@/components/ui/icons";
import { useAdminApi } from "@/hooks/useAdminApi";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

interface ProjectRow {
  id: string;
  slug: string;
  title: string;
  status: string | null;
  featured: boolean;
  show: boolean;
  date: string | null;
  createdAt: string | null;
  sortOrder: number | null;
}

function SortableProjectRow({ project, disabled }: { project: ProjectRow; disabled: boolean }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: project.id, disabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`bg-card flex items-center gap-3 rounded-lg border px-4 py-3 ${
        isDragging ? "z-50 opacity-90 shadow-lg" : ""
      }`}
    >
      <button
        type="button"
        aria-label={`Reorder ${project.title}`}
        disabled={disabled}
        className="text-muted-foreground hover:text-foreground cursor-grab touch-none"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-5 w-5" />
      </button>

      <span className="text-muted-foreground w-6 text-center font-mono text-sm">
        {project.sortOrder ?? "—"}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <FolderKanban className="text-muted-foreground h-4 w-4 shrink-0" />
          <span className="truncate font-medium">{project.title}</span>
          {project.featured && (
            <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" />
          )}
        </div>
        <div className="text-muted-foreground ml-6 text-xs">
          /{project.slug}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Badge variant="outline">{project.status || "—"}</Badge>
        <Badge variant={project.show ? "default" : "secondary"}>
          {project.show ? "Visible" : "Hidden"}
        </Badge>
      </div>
    </div>
  );
}

export default function AdminProjectsPage() {
  const [mode, setMode] = useState<"list" | "reorder">("list");
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveInProgress = useRef(false);
  const modeRef = useRef(mode);
  const mounted = useRef(true);
  const loadController = useRef<AbortController | null>(null);
  const { apiFetch } = useAdminApi();

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const loadProjects = async () => {
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    setProjects([]);
    setLoaded(false);
    setLoadError(null);
    setDirty(false);
    setSaveError(null);
    const { data, error } = await apiFetch<ProjectRow[]>("/api/admin/projects?mode=reorder", { signal: controller.signal });
    if (!mounted.current || loadController.current !== controller || controller.signal.aborted) return;
    if (error || !Array.isArray(data)) {
      setLoadError(error || "Invalid response from server.");
      return;
    }
    setProjects(data);
    setLoaded(true);
  };

  useEffect(() => {
    if (mode !== "reorder") return;
    return () => {
      loadController.current?.abort();
      loadController.current = null;
    };
  }, [mode]);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (saving || saveInProgress.current || projects.length > 500 || !over || active.id === over.id) return;

    const oldIndex = projects.findIndex((p) => p.id === active.id);
    const newIndex = projects.findIndex((p) => p.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const reordered = arrayMove(projects, oldIndex, newIndex);
    setProjects(reordered.map((p, i) => ({ ...p, sortOrder: i + 1 })));
    setDirty(true);
    setSaveError(null);
  }

  async function handleSaveOrder() {
    if (saveInProgress.current || mode !== "reorder" || !dirty || projects.length > 500) return;
    saveInProgress.current = true;
    const savingMode = mode;
    setSaving(true);
    setSaveError(null);
    const items = projects.map((p, index) => ({
      id: p.id,
      sortOrder: index + 1,
    }));
    try {
      const result = await apiFetch<{ success?: boolean }>("/api/admin/projects", {
        method: "PATCH",
        body: JSON.stringify({ items }),
      });
      if (!mounted.current || modeRef.current !== savingMode) return;
      if (result.error || result.data?.success !== true) {
        setSaveError(result.error || "The server did not confirm the new order.");
        return;
      }
      setDirty(false);
    } finally {
      saveInProgress.current = false;
      if (mounted.current && modeRef.current === savingMode) setSaving(false);
    }
  }

  if (mode === "reorder") {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">
              Reorder Projects
            </h1>
            <p className="text-muted-foreground mt-1">
              Drag and drop to set display order on the public projects page
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => {
                modeRef.current = "list";
                setMode("list");
                setDirty(false);
              }}
            >
              <List className="mr-1.5 h-4 w-4" /> Back to List
            </Button>
            <Button onClick={handleSaveOrder} disabled={!loaded || !dirty || saving || projects.length > 500}>
              {saving ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-1.5 h-4 w-4" />
              )}
              Save Order
            </Button>
          </div>
        </div>

        {projects.length > 500 && loaded && (
          <p role="alert" className="text-destructive">Reordering supports up to 500 projects. This list has {projects.length}; reduce it before changing the order.</p>
        )}
        {loadError && (
          <div role="alert" className="text-destructive flex items-center gap-2">
            <span>{loadError}</span>
            <Button variant="outline" onClick={() => { modeRef.current = "list"; setMode("list"); }}>Back to List</Button>
            <Button variant="outline" onClick={() => void loadProjects()}>Retry load</Button>
          </div>
        )}
        {saveError && <p role="alert" className="text-destructive">{saveError}</p>}
        {loaded && <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={projects.map((p) => p.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-2">
              {projects.map((project) => (
                <SortableProjectRow key={project.id} project={project} disabled={saving || projects.length > 500} />
              ))}
            </div>
          </SortableContext>
        </DndContext>}

        {!loaded && !loadError && <p className="text-muted-foreground py-12 text-center">Loading projects…</p>}
        {loaded && projects.length === 0 && (
          <div className="text-muted-foreground py-12 text-center">
            <FolderKanban className="mx-auto mb-2 h-8 w-8 opacity-50" />
            <p>No projects yet</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <AdminListPage<ProjectRow>
        title="Projects"
        description="Manage your portfolio projects"
        apiEndpoint="/api/admin/projects"
        basePath="/admin/projects"
        icon={FolderKanban}
        getItemName={(p) => p.title}
        columns={[
          {
            header: "Title",
            render: (p) => (
              <Link
                href={`/admin/projects/${p.id}`}
                className="hover:text-primary flex items-center gap-2 font-medium transition-colors"
              >
                <FolderKanban className="text-muted-foreground h-4 w-4" />
                <div className="flex items-center gap-2">
                  <div>
                    <div>{p.title}</div>
                    <div className="text-muted-foreground text-xs">
                      /{p.slug}
                    </div>
                  </div>
                  {p.featured && (
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  )}
                </div>
              </Link>
            ),
          },
          {
            header: "Status",
            render: (p) => <Badge variant="outline">{p.status || "—"}</Badge>,
          },
          {
            header: "Visibility",
            render: (p) => (
              <Badge variant={p.show ? "default" : "secondary"}>
                {p.show ? "Visible" : "Hidden"}
              </Badge>
            ),
          },
          {
            header: "Date",
            render: (p) => (
              <span className="text-muted-foreground">
                {p.createdAt
                  ? new Date(p.createdAt).toLocaleDateString()
                  : p.date
                    ? new Date(p.date).toLocaleDateString()
                    : "—"}
              </span>
            ),
          },
        ]}
        headerExtra={
          <Button variant="outline" onClick={() => { modeRef.current = "reorder"; setMode("reorder"); void loadProjects(); }}>
            <ArrowUpDown className="mr-1.5 h-4 w-4" /> Reorder
          </Button>
        }
      />
    </>
  );
}
