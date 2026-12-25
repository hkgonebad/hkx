import { config } from "zod/v4/core";

// Set this before the AI SDK builds schemas so Zod skips its browser eval probe.
if (typeof window !== "undefined") config({ jitless: true });
