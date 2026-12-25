"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import DeleteDialog from "@/components/admin/DeleteDialog";
import { adminFetch as apiFetch } from "@/hooks/useAdminApi";
import { Plus, Pencil, Trash2, Check, X, RefreshCw } from "lucide-react";
import { Zap } from "@/components/ui/icons";

interface Skill {
  id: string;
  name: string;
  category: string;
  createdAt?: string;
}

const CATEGORIES = ["language", "framework", "tool", "database", "cloud", "design", "general"];

function isSkill(value: unknown): value is Skill {
  return !!value && typeof value === "object" &&
    typeof (value as Skill).id === "string" && (value as Skill).id.trim() !== "" &&
    typeof (value as Skill).name === "string" &&
    typeof (value as Skill).category === "string";
}

export default function AdminSkillsPage() {
  const [managed, setManaged] = useState<Skill[]>([]);
  const [fromExperiences, setFromExperiences] = useState<string[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "error">("loading");
  const [readError, setReadError] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("general");
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [selectedSkill, setSelectedSkill] = useState<Skill | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const mounted = useRef(true);
  const loadController = useRef<AbortController | null>(null);
  const writeInFlight = useRef(false);
  const deleteOpener = useRef<HTMLButtonElement | null>(null);

  const readSkills = useCallback(async () => {
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    const result = await apiFetch<unknown>("/api/admin/skills", { signal: controller.signal });
    if (!mounted.current || loadController.current !== controller || result.cancelled) return;
    const data = result.data as { managed?: unknown; fromExperiences?: unknown } | null;
    if (result.error || !data || !Array.isArray(data.managed) || !data.managed.every(isSkill) ||
      !Array.isArray(data.fromExperiences) || !data.fromExperiences.every((name) => typeof name === "string")) {
      setLoadState("error");
      setReadError(result.error || "The skills list response was invalid.");
      return;
    }
    setManaged(data.managed);
    setFromExperiences(data.fromExperiences);
    setLoadState("loaded");
  }, []);

  function refreshSkills() {
    setLoadState("loading");
    setReadError(null);
    return readSkills();
  }

  useEffect(() => {
    mounted.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- This loader only updates state after the HTTP response.
    void readSkills();
    return () => {
      mounted.current = false;
      loadController.current?.abort();
      loadController.current = null;
    };
  }, [readSkills]);

  const runWrite = async (
    method: "POST" | "PUT" | "DELETE",
    body: Record<string, string>,
    confirmed: (data: unknown) => boolean,
    onSuccess: () => void,
    onFailure: (message: string) => void = setWriteError
  ) => {
    if (writeInFlight.current) return;
    writeInFlight.current = true;
    setWriting(true);
    setWriteError(null);
    try {
      const result = await apiFetch<unknown>("/api/admin/skills", { method, body: JSON.stringify(body) });
      if (!mounted.current) return;
      if (result.error || !confirmed(result.data)) {
        onFailure(result.error || "The server did not confirm this change.");
        return;
      }
      onSuccess();
      await refreshSkills();
    } finally {
      writeInFlight.current = false;
      if (mounted.current) setWriting(false);
    }
  };

  const handleAdd = () => {
    if (!newName.trim() || writing) return;
    void runWrite("POST", { name: newName, category: newCategory }, isSkill, () => {
      setNewName("");
      setNewCategory("general");
    });
  };

  const handleUpdate = () => {
    if (!editId || !editName.trim() || writing) return;
    const id = editId;
    void runWrite("PUT", { id, name: editName, category: editCategory },
      (data) => isSkill(data) && data.id === id, () => setEditId(null));
  };

  const handleDelete = () => {
    if (!selectedSkill || writing) return;
    const skill = selectedSkill;
    setDeleteError(null);
    void runWrite("DELETE", { id: skill.id },
      (data) => !!data && typeof data === "object" && (data as { success?: unknown }).success === true,
      () => {
        setSelectedSkill(null);
        setDeleteError(null);
      }, setDeleteError);
  };

  const importSkill = (name: string) => {
    if (writing) return;
    void runWrite("POST", { name, category: "general" }, isSkill, () => undefined);
  };

  const managedNames = new Set(managed.map((skill) => skill.name.toLowerCase()));
  const unmanaged = fromExperiences.filter((name) => !managedNames.has(name.toLowerCase()));
  const grouped = managed.reduce<Record<string, Skill[]>>((groups, skill) => {
    const category = skill.category || "general";
    groups[category] ??= [];
    groups[category].push(skill);
    return groups;
  }, {});

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Skills</h1>
        <p className="text-muted-foreground mt-1">Manage your skills and technologies</p>
      </div>

      {writeError && <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{writeError}</p>}

      <div className="flex items-end gap-3 rounded-lg border p-4">
        <div className="flex-1 space-y-1">
          <label htmlFor="skill-name" className="text-sm font-medium">Skill Name</label>
          <Input id="skill-name" value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="e.g. TypeScript, React, Docker" disabled={writing} onKeyDown={(event) => event.key === "Enter" && handleAdd()} />
        </div>
        <div className="w-40 space-y-1">
          <label htmlFor="skill-category" className="text-sm font-medium">Category</label>
          <Select value={newCategory} onValueChange={setNewCategory} disabled={writing}>
            <SelectTrigger id="skill-category"><SelectValue /></SelectTrigger>
            <SelectContent>{CATEGORIES.map((category) => <SelectItem key={category} value={category}>{category.charAt(0).toUpperCase() + category.slice(1)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <Button onClick={handleAdd} disabled={!newName.trim() || writing}><Plus className="mr-1.5 h-4 w-4" /> Add</Button>
      </div>

      {loadState === "error" && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-destructive/40 p-3 text-sm">
          <span>{readError}</span><Button variant="outline" size="sm" onClick={() => void refreshSkills()}><RefreshCw className="mr-2 h-3.5 w-3.5" />Retry</Button>
        </div>
      )}

      {loadState === "loaded" && unmanaged.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950">
          <h3 className="mb-2 text-sm font-semibold text-amber-700 dark:text-amber-400">Skills from Experiences (not yet managed)</h3>
          <div className="flex flex-wrap gap-2">{unmanaged.map((name) => (
            <Button key={name} type="button" variant="outline" size="sm" disabled={writing} onClick={() => importSkill(name)} className="gap-1 border-amber-300 dark:border-amber-700"><Plus className="h-3 w-3" />{name}</Button>
          ))}</div>
          <p className="text-muted-foreground mt-2 text-xs">Click to add to managed skills</p>
        </div>
      )}

      <div className="rounded-lg border">
        <Table>
          <TableHeader><TableRow><TableHead>Skill</TableHead><TableHead>Category</TableHead><TableHead className="w-24">Actions</TableHead></TableRow></TableHeader>
          <TableBody>
            {loadState === "loaded" && managed.map((skill) => <TableRow key={skill.id}>
              <TableCell>{editId === skill.id ? <Input value={editName} disabled={writing} onChange={(event) => setEditName(event.target.value)} className="h-8" autoFocus onKeyDown={(event) => { if (event.key === "Enter") handleUpdate(); if (event.key === "Escape" && !writing) setEditId(null); }} /> : <span className="font-medium">{skill.name}</span>}</TableCell>
              <TableCell>{editId === skill.id ? <Select value={editCategory} onValueChange={setEditCategory} disabled={writing}><SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger><SelectContent>{CATEGORIES.map((category) => <SelectItem key={category} value={category}>{category.charAt(0).toUpperCase() + category.slice(1)}</SelectItem>)}</SelectContent></Select> : <Badge variant="secondary" className="capitalize">{skill.category}</Badge>}</TableCell>
              <TableCell>{editId === skill.id ? <div className="flex gap-1"><Button variant="ghost" size="icon" disabled={writing || !editName.trim()} aria-label={`Save ${skill.name}`} onClick={handleUpdate}><Check className="h-4 w-4 text-primary" /></Button><Button variant="ghost" size="icon" disabled={writing} aria-label={`Cancel editing ${skill.name}`} onClick={() => setEditId(null)}><X className="h-4 w-4" /></Button></div> : <div className="flex gap-1"><Button variant="ghost" size="icon" disabled={writing} aria-label={`Edit ${skill.name}`} onClick={() => { setEditId(skill.id); setEditName(skill.name); setEditCategory(skill.category); setWriteError(null); }}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" disabled={writing} aria-label={`Delete ${skill.name}`} onClick={(event) => { setSelectedSkill(skill); setDeleteError(null); deleteOpener.current = event.currentTarget; }}><Trash2 className="h-4 w-4 text-destructive" /></Button></div>}</TableCell>
            </TableRow>)}
            {loadState === "loading" && <TableRow><TableCell colSpan={3} className="py-12 text-center text-muted-foreground">Loading skills…</TableCell></TableRow>}
            {loadState === "error" && <TableRow><TableCell colSpan={3} className="py-12 text-center text-muted-foreground">Skills could not be loaded.</TableCell></TableRow>}
            {loadState === "loaded" && managed.length === 0 && <TableRow><TableCell colSpan={3} className="py-12 text-center text-muted-foreground"><Zap className="mx-auto mb-2 h-8 w-8 opacity-50" /><p>No skills yet. Add your first skill above.</p></TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>

      {loadState === "loaded" && Object.keys(grouped).length > 0 && <div className="space-y-3"><h3 className="text-sm font-semibold">By Category</h3><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(grouped).map(([category, skills]) => <div key={category} className="rounded-lg border p-3"><h4 className="text-muted-foreground mb-2 text-xs font-semibold tracking-wider uppercase">{category}</h4><div className="flex flex-wrap gap-1">{skills.map((skill) => <Badge key={skill.id} variant="outline" className="text-xs">{skill.name}</Badge>)}</div></div>)}</div></div>}

      <DeleteDialog open={selectedSkill !== null} pending={writing} error={deleteError} name={selectedSkill?.name ?? ""} onConfirm={handleDelete} onCancel={() => { if (writeInFlight.current) return; setSelectedSkill(null); setDeleteError(null); }} opener={deleteOpener} />
    </div>
  );
}
