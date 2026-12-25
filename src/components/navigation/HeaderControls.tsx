"use client";
import LangSwitch from "@/src/components/navigation/LangSwitch";
import ThemeToggle from "@/src/components/navigation/ThemeToggle";
import type { NavData } from "@/src/components/navigation/types";

export default function HeaderControls({ labels }: { labels: NavData["labels"] }) {
  return (
    <ul className="relative z-10 flex list-none items-center justify-center gap-1 text-md">
      <LangSwitch switchLanguage={labels.switchLanguage} />
      <ThemeToggle
        labels={{
          toggle: labels.toggleTheme,
          light: labels.themeLight,
          dark: labels.themeDark,
          system: labels.themeSystem,
        }}
      />
    </ul>
  );
}
