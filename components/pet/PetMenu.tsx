"use client";

import { useRef, useState } from "react";
import type { PetState } from "@hkgonebad/pet/behavior";
import {
  ArrowLeft,
  ArrowLeftRight,
  ChevronRight,
  LetterText,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Sparkles,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { Footprints, Shirt } from "@/components/ui/icons";
import { SidebarLabel } from "@/components/sidebar/SidebarButton";
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { gestures } from "./motion";

type Props = { state: PetState; line: string; onChoose: (action: string) => void };

export default function PetMenu({ state, line, onChoose }: Props) {
  const [view, setView] = useState<"home" | "moves" | "settings">("home");
  const menu = useRef<HTMLDivElement>(null);
  const still = state.reducedMotion || state.paused || state.suspended;

  function item(action: string, label: string, Icon?: LucideIcon) {
    const more = action === "moves" || action === "settings";
    return (
      <DropdownMenuItem
        key={action}
        data-action={action}
        disabled={still && view === "moves" && action !== "home" && action !== "walk"}
        className="group h-9 cursor-pointer gap-3 rounded-md px-3 font-medium opacity-60 transition-opacity focus:bg-transparent focus:text-inherit focus:opacity-100 data-disabled:opacity-40"
        onSelect={(event) => {
          if (action === "home" || more) {
            event.preventDefault();
            const focus = action === "home" ? view : "home";
            setView(action);
            requestAnimationFrame(() =>
              menu.current?.querySelector<HTMLElement>(`[data-action="${focus}"]`)?.focus()
            );
          } else onChoose(action);
        }}
      >
        {Icon && <Icon className="size-4 text-current" />}
        <SidebarLabel label={label} />
        {more && <ChevronRight className="ml-auto size-3 text-current" />}
      </DropdownMenuItem>
    );
  }

  return (
    <DropdownMenuContent
      ref={menu}
      side="top"
      align="end"
      collisionPadding={8}
      aria-description={line}
      className="bg-sidebar-surface w-44 p-1"
      onCloseAutoFocus={() => setView("home")}
    >
      {view !== "home" && (
        <>
          {item("home", "Back", ArrowLeft)}
          <DropdownMenuSeparator />
        </>
      )}
      {view === "home" ? (
        <>
          {item("letter-trick", "Letter trick", LetterText)}
          {item("change-outfit", "Change outfit", Shirt)}
          {item("moves", "Moves", Footprints)}
          {item("settings", "Settings", Settings)}
          <DropdownMenuSeparator />
          {item("throw-away", "Throw away", Trash2)}
        </>
      ) : view === "moves" ? (
        <div className="grid grid-cols-2 [&_[role=menuitem]]:h-8 [&_[role=menuitem]]:px-2">
          {item("surprise", "Surprise")}
          {state.appearance === "robot" ? item("build-body", "Rebuild") : item("shades", "Shades")}
          {item("spell-a-letter", "Spell")}
          {gestures.map((action) => item(action, action[0].toUpperCase() + action.slice(1)))}
        </div>
      ) : (
        <>
          {item("switch-sides", "Switch sides", ArrowLeftRight)}
          {item("toggle-auto", state.auto ? "Stop autoplay" : "Start autoplay", Sparkles)}
          {item("toggle-pause", state.paused ? "Resume" : "Pause", state.paused ? Play : Pause)}
          {item("reset-mood", "Reset mood", RotateCcw)}
          {item("reset-position", "Reset position", MapPin)}
        </>
      )}
    </DropdownMenuContent>
  );
}
