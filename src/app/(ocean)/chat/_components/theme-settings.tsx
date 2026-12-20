"use client";

import { Moon, Sun } from "lucide-react";

import { setCookie } from "@/lib/cookie-actions";
import { updateThemeMode } from "@/lib/theme-utils";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

export function ThemeSettings({ useOceanDefault, onChoose }: { useOceanDefault: boolean; onChoose: () => void }) {
  const dark = usePreferencesStore((s) => useOceanDefault || s.themeMode === "dark");
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);
  const label = dark ? "切换到浅色模式" : "切换到深色模式";

  async function toggleTheme() {
    const next = dark ? "light" : "dark";
    updateThemeMode(next);
    setThemeMode(next);
    onChoose();
    await setCookie("theme_mode", next);
  }

  return (
    <button type="button" className="studio-icon" aria-label={label} title={label} onClick={toggleTheme}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
