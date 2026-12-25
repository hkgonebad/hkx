"use client";

import { useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAdminApi } from "@/hooks/useAdminApi";
import { Plus, Pencil, Trash2, RefreshCw, type LucideIcon } from "lucide-react";
import DeleteDialog from "@/components/admin/DeleteDialog";

interface ColumnDef<T> {
  header: string;
  className?: string;
  render: (item: T) => ReactNode;
}

interface AdminListPageProps<T extends { id: string }> {
  title: string;
  description: string;
  apiEndpoint: string;
  basePath: string;
  icon: LucideIcon;
  columns: ColumnDef<T>[];
  /** Used for delete confirmation — return a display name given the item */
  getItemName: (item: T) => string;
  emptyMessage?: string;
  emptyCta?: string;
  /** Extra content rendered next to the "New" button */
  headerExtra?: ReactNode;
}

export default function AdminListPage<T extends { id: string }>({
  title,
  description,
  apiEndpoint,
  basePath,
  icon: Icon,
  columns,
  getItemName,
  emptyMessage,
  emptyCta,
  headerExtra,
}: AdminListPageProps<T>) {
  const { apiFetch, loading } = useAdminApi();
  const [items, setItems] = useState<T[] | null>(null);
  const [page, setPage] = useState(0);
  const pageRef = useRef(0);
  const [requestedPage, setRequestedPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<T | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteInFlight = useRef(false);
  const deleteOpener = useRef<HTMLButtonElement | null>(null);
  const loadController = useRef<AbortController | null>(null);
  const readInFlight = useRef(false);
  const activeEndpoint = useRef<string | null>(null);
  const endpointGeneration = useRef(0);
  const mounted = useRef(true);

  const loadItems = useCallback(async (offset: number) => {
    if (readInFlight.current) return false;
    readInFlight.current = true;
    setReading(true);
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    const separator = apiEndpoint.includes("?") ? "&" : "?";
    try {
      const result = await apiFetch<T[]>(`${apiEndpoint}${separator}limit=50&after=${offset}`, { signal: controller.signal });
      if (loadController.current !== controller || result.cancelled) return false;
      const nextCursor = result.headers?.get("X-Next-Cursor");
      const moreHeader = result.headers?.get("X-Has-More");
      const ids = new Set<string>();
      const validRows = Array.isArray(result.data) && result.data.length <= 50 && result.data.every((item) => {
        if (!item || typeof item !== "object" || typeof item.id !== "string" || !item.id || ids.has(item.id)) return false;
        ids.add(item.id);
        return true;
      });
      const validHeaders = (moreHeader === "true" || moreHeader === "false") && typeof nextCursor === "string" &&
        (moreHeader === "false" ? nextCursor === "" : /^\d+$/.test(nextCursor) && Number.isSafeInteger(Number(nextCursor)) && nextCursor === String(offset + 50));
      if (result.error || !validRows || !validHeaders) {
        setError(result.error || "Invalid response from server.");
        return false;
      }
      setItems(result.data);
      pageRef.current = offset;
      setPage(offset);
      setRequestedPage(offset);
      setHasMore(moreHeader === "true");
      setError(null);
      return true;
    } finally {
      if (loadController.current === controller) {
        readInFlight.current = false;
        setReading(false);
      }
    }
  }, [apiFetch, apiEndpoint]);

  useEffect(() => {
    mounted.current = true;
    activeEndpoint.current = apiEndpoint;
    endpointGeneration.current++;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Clear old rows immediately when the API endpoint changes.
    setItems(null);
    pageRef.current = 0;
    setPage(0);
    setRequestedPage(0);
    setHasMore(false);
    setError(null);
    setSelectedItem(null);
    setDeleteError(null);
    if (!deleteInFlight.current) setDeletingId(null);
    void loadItems(0);
    return () => {
      mounted.current = false;
      activeEndpoint.current = null;
      loadController.current?.abort();
      loadController.current = null;
      readInFlight.current = false;
    };
  }, [loadItems, apiEndpoint]);

  const handleDelete = async () => {
    if (!selectedItem || deleteInFlight.current) return;
    const item = selectedItem;
    const endpoint = apiEndpoint;
    const generation = endpointGeneration.current;
    deleteInFlight.current = true;
    setDeletingId(item.id);
    setDeleteError(null);
    try {
      const result = await apiFetch<{ success?: unknown; error?: unknown }>(endpoint, {
        method: "DELETE",
        body: JSON.stringify({ id: item.id }),
      });
      if (!mounted.current || activeEndpoint.current !== endpoint || endpointGeneration.current !== generation || result.cancelled) return;
      if (result.error || !result.data || typeof result.data !== "object" || result.data.success !== true) {
        setDeleteError(result.error || (typeof result.data?.error === "string" ? result.data.error : "Could not confirm deletion. Please try again."));
        return;
      }
      setSelectedItem(null);
      setDeleteError(null);
      deleteInFlight.current = false;
      setItems((current) => current?.filter((row) => row.id !== item.id) ?? null);
      const offset = items?.length === 1 && page > 0 ? Math.max(0, page - 50) : page;
      setRequestedPage(offset);
      await loadItems(offset);
    } finally {
      deleteInFlight.current = false;
      if (mounted.current) setDeletingId(null);
    }
  };

  const changePage = (offset: number) => {
    if (readInFlight.current || deleteInFlight.current || offset < 0 || (offset > page && !hasMore)) return;
    setRequestedPage(offset);
    void loadItems(offset);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          <p className="text-muted-foreground mt-1">{description}</p>
        </div>
        <div className="flex gap-2">
          {headerExtra}
          <Button asChild>
            <Link href={`${basePath}/new`}>
              <Plus className="mr-1.5 h-4 w-4" /> New {title.replace(/s$/, "")}
            </Link>
          </Button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-destructive/40 p-3 text-sm">
          <span>{error}</span>
          <Button variant="outline" size="sm" disabled={reading || deletingId !== null} onClick={() => void loadItems(requestedPage)}>
            <RefreshCw className="mr-2 h-3.5 w-3.5" /> Retry
          </Button>
        </div>
      )}

      <DeleteDialog
        open={selectedItem !== null}
        pending={deletingId !== null}
        error={deleteError}
        name={selectedItem ? getItemName(selectedItem) : ""}
        onConfirm={() => void handleDelete()}
        onCancel={() => {
          if (deleteInFlight.current) return;
          setSelectedItem(null);
          setDeleteError(null);
        }}
        opener={deleteOpener}
      />

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((col) => (
                <TableHead key={col.header} className={col.className}>
                  {col.header}
                </TableHead>
              ))}
              <TableHead className="w-24">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!reading && items?.map((item) => (
              <TableRow key={item.id}>
                {columns.map((col) => (
                  <TableCell key={col.header}>{col.render(item)}</TableCell>
                ))}
                <TableCell>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" asChild aria-label={`Edit ${getItemName(item)}`}>
                      <Link href={`${basePath}/${item.id}`}>
                        <Pencil className="h-4 w-4" />
                      </Link>
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={deletingId !== null || reading}
                      aria-label={`Delete ${getItemName(item)}`}
                      onClick={(event) => { deleteOpener.current = event.currentTarget; setDeleteError(null); setSelectedItem(item); }}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {(items === null || reading) && (
              <TableRow>
                <TableCell colSpan={columns.length + 1} className="text-muted-foreground py-12 text-center">
                  {loading || reading ? "Loading…" : "List could not be loaded."}
                </TableCell>
              </TableRow>
            )}
            {requestedPage === page && items?.length === 0 && !loading && !reading && !error && (
              <TableRow>
                <TableCell
                  colSpan={columns.length + 1}
                  className="text-muted-foreground py-12 text-center"
                >
                  <Icon className="mx-auto mb-2 h-8 w-8 opacity-50" />
                  <p>{emptyMessage || `No ${title.toLowerCase()} yet`}</p>
                  <Button asChild variant="link" size="sm" className="mt-1">
                    <Link href={`${basePath}/new`}>
                      {emptyCta ||
                        `Create your first ${title.toLowerCase().replace(/s$/, "")}`}
                    </Link>
                  </Button>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex items-center justify-between">
        <Button variant="outline" disabled={page === 0 || reading || deletingId !== null} onClick={() => changePage(page - 50)}>Previous</Button>
        <span className="text-muted-foreground text-sm">Page {Math.floor(page / 50) + 1}</span>
        <Button variant="outline" disabled={!hasMore || reading || deletingId !== null} onClick={() => changePage(page + 50)}>Next</Button>
      </div>
    </div>
  );
}
