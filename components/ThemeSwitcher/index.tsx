"use client";

import { useMounted } from "@/hooks/useMounted";
import { useTheme } from "next-themes";
import { Sun, Moon, Monitor } from "lucide-react";
import { Button } from "@/components/ui/button";

const ThemeSwitcher = () => {
  const mounted = useMounted();
  const { theme, setTheme } = useTheme();

  if (!mounted) {
    return null;
  }

  return (
    <div className="flex items-center gap-1 rounded-full bg-gray-100 p-1 dark:bg-stone-800">
      <Button
        type="button"
        onClick={() => setTheme("light")}
        variant="ghost"
        className={`size-theme cursor-pointer rounded-full p-0 transition-all duration-300 ${theme === "light" ? "bg-white text-yellow-500 shadow-md" : "text-gray-500 hover:bg-gray-200 hover:text-yellow-500"}`}
        aria-pressed={theme === "light"}
        aria-label="Light mode"
      >
        <Sun className="size-4" />
      </Button>

      <Button
        type="button"
        onClick={() => setTheme("dark")}
        variant="ghost"
        className={`size-theme cursor-pointer rounded-full p-0 transition-all duration-300 ${theme === "dark" ? "bg-stone-900 text-blue-400 shadow-md" : "text-gray-500 hover:bg-gray-200 hover:text-blue-400 dark:hover:bg-stone-700"}`}
        aria-pressed={theme === "dark"}
        aria-label="Dark mode"
      >
        <Moon className="size-5" />
      </Button>

      <Button
        type="button"
        onClick={() => setTheme("system")}
        variant="ghost"
        className={`size-theme cursor-pointer rounded-full p-0 transition-all duration-300 ${theme === "system" ? "bg-white text-green-500 shadow-md dark:bg-stone-900" : "text-gray-500 hover:bg-gray-200 hover:text-green-500 dark:hover:bg-stone-700"}`}
        aria-pressed={theme === "system"}
        aria-label="System mode"
      >
        <Monitor className="size-4" />
      </Button>
    </div>
  );
};

export default ThemeSwitcher;
