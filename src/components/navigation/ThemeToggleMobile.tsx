import { useTheme } from "next-themes";
import { Desktop, Moon, Sun } from "@phosphor-icons/react";

export function ThemeToggleMobile({
  labels,
}: {
  labels: {
    appearance: string;
    theme: string;
    system: string;
    light: string;
    dark: string;
  };
}) {
  const { theme, setTheme } = useTheme();

  const isSystem = theme === "system";
  const isLight = theme === "light";
  const isDark = theme === "dark";

  return (
    <div className="flex items-center" role="group" aria-label={labels.appearance}>
      <span className="flex items-center gap-3 p-2">{labels.theme}</span>
      <div className="flex gap-2 ml-auto">
        <button
          type="button"
          aria-label={labels.system}
          aria-pressed={isSystem}
          title={labels.system}
          onClick={() => setTheme("system")}
          className={`p-3 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            isSystem ? "bg-accent" : ""
          }`}
        >
          <Desktop className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={labels.light}
          aria-pressed={isLight}
          title={labels.light}
          onClick={() => setTheme("light")}
          className={`p-3 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            isLight ? "bg-accent" : ""
          }`}
        >
          <Sun className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={labels.dark}
          aria-pressed={isDark}
          title={labels.dark}
          onClick={() => setTheme("dark")}
          className={`p-3 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            isDark ? "bg-accent" : ""
          }`}
        >
          <Moon className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export default ThemeToggleMobile;
