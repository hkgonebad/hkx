"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import {
  clearAllConversations,
  getStorageStats,
} from "@/lib/storage/conversation-storage";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import { Switch } from "@/components/ui/switch";
import {
  saveAnalyticsConsent,
  useAnalyticsConsent,
} from "@/lib/analytics-consent";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function SettingsDialog({
  open,
  onOpenChange,
}: SettingsDialogProps) {
  const [stats, setStats] = useState(getStorageStats());
  const [showConfirm, setShowConfirm] = useState(false);
  const [clearError, setClearError] = useState(false);
  const [analyticsError, setAnalyticsError] = useState(false);
  const analyticsConsent = useAnalyticsConsent();

  // Refresh stats when dialog opens (React "previous value" pattern)
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setStats(getStorageStats());
      setShowConfirm(false);
      setClearError(false);
    }
  }

  const handleClearConversations = () => {
    if (!clearAllConversations()) {
      setClearError(true);
      return;
    }
    setStats(getStorageStats());
    setShowConfirm(false);
  };

  const handleAnalyticsConsent = (consented: boolean) => {
    setAnalyticsError(false);
    if (!saveAnalyticsConsent(consented)) {
      setAnalyticsError(true);
      return;
    }
    if (!consented) window.location.reload();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>
            Manage your preferences and settings.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-6 py-4">
          {/* Appearance */}
          <div className="space-y-3">
            <h4 className="mb-1 text-sm font-medium">Appearance</h4>
            <p className="text-muted-foreground font-mono text-xs">
              Choose your preferred theme. Your selection is saved locally.
            </p>
            <div className="flex">
              <ThemeSwitcher />
            </div>
          </div>

          {/* Privacy & Data */}
          <div className="space-y-3">
            <h4 className="mb-1 text-sm font-medium">
              Conversations & Privacy
            </h4>
            <p className="text-muted-foreground font-mono text-xs">
              Chat history is saved in this browser and expires after 30 days of
              inactivity. Chat text is sent to our server and OpenRouter for
              replies and safety checks under a zero data retention setting.
              The service retention policy is 30 days for chat, message, usage,
              and abuse records, 30 minutes for unconfirmed contact drafts, and
              12 months for confirmed contact messages. Scheduled cleanup is
              not active yet, so older records may remain longer until it runs.
              Contact email notices can include message details; copies in
              mailboxes follow those mailbox policies. Optional custom, Google,
              and Vercel analytics are off unless you share site usage in this
              browser. See our <a href="/privacy" className="underline">Privacy Policy</a>.
              Clearing this browser history does not delete server records or
              email copies.
            </p>
            <div className="flex items-center justify-between gap-3 rounded-md border p-3">
              <label htmlFor="analytics-consent" className="text-sm font-medium">
                Share site usage
              </label>
              <Switch
                id="analytics-consent"
                checked={analyticsConsent}
                onCheckedChange={handleAnalyticsConsent}
              />
            </div>
            {analyticsError && (
              <p role="alert" className="text-destructive text-sm">
                Your browser could not save this choice. Check its storage settings and try again.
              </p>
            )}
            {!stats.available && (
              <p role="status" className="text-destructive text-sm">
                This browser does not allow access to saved chat history.
              </p>
            )}

            {/* Storage Stats */}
            <div className="space-y-1 rounded-md border p-3">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Conversations:</span>
                <span className="font-medium">{stats.totalConversations}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Total messages:</span>
                <span className="font-medium">{stats.totalMessages}</span>
              </div>
              {stats.oldestConversation && (
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Oldest:</span>
                  <span className="font-medium">
                    {new Date(stats.oldestConversation).toLocaleDateString()}
                  </span>
                </div>
              )}
            </div>

            {/* Clear Button */}
            {!showConfirm ? (
              <Button
                variant="outline"
                onClick={() => setShowConfirm(true)}
                className="w-full"
                disabled={!stats.available || stats.totalConversations === 0}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Clear All Conversations
              </Button>
            ) : (
              <div className="space-y-2">
                <p className="text-destructive text-sm font-medium">
                  Are you sure? This cannot be undone.
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="destructive"
                    onClick={handleClearConversations}
                    className="flex-1"
                  >
                    Yes, Clear All
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setShowConfirm(false)}
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {clearError && (
              <p role="alert" className="text-destructive text-sm">
                The browser could not clear saved history. Please check browser storage settings and try again.
              </p>
            )}

            <p className="text-muted-foreground text-xs">
              Clear All removes only the copy saved in this browser.
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
