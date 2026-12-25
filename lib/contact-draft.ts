export interface ContactDraft {
  kind: "contact-draft";
  draftId: string;
  name: string;
  email: string;
  message: string;
  expiresAt: string;
  confirmed?: boolean;
  notificationStatus?: string;
}

export function isContactDraft(value: unknown): value is ContactDraft {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const draft = value as Record<string, unknown>;
  return (
    draft.kind === "contact-draft" &&
    typeof draft.draftId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(draft.draftId) &&
    typeof draft.name === "string" && draft.name.trim().length >= 2 && draft.name.length <= 200 &&
    typeof draft.email === "string" && draft.email.length <= 320 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email) &&
    typeof draft.message === "string" && draft.message.trim().length >= 10 && draft.message.length <= 5000 &&
    typeof draft.expiresAt === "string" && Number.isFinite(Date.parse(draft.expiresAt)) &&
    (draft.confirmed === undefined || typeof draft.confirmed === "boolean") &&
    (draft.notificationStatus === undefined || typeof draft.notificationStatus === "string")
  );
}
