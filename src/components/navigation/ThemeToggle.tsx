"use client";
import NavDisclosure, {
  navDisclosureItemClasses,
} from "@/src/components/navigation/NavDisclosure";
import { useTheme } from "next-themes";
import { Moon, Sun } from "@/src/components/icons/lite-icons";

export default function ThemeToggle() {
  const { setTheme } = useTheme();
  const options = [
    ["light", "Light"],
    ["dark", "Dark"],
    ["system", "System"],
  ] as const;

  return (
    <NavDisclosure
      className="theme-toggle"
      triggerClassName="theme-toggle-trigger flex items-center gap-1 px-2 min-w-[44px] justify-center"
      trigger={
        <>
          <Sun className="h-4 w-4 dark:hidden" aria-hidden="true" />
          <Moon className="h-4 w-4 hidden dark:block" aria-hidden="true" />
          <span className="sr-only">Toggle theme</span>
        </>
      }
    >
      {(close) =>
        options.map(([value, label]) => (
          <li key={value}>
            <button
              type="button"
              className={`${navDisclosureItemClasses} text-md w-full cursor-pointer px-4 py-3 text-left`}
              onClick={() => {
                setTheme(value);
                close();
              }}
            >
              {label}
            </button>
          </li>
        ))
      }
    </NavDisclosure>
  );
}
