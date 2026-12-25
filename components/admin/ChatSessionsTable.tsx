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
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { MessagesSquare, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import type { ChatSession, Pagination } from "@/hooks/useChatAdmin";
import { fmt } from "@/hooks/useChatAdmin";

interface ChatSessionsTableProps {
  sessions: ChatSession[];
  pagination: Pagination;
  selected: Set<string>;
  loading: boolean;
  error: string | null;
  onToggleSelect: (id: string, e: React.MouseEvent) => void;
  onToggleAll: () => void;
  onOpenSession: (id: string) => void;
  onDeleteSelected: () => void;
  onFetchSessions: (page: number) => void;
}

export default function ChatSessionsTable({
  sessions,
  pagination,
  selected,
  loading,
  error,
  onToggleSelect,
  onToggleAll,
  onOpenSession,
  onDeleteSelected,
  onFetchSessions,
}: ChatSessionsTableProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessagesSquare className="h-5 w-5" />
          Conversations
          <Badge variant="secondary" className="ml-2">
            {pagination.total}
          </Badge>
        </CardTitle>
        <CardDescription className="flex items-center justify-between">
          <span>Click a row to view the full conversation</span>
          {selected.size > 0 && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" size="sm">
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  Delete {selected.size}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    Delete {selected.size} chat session
                    {selected.size > 1 ? "s" : ""}?
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    This will permanently delete the selected conversations,
                    their messages, and metrics. This cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={onDeleteSelected}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error && sessions.length === 0 ? (
          <div role="alert" className="py-8 text-center text-sm">
            <p>{error}</p>
            <Button className="mt-3" variant="outline" size="sm" onClick={() => onFetchSessions(pagination.page)}>Retry</Button>
          </div>
        ) : sessions.length === 0 && loading ? (
          <p role="status" className="text-muted-foreground py-8 text-center text-sm">Loading chats…</p>
        ) : sessions.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center text-sm">
            No chat sessions recorded yet. Conversations will appear here after
            visitors use the chat.
          </p>
        ) : (
          <>
            {error && <p role="alert" className="mb-3 text-sm text-destructive">{error} <Button variant="outline" size="sm" className="ml-2" onClick={() => onFetchSessions(pagination.page)}>Retry</Button></p>}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <input
                      type="checkbox"
                      checked={
                        selected.size === sessions.length &&
                        sessions.length > 0
                      }
                      onChange={onToggleAll}
                      className="accent-primary h-4 w-4"
                    />
                  </TableHead>
                  <TableHead>Session</TableHead>
                  <TableHead>IP</TableHead>
                  <TableHead>Messages</TableHead>
                  <TableHead>Context</TableHead>
                  <TableHead>Started</TableHead>
                  <TableHead>Last Active</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sessions.map((s) => (
                  <TableRow
                    key={s.id}
                    className="cursor-pointer"
                    onClick={() => onOpenSession(s.id)}
                  >
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selected.has(s.id)}
                        onChange={(e) =>
                          onToggleSelect(
                            s.id,
                            e as unknown as React.MouseEvent
                          )
                        }
                        className="accent-primary h-4 w-4"
                      />
                    </TableCell>
                    <TableCell className="max-w-50 truncate font-medium">
                      {s.title || s.sessionId.slice(0, 12) + "…"}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {s.ipAddress || "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{s.actualMessageCount}</Badge>
                    </TableCell>
                    <TableCell>
                      {s.context ? (
                        <Badge variant="secondary" className="text-xs">
                          {s.context}
                        </Badge>
                      ) : s.referrer ? (
                        <span className="text-muted-foreground text-xs">
                          {s.referrer}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      {fmt(s.createdAt)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {fmt(s.updatedAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {pagination.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between">
                <p className="text-muted-foreground text-sm">
                  Page {pagination.page} of {pagination.totalPages}
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pagination.page <= 1}
                    onClick={() => onFetchSessions(pagination.page - 1)}
                  >
                    <ChevronLeft className="mr-1 h-4 w-4" /> Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => onFetchSessions(pagination.page + 1)}
                  >
                    Next <ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
