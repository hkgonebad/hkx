"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PERSONAL_INFO } from "@/lib/constants";
import { isContactDraft, type ContactDraft } from "@/lib/contact-draft";
export type { ContactDraft } from "@/lib/contact-draft";

interface ContactConfirmation {
  saved: boolean;
  notificationStatus?: string;
}

export function ContactDraftCard({
  draft,
  onConfirmed,
}: {
  draft: ContactDraft;
  onConfirmed?: (draft: ContactDraft, result: ContactConfirmation) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [savedConfirmation, setConfirmation] = useState<ContactConfirmation | null>(null);
  const confirmation = draft.confirmed
    ? { saved: true, notificationStatus: draft.notificationStatus }
    : savedConfirmation;
  const pendingRequest = useRef(false);
  const mounted = useRef(true);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (draft.confirmed) {
      controller.current?.abort();
      controller.current = null;
      pendingRequest.current = false;
    }
  }, [draft.confirmed]);

  const confirm = async () => {
    if (pendingRequest.current || confirmation?.saved || draft.confirmed) return;
    pendingRequest.current = true;
    const requestController = new AbortController();
    controller.current = requestController;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm", draftId: draft.draftId }),
        signal: requestController.signal,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.saved !== true) {
        throw new Error("Could not save your message. Please try again.");
      }
      const result = {
        saved: true,
        notificationStatus:
          typeof data.notificationStatus === "string"
            ? data.notificationStatus
            : typeof data.notification?.status === "string"
              ? data.notification.status
              : undefined,
      };
      if (!mounted.current || controller.current !== requestController) return;
      setConfirmation(result);
      onConfirmed?.(draft, result);
    } catch (cause) {
      if (!mounted.current || requestController.signal.aborted) return;
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save your message. Please try again."
      );
    } finally {
      if (controller.current === requestController) {
        pendingRequest.current = false;
        controller.current = null;
        if (mounted.current) setPending(false);
      }
    }
  };

  return (
    <section className="mt-3 min-w-0 space-y-3 break-words rounded-lg border bg-background p-3 text-sm [overflow-wrap:anywhere]" aria-label="Contact message draft">
      <h3 className="font-semibold">Review your message</h3>
      <dl className="grid gap-2">
        <div><dt className="text-muted-foreground">Name</dt><dd>{draft.name}</dd></div>
        <div><dt className="text-muted-foreground">Email</dt><dd>{draft.email}</dd></div>
        <div><dt className="text-muted-foreground">Message</dt><dd className="whitespace-pre-wrap">{draft.message}</dd></div>
      </dl>
      {confirmation?.saved ? (
        <p role="status" className="text-sm">
          Your message is saved. I will review it.{" "}
          {confirmation.notificationStatus === "queued" ||
          confirmation.notificationStatus === "sending"
            ? "An email notice is being sent."
            : confirmation.notificationStatus === "retrying"
              ? "The email notice is being retried."
              : confirmation.notificationStatus === "accepted"
                ? "The email notice was accepted by the mail service."
                : confirmation.notificationStatus === "failed"
                  ? "The email notice could not be sent; your message is still saved."
                  : confirmation.notificationStatus === "disabled"
                    ? "Email notice is not available; your message is still saved."
                    : ""}
        </p>
      ) : (
        <>
          <p className="text-muted-foreground text-xs">
            This draft expires {new Date(draft.expiresAt).toLocaleString()} and is not sent until you confirm.
          </p>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <Button type="button" onClick={confirm} disabled={pending}>
            {pending ? "Saving…" : "Confirm and send"}
          </Button>
        </>
      )}
    </section>
  );
}

export function ContactForm({
  onDraft,
}: {
  onDraft: (draft: ContactDraft) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const pendingRequest = useRef(false);
  const mounted = useRef(true);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pendingRequest.current) return;
    pendingRequest.current = true;
    const requestController = new AbortController();
    controller.current = requestController;
    const formElement = event.currentTarget;
    setPending(true);
    setError("");
    const form = new FormData(formElement);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "draft",
          name: form.get("name"),
          email: form.get("email"),
          message: form.get("message"),
        }),
        signal: requestController.signal,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !isContactDraft(data)) {
        throw new Error("Could not prepare your message. Please try again.");
      }
      if (!mounted.current || controller.current !== requestController) return;
      onDraft(data);
      formElement.reset();
    } catch (cause) {
      if (!mounted.current || requestController.signal.aborted) return;
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not prepare your message. Please try again."
      );
    } finally {
      if (controller.current === requestController) {
        pendingRequest.current = false;
        controller.current = null;
        if (mounted.current) setPending(false);
      }
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border bg-background p-3" aria-busy={pending}>
      <div className="space-y-1">
        <label htmlFor="contact-name" className="text-sm font-medium">Name</label>
        <Input id="contact-name" name="name" autoComplete="name" minLength={2} maxLength={200} required disabled={pending} />
      </div>
      <div className="space-y-1">
        <label htmlFor="contact-email" className="text-sm font-medium">Email</label>
        <Input id="contact-email" name="email" type="email" autoComplete="email" maxLength={320} required disabled={pending} />
      </div>
      <div className="space-y-1">
        <label htmlFor="contact-message" className="text-sm font-medium">Message</label>
        <Textarea id="contact-message" name="message" minLength={10} maxLength={5000} rows={4} required disabled={pending} />
      </div>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <Button type="submit" disabled={pending}>
        {pending ? "Preparing…" : "Review message"}
      </Button>
      <p className="text-muted-foreground text-xs">
        Or email <a className="underline" href={`mailto:${PERSONAL_INFO.email}`}>{PERSONAL_INFO.email}</a>.
      </p>
    </form>
  );
}
