"use client";

import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useEasterEggs } from "@/contexts/EasterEggContext";
import confetti from "canvas-confetti";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus: () => void;
}

export default function EasterEggRewardModal({ open, onOpenChange, returnFocus }: Props) {
  const { state, allCompleted, claimReward } = useEasterEggs();
  const [form, setForm] = useState({
    name: "",
    email: "",
    siteType: "",
    message: "",
    website: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  if (!allCompleted || (state.rewardClaimed && !submitted)) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);

    if (!form.name.trim() || !form.email.trim()) {
      setError("Name and email are required.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      setError("Please provide a valid email.");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const res = await fetch("/api/easter-eggs/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim().slice(0, 200),
          email: form.email.trim().slice(0, 320),
          siteType: form.siteType.trim().slice(0, 500),
          message: form.message.trim().slice(0, 5000),
          website: form.website,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Something went wrong.");
      }
      if (data.saved !== true || data.approvalRequired !== true || typeof data.claimId !== "string") {
        throw new Error("The review request could not be confirmed.");
      }

      claimReward();
      if (mountedRef.current) setSubmitted(true);
      if (mountedRef.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        confetti({ particleCount: 90, spread: 80, origin: { y: 0.6 } });
      }
    } catch (err) {
      if (mountedRef.current) setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      submittingRef.current = false;
      if (mountedRef.current) setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" onCloseAutoFocus={(event) => {
        event.preventDefault();
        returnFocus();
      }}>
        {submitted ? (
          <div className="py-6 text-center">
            <p className="mb-2 text-4xl">🎉</p>
            <DialogHeader>
              <DialogTitle>Request saved</DialogTitle>
              <DialogDescription>
                Hari will review it. This is not a promise of a reward.
              </DialogDescription>
            </DialogHeader>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Request a reward review</DialogTitle>
              <DialogDescription>
                All activities are saved. Hari reviews each request. A reward is not guaranteed.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="ee-name">Name *</Label>
                <Input
                  id="ee-name"
                  minLength={2}
                  value={form.name}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, name: e.target.value }))
                  }
                  required
                  maxLength={200}
                  autoComplete="name"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="ee-email">Email *</Label>
                <Input
                  id="ee-email"
                  type="email"
                  value={form.email}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, email: e.target.value }))
                  }
                  required
                  maxLength={320}
                  autoComplete="email"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="ee-site-type">
                  What kind of site do you want?
                </Label>
                <Input
                  id="ee-site-type"
                  value={form.siteType}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, siteType: e.target.value }))
                  }
                  placeholder="Portfolio, blog, landing page..."
                  maxLength={500}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="ee-message">Message (optional)</Label>
                <Textarea
                  id="ee-message"
                  value={form.message}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, message: e.target.value }))
                  }
                  rows={3}
                  maxLength={5000}
                />
              </div>

              {/* Honeypot — hidden from real users */}
              <div className="hidden" aria-hidden="true">
                <input
                  type="text"
                  name="website"
                  value={form.website}
                  onChange={(e) => setForm((p) => ({ ...p, website: e.target.value }))}
                  tabIndex={-1}
                  autoComplete="off"
                />
              </div>

              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

              <Button type="submit" disabled={submitting} className="w-full">
                {submitting ? "Sending request..." : "Request review"}
              </Button>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
