"use client";

import { useState, useEffect, useRef, useCallback } from "react";

const AUTOSAVE_INTERVAL = 30_000;
const MAX_DRAFT_SIZE = 2 * 1024 * 1024;
const STORAGE_PREFIX = "admin_autosave_";

interface AutosaveOptions<T> {
  key: string;
  debounce?: number;
  parseDraft: (value: unknown) => T | null;
}

interface AutosaveReturn<T> {
  hasDraft: boolean;
  loadDraft: () => T | null;
  discardDraft: () => boolean;
  trackChanges: (data: T) => void;
  saveNow: () => void;
  lastSaved: Date | null;
  isDirty: boolean;
  error: string | null;
}

export function useAutosave<T>({
  key,
  debounce = 1000,
  parseDraft,
}: AutosaveOptions<T>): AutosaveReturn<T> {
  const storageKey = STORAGE_PREFIX + key;
  const [hasDraft, setHasDraft] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dataRef = useRef<T | null>(null);
  const dirtyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const storageResolvedRef = useRef(false);
  const recoveryRequiredRef = useRef(true);
  const lastSnapshotRef = useRef<string | null>(null);
  const discardedSnapshotRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      recoveryRequiredRef.current = stored !== null;
      // localStorage is external state; resolve saved draft status after hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHasDraft(stored !== null);
    } catch {
      recoveryRequiredRef.current = true;
      setHasDraft(true);
      setError("Could not check saved draft storage.");
    }
    storageResolvedRef.current = true;
  }, [storageKey]);

  const saveNow = useCallback(() => {
    const data = dataRef.current;
    if (!storageResolvedRef.current || recoveryRequiredRef.current || data === null) return;
    if (dirtyTimerRef.current) clearTimeout(dirtyTimerRef.current);
    try {
      if (parseDraft(data) === null) {
        setError("Current form data could not be saved as a draft.");
        setIsDirty(true);
        return;
      }
      const snapshot = JSON.stringify(data);
      if (snapshot === undefined || snapshot.length > MAX_DRAFT_SIZE) {
        setError("Draft is too large to save.");
        setIsDirty(true);
        return;
      }
      if (snapshot === lastSnapshotRef.current) {
        setIsDirty(false);
        setError(null);
        return;
      }
      localStorage.setItem(storageKey, snapshot);
      lastSnapshotRef.current = snapshot;
      setLastSaved(new Date());
      setIsDirty(false);
      setError(null);
    } catch {
      setIsDirty(true);
      setError("Could not save draft to browser storage.");
    }
  }, [parseDraft, storageKey]);

  const trackChanges = useCallback(
    (data: T) => {
      let snapshot: string | undefined;
      try {
        snapshot = JSON.stringify(data);
      } catch {
        setError("Current form data could not be saved as a draft.");
      }
      if (snapshot === discardedSnapshotRef.current) return;
      discardedSnapshotRef.current = null;
      dataRef.current = data;
      if (dirtyTimerRef.current) clearTimeout(dirtyTimerRef.current);
      dirtyTimerRef.current = setTimeout(() => setIsDirty(true), debounce);
    },
    [debounce]
  );

  const loadDraft = useCallback((): T | null => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw === null) {
        setError("Saved draft is no longer available. Discard it to continue.");
        return null;
      }
      if (raw.length > MAX_DRAFT_SIZE) {
        setError("Saved draft is too large to restore. Discard it to continue.");
        return null;
      }
      const parsed: unknown = JSON.parse(raw);
      const draft = parseDraft(parsed);
      if (draft === null) {
        setError("Saved draft is invalid. Discard it to continue.");
        return null;
      }
      if (dirtyTimerRef.current) clearTimeout(dirtyTimerRef.current);
      dataRef.current = draft;
      lastSnapshotRef.current = raw;
      setHasDraft(false);
      discardedSnapshotRef.current = null;
      recoveryRequiredRef.current = false;
      setIsDirty(false);
      setError(null);
      return draft;
    } catch {
      setError("Saved draft could not be read. Discard it to continue.");
      return null;
    }
  }, [parseDraft, storageKey]);

  const discardDraft = useCallback((): boolean => {
    try {
      const discardedSnapshot = dataRef.current === null ? null : JSON.stringify(dataRef.current);
      localStorage.removeItem(storageKey);
      if (dirtyTimerRef.current) clearTimeout(dirtyTimerRef.current);
      discardedSnapshotRef.current = discardedSnapshot;
      dataRef.current = null;
      lastSnapshotRef.current = null;
      recoveryRequiredRef.current = false;
      setHasDraft(false);
      setIsDirty(false);
      setLastSaved(null);
      setError(null);
      return true;
    } catch {
      setError("Could not discard saved draft from browser storage.");
      return false;
    }
  }, [storageKey]);

  useEffect(() => {
    const interval = setInterval(saveNow, AUTOSAVE_INTERVAL);
    return () => clearInterval(interval);
  }, [saveNow]);

  useEffect(() => () => {
    if (dirtyTimerRef.current) clearTimeout(dirtyTimerRef.current);
    const data = dataRef.current;
    if (!storageResolvedRef.current || recoveryRequiredRef.current || data === null) return;
    try {
      if (parseDraft(data) === null) return;
      const snapshot = JSON.stringify(data);
      if (snapshot === undefined || snapshot.length > MAX_DRAFT_SIZE || snapshot === lastSnapshotRef.current) return;
      localStorage.setItem(storageKey, snapshot);
    } catch {
      // Unmount cleanup cannot report a storage error.
    }
  }, [parseDraft, storageKey]);

  return { hasDraft, loadDraft, discardDraft, trackChanges, saveNow, lastSaved, isDirty, error };
}
