"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { ANALYTICS_EVENTS, EASTER_EGG_CONFIG } from "@/lib/constants";
import {
  createDefaultState,
  EGG_IDS,
  getCompletedCount,
  isPrivatePage,
  type EggId,
  type EasterEggState,
  type Visit,
} from "@/lib/easter-eggs";
import { trackEvent } from "@/lib/analytics";

type Challenge = { token: string; letters?: string };
type VisitData = { route: Visit; proof: string };
type Finish = { eggId: EggId; token: string; answer?: string };
type Action = ({ action: "visit" } & VisitData) | ({ action: "finish" } & Finish);
type Progress = {
  state: EasterEggState;
  completeEgg: (eggId: EggId, command?: string) => void;
  warmEgg: (eggId: EggId) => void;
  beginEgg: (eggId: EggId) => Promise<Challenge | null>;
  finishEgg: (eggId: EggId, token: string, answer?: string) => Promise<boolean>;
  recordVisit: (visit: VisitData) => void;
  syncingProgress: boolean;
  progressError: string | null;
  retryProgress: () => Promise<void>;
  claimReward: () => void;
  isCompleted: (eggId: EggId) => boolean;
  completedCount: number;
  allCompleted: boolean;
  showProgressPopover: boolean;
  setShowProgressPopover: (show: boolean) => void;
};
const EasterEggContext = createContext<Progress | undefined>(undefined);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(body?: Action | { action: "begin"; eggId: EggId }) {
  const response = await fetch("/api/easter-eggs/complete", {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body && JSON.stringify(body),
    cache: "no-store",
    referrerPolicy: "origin",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

function celebrate(eggId: EggId, state: EasterEggState) {
  const egg = EASTER_EGG_CONFIG.eggs[eggId];
  const count = getCompletedCount(state);
  void trackEvent({
    eventType: ANALYTICS_EVENTS.EASTER_EGG_COMPLETED,
    eventData: { eggId, eggNumber: egg.order, completedCount: count },
  });
  if (count === EGG_IDS.length) {
    void trackEvent({ eventType: ANALYTICS_EVENTS.EASTER_EGG_ALL_COMPLETE });
    toast.success("All Easter eggs found", { description: "Open the egg menu to request a reward review." });
  } else {
    toast.success(`${egg.emoji} ${egg.name}`, {
      description: `${count} of ${EGG_IDS.length} Easter eggs found`,
    });
  }
}

export function EasterEggProvider({ children }: { children: ReactNode }) {
  const privatePage = isPrivatePage(usePathname());
  const [state, setState] = useState(createDefaultState);
  const current = useRef(state);
  const [showProgressPopover, setShowProgressPopover] = useState(false);
  const [syncingProgress, setSyncing] = useState(false);
  const [progressError, setError] = useState<string | null>(null);
  const initialized = useRef(false);
  const mounted = useRef(true);
  const queue = useRef(Promise.resolve(true));
  const retry = useRef(new Map<string, Action>());
  const tasks = useRef(new Map<EggId, { expires: number; promise: Promise<Challenge | null> }>());
  const finishing = useRef(new Set<EggId>());

  // Serialize snapshots so a slow response never erases a later award.
  const sync = useCallback((action?: Action, refresh = false) => {
    const run = async () => {
      if (!mounted.current) return false;
      const key = action?.action === "visit" ? action.route : action?.eggId;
      async function update(body?: Action) {
        const result = await request(body);
        if (!Array.isArray(result.completions) || !Array.isArray(result.routes)) throw Error("invalid");
        const next = createDefaultState();
        for (const { eggId, completedAt } of result.completions as { eggId: EggId; completedAt: string }[]) {
          if (EGG_IDS.includes(eggId) && Number.isFinite(Date.parse(completedAt))) {
            next.eggs[eggId] = { completed: true, completedAt };
          }
        }
        next.visitedRoutes = result.routes;
        next.rewardClaimed = Boolean(result.claimedAt);
        if (!mounted.current) return;
        const previous = current.current;
        current.current = next;
        setState(next);
        if (initialized.current) {
          const found = EGG_IDS.find((id) => !previous.eggs[id].completed && next.eggs[id].completed);
          if (found) celebrate(found, next);
        }
        initialized.current = true;
      }
      setSyncing(true);
      try {
        if (!initialized.current || refresh) await update();
        if (
          action?.action === "finish" &&
          (!current.current.eggs[action.eggId].completed || action.eggId === "pet_trick")
        )
          await update(action);
        if (action?.action === "visit" && !current.current.visitedRoutes.includes(action.route))
          await update(action);
        if (key) retry.current.delete(key);
        if (!retry.current.size) setError(null);
        return true;
      } catch (error) {
        const expired = error instanceof Error && ["400", "409", "422"].includes(error.message);
        if (expired && key) retry.current.delete(key);
        else if (action && key) retry.current.set(key, action);
        if (mounted.current)
          setError(
            expired
              ? "That round expired. Try the activity again."
              : "Couldn’t save game progress. Check your connection and cookies."
          );
        initialized.current = false;
        return false;
      } finally {
        if (mounted.current) setSyncing(false);
      }
    };
    queue.current = queue.current.then(run, run);
    return queue.current;
  }, []);

  const recordVisit = useCallback(
    (visit: VisitData) => {
      void sync({ action: "visit", ...visit });
    },
    [sync]
  );

  const retryProgress = useCallback(async () => {
    await sync(undefined, true);
    if (initialized.current) for (const action of [...retry.current.values()]) await sync(action);
  }, [sync]);

  useEffect(() => {
    mounted.current = true;
    if (!privatePage) void sync();
    return () => {
      mounted.current = false;
    };
  }, [privatePage, sync]);

  useEffect(() => {
    if (!privatePage && showProgressPopover) void retryProgress();
  }, [showProgressPopover, privatePage, retryProgress]);

  const beginEgg = useCallback(
    async (eggId: EggId): Promise<Challenge | null> => {
      if (!initialized.current) await sync();
      if (!initialized.current || !mounted.current) return null;
      try {
        const result = await request({ action: "begin", eggId });
        if (typeof result.token === "string") return result;
      } catch {
        initialized.current = false;
        if (mounted.current) setError("Couldn’t start this activity. Try again in a moment.");
      }
      return null;
    },
    [sync]
  );

  const finishEgg = useCallback(
    async (eggId: EggId, token: string, answer?: string) => {
      const saved = await sync({ action: "finish", eggId, token, answer });
      return saved && current.current.eggs[eggId].completed;
    },
    [sync]
  );

  const warmEgg = useCallback(
    (eggId: EggId) => {
      if (current.current.eggs[eggId].completed || finishing.current.has(eggId)) return;
      if ((tasks.current.get(eggId)?.expires ?? 0) > Date.now()) return;
      const promise = beginEgg(eggId).then(async (value) => {
        if (!value) tasks.current.delete(eggId);
        else if (eggId === "cool_shades" || eggId === "rabbit_hole") await wait(550);
        return value;
      });
      tasks.current.set(eggId, {
        promise,
        expires: Date.now() + (eggId === "never_gonna" ? 44 : 4) * 60_000,
      });
    },
    [beginEgg]
  );

  const completeEgg = useCallback(
    (eggId: EggId, command?: string) => {
      if (current.current.eggs[eggId].completed || finishing.current.has(eggId)) return;
      const confirmed = eggId === "conversationalist" || eggId === "lets_connect";
      if (!confirmed) warmEgg(eggId);
      finishing.current.add(eggId);
      async function complete() {
        if (confirmed) {
          await sync(undefined, true);
          if (!current.current.eggs[eggId].completed && initialized.current) {
            await wait(900);
            await sync(undefined, true);
          }
        } else {
          const task = await tasks.current.get(eggId)?.promise;
          tasks.current.delete(eggId);
          if (task) await finishEgg(eggId, task.token, command);
        }
      }
      void complete().finally(() => finishing.current.delete(eggId));
    },
    [finishEgg, sync, warmEgg]
  );

  const completedCount = getCompletedCount(state);
  return (
    <EasterEggContext.Provider
      value={{
        state,
        completeEgg,
        warmEgg,
        beginEgg,
        finishEgg,
        recordVisit,
        completedCount,
        allCompleted: completedCount === EGG_IDS.length,
        syncingProgress,
        progressError,
        retryProgress,
        showProgressPopover,
        setShowProgressPopover,
        isCompleted: (id) => state.eggs[id].completed,
        claimReward: () => {
          current.current = { ...current.current, rewardClaimed: true };
          setState(current.current);
          void trackEvent({ eventType: ANALYTICS_EVENTS.EASTER_EGG_REWARD_CLAIMED });
        },
      }}
    >
      {children}
    </EasterEggContext.Provider>
  );
}

export function useEasterEggs() {
  const context = useContext(EasterEggContext);
  if (!context) throw Error("Missing EasterEggProvider");
  return context;
}

export function VisitMarker({ route, proof }: VisitData) {
  const { recordVisit } = useEasterEggs();
  useEffect(() => {
    recordVisit({ route, proof });
  }, [route, proof, recordVisit]);
  return null;
}
