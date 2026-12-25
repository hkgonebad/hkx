"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Save, Trash2, Eye, Clock } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface EditorHeaderProps {
  backHref: string;
  title: string;
  subtitle: string;
  isNew: boolean;
  saving: boolean;
  busy?: boolean;
  saveDisabled: boolean;
  onSave: () => void;
  onDelete?: (opener: HTMLElement) => void;
  /** Optional second save action (e.g. "Save Draft" for blogs) */
  secondaryAction?: { label: string; onClick: () => void };
  previewHref?: string;
  error?: string;
  /** Autosave info */
  lastSaved?: Date | null;
  isDirty?: boolean;
  /** Draft banner */
  draftBanner?: {
    onRestore: () => void;
    onDiscard: () => void;
  };
}

export default function EditorHeader({
  backHref,
  title,
  subtitle,
  isNew,
  saving,
  busy = saving,
  saveDisabled,
  onSave,
  onDelete,
  secondaryAction,
  previewHref,
  error,
  lastSaved,
  isDirty,
  draftBanner,
}: EditorHeaderProps) {
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild>
            <Link href={backHref} aria-label={`Back to ${title.replace(/^(Edit|New) /, "")}`} aria-disabled={busy} onClick={(event) => { if (busy) event.preventDefault(); }}>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">{title}</h1>
            <p className="text-muted-foreground text-sm">{subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!isNew && onDelete && (
            <Button variant="ghost" size="sm" onClick={(event) => onDelete(event.currentTarget)} disabled={busy}>
              <Trash2 className="mr-1.5 h-4 w-4" /> Delete
            </Button>
          )}
          {previewHref && (
            <Button variant="outline" size="sm" asChild>
              <Link href={previewHref} target="_blank">
                <Eye className="mr-1.5 h-4 w-4" /> Preview
              </Link>
            </Button>
          )}
          {secondaryAction && (
            <Button
              variant="outline"
              size="sm"
              onClick={secondaryAction.onClick}
              disabled={saveDisabled || busy}
            >
              <Save className="mr-1.5 h-4 w-4" />
              {secondaryAction.label}
            </Button>
          )}
          <Button size="sm" onClick={onSave} disabled={saveDisabled || busy}>
            <Save className="mr-1.5 h-4 w-4" />
            {saving ? "Saving..." : isNew ? "Create" : "Update"}
          </Button>
        </div>
      </div>

      {draftBanner && (
        <div className="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm dark:border-amber-900 dark:bg-amber-950">
          <span className="text-amber-700 dark:text-amber-400">
            You have unsaved changes from a previous session.
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={draftBanner.onDiscard}
              disabled={busy}
            >
              Discard
            </Button>
            <Button size="sm" onClick={draftBanner.onRestore} disabled={busy}>
              Restore Draft
            </Button>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-4 py-2 text-sm">
          {error}
        </div>
      )}

      {(lastSaved || isDirty) && (
        <p className="text-muted-foreground flex items-center gap-1 text-xs">
          <Clock className="h-3 w-3" />
          {lastSaved && <>Autosaved {formatDistanceToNow(lastSaved, { addSuffix: true })}</>}
          {isDirty && <span>{lastSaved ? " · Unsaved changes" : "Unsaved changes"}</span>}
        </p>
      )}
    </>
  );
}
