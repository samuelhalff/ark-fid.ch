"use client";
import LangSwitch from "@/src/components/navigation/LangSwitch";
import ThemeToggle from "@/src/components/navigation/ThemeToggle";

export default function HeaderControls() {
  return (
    <ul className="relative z-10 flex list-none items-center justify-center gap-1 text-md">
      <LangSwitch />
      <ThemeToggle />
    </ul>
  );
}
