import { EASTER_EGG_CONFIG } from "./constants";

export const isPrivatePage = (path: string) => /^\/(admin|analytics)(\/|$)/.test(path);

export type EggId = keyof typeof EASTER_EGG_CONFIG.eggs;
export type Visit = (typeof EASTER_EGG_CONFIG.requiredRoutes)[number];
export const EGG_IDS = Object.keys(EASTER_EGG_CONFIG.eggs) as EggId[];

export interface EasterEggState {
  eggs: Record<EggId, { completed: boolean; completedAt: string | null }>;
  visitedRoutes: Visit[];
  rewardClaimed: boolean;
}

export function createDefaultState(): EasterEggState {
  const eggs = {} as EasterEggState["eggs"];
  for (const id of EGG_IDS) eggs[id] = { completed: false, completedAt: null };
  return { eggs, visitedRoutes: [], rewardClaimed: false };
}

export function getCompletedCount(state: EasterEggState) {
  return EGG_IDS.filter((id) => state.eggs[id].completed).length;
}
