import { useEffect, useState } from "react";

/* Family design system. CSS holds the values (src/ui/family.css);
   this file holds only the structure, labels and helpers.
   A theme id is "<family>-<scheme>", for example "aurora-nebula". */

export interface FamilyTheme {
  label: string;
  schemes: Record<string, { label: string }>;
}

export const FAMILY_THEMES: Record<string, FamilyTheme> = {
  aurora: {
    label: "Aurora",
    schemes: {
      nebula: { label: "Nebula" },
      ember: { label: "Ember" },
      tide: { label: "Tide" },
      flora: { label: "Flora" },
      dusk: { label: "Dusk" },
      ice: { label: "Ice" },
    },
  },
  paper: {
    label: "Paper",
    schemes: {
      violet: { label: "Violet" },
      terracotta: { label: "Terracotta" },
      forest: { label: "Forest" },
      harbor: { label: "Harbor" },
      plum: { label: "Plum" },
      ochre: { label: "Ochre" },
    },
  },
};

export type ThemeFamily = "aurora" | "paper";

/* Old values, migrated on first read. Older builds stored a "dark"/"light"
   toggle under the "theme" key. */
const LEGACY_THEMES: Record<string, string> = {
  dark: "aurora-nebula",
  light: "paper-violet",
};

// Object.hasOwn needs ES2022; the project lib is ES2020.
function hasOwn(map: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(map, key);
}

export function schemeTheme(theme: string): ThemeFamily {
  return theme.split("-")[0] === "paper" ? "paper" : "aurora";
}

function schemeOf(theme: string): string {
  return theme.slice(schemeTheme(theme).length + 1);
}

function isKnownTheme(theme: string): boolean {
  const family = schemeTheme(theme);
  return hasOwn(FAMILY_THEMES[family].schemes, schemeOf(theme));
}

function readTheme(): string {
  const stored = localStorage.getItem("theme");
  if (stored && hasOwn(LEGACY_THEMES, stored)) return LEGACY_THEMES[stored];
  if (stored && isKnownTheme(stored)) return stored;
  const prefersLight = window.matchMedia?.("(prefers-color-scheme: light)").matches;
  return prefersLight ? "paper-violet" : "aurora-nebula";
}

/* The scheme to show for a family: the current one when it belongs to the
   family, else the last scheme used in that family, else the first scheme. */
export function lastSchemeFor(family: ThemeFamily, current: string): string {
  if (schemeTheme(current) === family) return current;
  const stored = localStorage.getItem(`theme-${family}`);
  if (stored && schemeTheme(stored) === family && isKnownTheme(stored)) return stored;
  return `${family}-${Object.keys(FAMILY_THEMES[family].schemes)[0]}`;
}

function applyTheme(theme: string): void {
  const family = schemeTheme(theme);
  const root = document.documentElement;
  root.dataset.theme = family;
  root.dataset.scheme = schemeOf(theme);
}

/* Set the attributes at module load, before React renders, so the first
   paint uses the stored theme. useTheme starts from this same value. */
const initialTheme = readTheme();
applyTheme(initialTheme);

export function useTheme() {
  const [theme, setThemeState] = useState<string>(initialTheme);

  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  function setTheme(name: string) {
    localStorage.setItem(`theme-${schemeTheme(name)}`, name);
    setThemeState(name);
  }

  return { theme, setTheme };
}
