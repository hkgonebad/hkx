"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAdminApi } from "@/hooks/useAdminApi";
import DeleteDialog from "@/components/admin/DeleteDialog";
import { MessageSquare, Trash2, ExternalLink, RefreshCw } from "lucide-react";

interface ContactRow {
  id: string;
  name: string;
  email: string;
  message: string;
  referrer: string | null;
  conversationId: string | null;
  status: string;
  adminNotes: string | null;
  createdAt: string;
  notificationStatus: string;
}

function isContactRow(value: unknown): value is ContactRow {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.name === "string" &&
    typeof row.email === "string" && typeof row.message === "string" &&
    (row.referrer === null || typeof row.referrer === "string") &&
    (row.conversationId === null || typeof row.conversationId === "string") &&
    typeof row.status === "string" &&
    (row.adminNotes === null || typeof row.adminNotes === "string") &&
    typeof row.createdAt === "string" && typeof row.notificationStatus === "string";
}

export default function AdminContactsPage() {
  const { apiFetch } = useAdminApi();
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [newCount, setNewCount] = useState<number | null>(null);
  const [writePending, setWritePending] = useState(false);
  const [deleteContact, setDeleteContact] = useState<ContactRow | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const loadRequestRef = useRef(0);
  const cursorRef = useRef(cursor);
  const mountedRef = useRef(false);
  const writeActiveRef = useRef(false);
  const deleteOpenerRef = useRef<HTMLElement | null>(null);

  const load = useCallback(async (pageCursor: string | null, signal?: AbortSignal) => {
    const requestId = ++loadRequestRef.current;
    setLoading(true);
    const query = pageCursor ? `?after=${encodeURIComponent(pageCursor)}` : "";
    const result = await apiFetch<unknown>(`/api/admin/contacts${query}`, { signal });
    if (!mountedRef.current || signal?.aborted || result.cancelled || requestId !== loadRequestRef.current) return;
    setLoading(false);
    if (result.error || !Array.isArray(result.data) || !result.data.every(isContactRow)) {
      setError(result.error || "Could not load contacts.");
      return;
    }
    setContacts(result.data);
    setNextCursor(result.headers?.get("X-Next-Cursor") || null);
    const count = result.headers?.get("X-New-Count");
    if (count && Number.isFinite(Number(count))) setNewCount(Number(count));
    setError(null);
  }, [apiFetch]);

  const changeCursor = (next: string | null) => {
    cursorRef.current = next;
    setCursor(next);
  };

  useEffect(() => {
    mountedRef.current = true;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Keep the current cursor in sync with the contacts endpoint.
    void load(cursor, controller.signal);
    return () => {
      mountedRef.current = false;
      controller.abort();
    };
  }, [cursor, load]);

  const updateStatus = async (id: string, status: string) => {
    if (writeActiveRef.current) return;
    writeActiveRef.current = true;
    setWritePending(true);
    try {
      const result = await apiFetch<{ id: string; status: string }>("/api/admin/contacts", {
        method: "PUT",
        body: JSON.stringify({ id, status }),
      });
      if (!mountedRef.current || result.cancelled) return;
      if (result.error || result.data?.id !== id || result.data.status !== status) {
        setError(result.error || "Could not confirm the contact status update.");
      } else {
        await load(cursorRef.current);
      }
    } finally {
      writeActiveRef.current = false;
      if (mountedRef.current) setWritePending(false);
    }
  };

  const openDelete = (contact: ContactRow, opener: HTMLElement) => {
    if (writeActiveRef.current) return;
    deleteOpenerRef.current = opener;
    setDeleteError(null);
    setDeleteContact(contact);
  };

  const handleDelete = async () => {
    const contact = deleteContact;
    if (!contact || writeActiveRef.current) return;
    writeActiveRef.current = true;
    setDeletePending(true);
    try {
      const result = await apiFetch<{ success: boolean }>("/api/admin/contacts", {
        method: "DELETE",
        body: JSON.stringify({ id: contact.id }),
      });
      if (!mountedRef.current || result.cancelled) return;
      if (result.error || result.data?.success !== true) {
        setDeleteError(result.error || "Could not delete this contact.");
      } else {
        setDeleteContact(null);
        await load(cursorRef.current);
      }
    } finally {
      writeActiveRef.current = false;
      if (mountedRef.current) setDeletePending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">
          Contacts
          {(newCount ?? 0) > 0 && (
            <Badge variant="default" className="ml-3 align-middle">
              {newCount} new
            </Badge>
          )}
        </h1>
        <p className="text-muted-foreground mt-1">
          Messages visitors have sent
        </p>
      </div>

      {error && <div role="alert" className="flex items-center justify-between rounded-md border border-destructive/40 p-3 text-sm"><span>{error}</span><Button variant="outline" size="sm" onClick={() => void load(cursor)}><RefreshCw className="mr-2 h-4 w-4"/>Retry</Button></div>}

      {loading && contacts.length === 0 ? <p className="py-8 text-center text-muted-foreground">Loading contacts…</p> : error && contacts.length === 0 ? null : contacts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-16">
          <MessageSquare className="text-muted-foreground mb-3 h-10 w-10" />
          <p className="text-muted-foreground text-sm">
            No contact submissions yet
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            Visitors can send a message through chat or the contact form
          </p>
        </div>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>From</TableHead>
                <TableHead>Message</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Status / email</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="w-24">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contacts.map((contact) => (
                <TableRow key={contact.id}>
                  <TableCell>
                    <div>
                      <div className="font-medium">{contact.name}</div>
                      <a
                        href={`mailto:${contact.email}`}
                        className="text-muted-foreground hover:text-foreground text-xs transition-colors"
                      >
                        {contact.email}
                      </a>
                    </div>
                  </TableCell>
                  <TableCell className="max-w-xs">
                    <p className="line-clamp-2 text-sm">{contact.message}</p>
                  </TableCell>
                  <TableCell>
                    <span className="text-muted-foreground text-xs">
                      {contact.referrer || "direct"}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1"><Select
                      value={contact.status}
                      disabled={writePending || deletePending}
                      onValueChange={(val) => updateStatus(contact.id, val)}
                    >
                      <SelectTrigger className="h-7 w-24 text-xs" aria-label={`Status for ${contact.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="new">New</SelectItem>
                        <SelectItem value="read">Read</SelectItem>
                        <SelectItem value="replied">Replied</SelectItem>
                        <SelectItem value="archived">Archived</SelectItem>
                      </SelectContent>
                    </Select><p className="text-muted-foreground text-[11px]">Email: {contact.notificationStatus === "accepted" ? "accepted by mail server" : contact.notificationStatus.replace(/_/g, " ")}</p></div>
                  </TableCell>
                  <TableCell>
                    <span className="text-muted-foreground text-xs">
                      {new Date(contact.createdAt).toLocaleDateString()}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      {contact.conversationId && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          title="View conversation"
                          asChild
                        >
                          <a
                            href={`/chat/c/${contact.conversationId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:text-destructive h-7 w-7"
                        disabled={writePending || deletePending}
                        aria-label={`Delete message from ${contact.name}`}
                        onClick={(event) => openDelete(contact, event.currentTarget)}
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <div className="flex items-center justify-between"><Button variant="outline" disabled={!cursor || loading} onClick={() => changeCursor(null)}>Previous</Button><span className="text-muted-foreground text-sm">{cursor ? "More recent pages" : "Newest page"}</span><Button variant="outline" disabled={!nextCursor || loading} onClick={() => changeCursor(nextCursor)}>Next</Button></div>

      <DeleteDialog
        open={!!deleteContact}
        pending={deletePending}
        error={deleteError}
        name={deleteContact?.name || "contact"}
        description="This message will be permanently deleted."
        onConfirm={handleDelete}
        onCancel={() => { if (!writeActiveRef.current) { setDeleteContact(null); setDeleteError(null); } }}
        opener={deleteOpenerRef}
      />
    </div>
  );
}
